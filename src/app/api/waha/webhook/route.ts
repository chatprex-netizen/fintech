import { db } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { getOrCreateConversation, recordInbound } from "@/lib/messaging";
import { fireAutomation } from "@/lib/automations";
import { runAiAutoReply } from "@/lib/whatsapp-ai";
import { extractWahaPhone, getWahaConfig, mapWahaAckToStatus, normalizeWahaPhone } from "@/lib/waha";
import { saveFile } from "@/lib/storage";

async function recordWebhookHeartbeat(event: string) {
  try {
    const nowIso = new Date().toISOString();
    await Promise.all([
      db.setting.upsert({
        where: { key: "waha_last_webhook_at" },
        update: { value: nowIso },
        create: { key: "waha_last_webhook_at", value: nowIso },
      }),
      db.setting.upsert({
        where: { key: "waha_last_webhook_event" },
        update: { value: event || "unknown" },
        create: { key: "waha_last_webhook_event", value: event || "unknown" },
      }),
    ]);
  } catch {
    // Nunca fallar el webhook por telemetría
  }
}

export async function GET() {
  return ok({ ok: true, endpoint: "/api/waha/webhook", status: "ready" });
}

/**
 * Webhook receptor de WAHA (WhatsApp HTTP API).
 * Configurar en WAHA: WHATSAPP_HOOK_URL=https://TU_DOMINIO/api/waha/webhook
 * Eventos soportados:
 * - message / message.any: recepción de texto y multimedia + automatizaciones + bot IA (+ sync de respuestas fromMe).
 * - message.ack: actualización en tiempo real de estado (enviado / entregado / leído).
 * - session.status: confirmado sin error.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const event = String(body?.event || "");
    const payload = body?.payload;

    await recordWebhookHeartbeat(event || "payload");

    if (!payload) return ok({ ignored: true });

    // 1. Confirmaciones de entrega y lectura (checkmarks en /app/conversaciones)
    if (event === "message.ack") {
      const mapped = mapWahaAckToStatus(payload.ack);
      const rawId =
        typeof payload.id === "string"
          ? payload.id
          : typeof payload.id?._serialized === "string"
            ? payload.id._serialized
            : "";
      if (mapped && rawId) {
        await db.message.updateMany({
          where: { waMessageId: { in: [`waha.${rawId}`, rawId] } },
          data: { status: mapped },
        });
      }
      return ok({ ackProcessed: Boolean(mapped && rawId), status: mapped });
    }

    if (event === "session.status") {
      return ok({ acknowledged: true, status: payload.status ?? null });
    }

    if (event && event !== "message" && event !== "message.any") {
      return ok({ ignored: true });
    }

    const rawMsgId =
      typeof payload.id === "string"
        ? payload.id
        : typeof payload.id?._serialized === "string"
          ? payload.id._serialized
          : "";
    const waMessageId = rawMsgId ? `waha.${rawMsgId}` : undefined;

    // 2. Mensajes enviados directamente desde el teléfono (fromMe: true) -> sincronizar como salientes
    if (payload.fromMe) {
      const rawTo = String(payload.to || payload.chatId || "");
      if (!rawTo || rawTo.endsWith("@g.us") || rawTo === "status@broadcast") {
        return ok({ ignored: "fromMe_group" });
      }
      const phone = normalizeWahaPhone(rawTo);
      const textBody = String(payload.body || payload.caption || "").trim();
      if (!phone || !textBody) return ok({ ignored: "fromMe_empty" });

      if (waMessageId) {
        const dup = await db.message.findUnique({ where: { waMessageId }, select: { id: true } });
        if (dup) return ok({ ignored: "fromMe_duplicate" });
      }

      const conv = await getOrCreateConversation(phone, { channel: "whatsapp" });
      const msg = await db.message.create({
        data: {
          conversationId: conv.id,
          direction: "out",
          type: payload.hasMedia ? "document" : "text",
          body: textBody,
          status: "enviado",
          waMessageId,
        },
      });
      await db.conversation.update({
        where: { id: conv.id },
        data: { lastMessageAt: new Date(), lastPreview: textBody.slice(0, 120) },
      });
      return ok({ syncedFromMe: true, messageId: msg.id });
    }

    const rawFrom = String(payload.from || "");
    if (!rawFrom || rawFrom.endsWith("@g.us") || rawFrom === "status@broadcast") {
      return ok({ ignored: "group_or_status" });
    }

    const phone = extractWahaPhone(payload);
    if (!phone) return ok({ ignored: "invalid_phone" });

    const senderName =
      payload._data?.notifyName || payload.notifyName || payload.pushName || undefined;
    let textBody = String(payload.body || payload.caption || "").trim();
    let msgType = "text";
    let mediaUrl: string | undefined;

    // 3. Recepción de multimedia (imagen, PDF/documento, audio) — nunca bloquea el mensaje si falla guardado
    if (payload.hasMedia && payload.media) {
      const cfg = await getWahaConfig();
      const rawMime = String(payload.media.mimetype || "application/octet-stream");
      const mime = rawMime.split(";")[0]!.trim().toLowerCase();
      const filename = String(payload.media.filename || `waha-${Date.now()}`);
      msgType = mime.startsWith("image/")
        ? "image"
        : mime.startsWith("audio/")
          ? "audio"
          : "document";

      let fileBuf: Buffer | null = null;
      if (payload.media.data) {
        fileBuf = Buffer.from(String(payload.media.data), "base64");
      } else if (payload.media.url) {
        try {
          const mediaRes = await fetch(String(payload.media.url), {
            headers: cfg.apiKey ? { "X-Api-Key": cfg.apiKey } : undefined,
            signal: AbortSignal.timeout(15000),
          });
          if (mediaRes.ok) {
            fileBuf = Buffer.from(await mediaRes.arrayBuffer());
          }
        } catch {
          // Si falla descarga temporal, igual registramos el mensaje
        }
      }

      if (fileBuf && fileBuf.length > 0 && fileBuf.length <= 6 * 1024 * 1024) {
        try {
          const fakeFile = new File([new Uint8Array(fileBuf)], filename, { type: mime });
          const saved = await saveFile(fakeFile, `waha-media/${phone}`);
          const client = await db.client.findFirst({ where: { phone }, select: { id: true } });
          const lead = !client
            ? await db.lead.findFirst({ where: { phone }, orderBy: { createdAt: "desc" }, select: { id: true } })
            : null;
          const doc = await db.document.create({
            data: {
              type: msgType === "image" ? "voucher" : "adjunto_whatsapp",
              path: saved.path,
              mimeType: saved.mimeType,
              size: saved.size,
              clientId: client?.id ?? null,
              leadId: lead?.id ?? null,
            },
          });
          mediaUrl = `/api/files/${doc.id}`;
        } catch (mediaErr) {
          console.warn("[waha/webhook] media no almacenado:", mediaErr instanceof Error ? mediaErr.message : mediaErr);
        }
      }

      if (!textBody) {
        textBody =
          msgType === "image"
            ? "[Imagen recibida por WhatsApp]"
            : msgType === "audio"
              ? "[Audio recibido por WhatsApp]"
              : `[Archivo recibido: ${filename}]`;
      }
    }

    if (!textBody) return ok({ ignored: "empty" });

    const res = await recordInbound({
      phone,
      name: senderName ? String(senderName) : undefined,
      body: textBody,
      type: msgType,
      waMessageId,
      mediaUrl,
      channel: "whatsapp",
    });

    if (!res.duplicate) {
      // Ejecutar en segundo plano para responder 200 OK inmediato a WAHA (evita reintentos por el delay 10-30s)
      void (async () => {
        try {
          await fireAutomation("mensaje_entrante", {
            conversationId: res.conversation.id,
            text: textBody,
          });
          await runAiAutoReply(res.conversation.id);
        } catch (bgErr) {
          console.error("[waha/webhook] auto-reply background error:", bgErr);
        }
      })();
    }

    return ok({ received: true, messageId: res.message.id, type: msgType, hasMedia: Boolean(mediaUrl) });
  } catch (err) {
    console.error("WAHA webhook error:", err);
    return fail("Error procesando webhook WAHA", 400);
  }
}
