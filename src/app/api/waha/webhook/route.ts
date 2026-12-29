import { db } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { recordInbound } from "@/lib/messaging";
import { fireAutomation } from "@/lib/automations";
import { runAiAutoReply } from "@/lib/whatsapp-ai";
import { extractWahaPhone, getWahaConfig, mapWahaAckToStatus } from "@/lib/waha";
import { saveFile } from "@/lib/storage";

/**
 * Webhook receptor de WAHA (WhatsApp HTTP API).
 * Configurar en WAHA: WHATSAPP_HOOK_URL=https://TU_DOMINIO/api/waha/webhook
 * Eventos soportados:
 * - message / message.any: recepción de texto y multimedia + automatizaciones + bot IA.
 * - message.ack: actualización en tiempo real de estado (enviado / entregado / leído).
 * - session.status: confirmado sin error.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const event = String(body?.event || "");
    const payload = body?.payload;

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

    // Ignorar mensajes salientes propios, estados y grupos
    if (payload.fromMe) return ok({ ignored: "fromMe" });
    const rawFrom = String(payload.from || "");
    if (!rawFrom || rawFrom.endsWith("@g.us") || rawFrom === "status@broadcast") {
      return ok({ ignored: "group_or_status" });
    }

    const phone = extractWahaPhone(payload);
    if (!phone) return ok({ ignored: "invalid_phone" });

    const rawMsgId =
      typeof payload.id === "string"
        ? payload.id
        : typeof payload.id?._serialized === "string"
          ? payload.id._serialized
          : "";
    const waMessageId = rawMsgId ? `waha.${rawMsgId}` : undefined;
    const senderName =
      payload._data?.notifyName || payload.notifyName || payload.pushName || undefined;
    let textBody = String(payload.body || payload.caption || "").trim();
    let msgType = "text";
    let mediaUrl: string | undefined;

    // 2. Recepción de multimedia (imagen, PDF/documento, audio) — nunca bloquea el mensaje si falla guardado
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
          // Formatos como audio/ogg o documentos Office no bloquean el registro del mensaje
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
      await fireAutomation("mensaje_entrante", {
        conversationId: res.conversation.id,
        text: textBody,
      });
      await runAiAutoReply(res.conversation.id);
    }

    return ok({ received: true, messageId: res.message.id, type: msgType, hasMedia: Boolean(mediaUrl) });
  } catch (err) {
    console.error("WAHA webhook error:", err);
    return fail("Error procesando webhook WAHA", 400);
  }
}
