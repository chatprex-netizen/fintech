import { db } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { recordInbound } from "@/lib/messaging";
import { getWahaConfig, normalizeWahaPhone } from "@/lib/waha";
import { saveFile } from "@/lib/storage";

/**
 * Webhook receptor de WAHA (WhatsApp HTTP API).
 * Configurar en WAHA: WHATSAPP_HOOK_URL=http://host.docker.internal:3000/api/waha/webhook
 * Soporta recepción de texto y multimedia (imágenes, PDFs, audios) guardándolos en storage privado.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const event = String(body?.event || "");
    const payload = body?.payload;

    if (!payload || (event && event !== "message" && event !== "message.any")) {
      return ok({ ignored: true });
    }

    // Ignorar mensajes salientes propios, estados y grupos
    if (payload.fromMe) return ok({ ignored: "fromMe" });
    const rawFrom = String(payload.from || "");
    if (!rawFrom || rawFrom.endsWith("@g.us") || rawFrom === "status@broadcast") {
      return ok({ ignored: "group_or_status" });
    }

    const phone = normalizeWahaPhone(rawFrom.replace(/@c\.us$|@lid$/i, ""));
    if (!phone) return ok({ ignored: "invalid_phone" });

    const waMessageId = payload.id ? `waha.${String(payload.id)}` : undefined;
    const senderName =
      payload._data?.notifyName || payload.notifyName || payload.pushName || undefined;
    let textBody = String(payload.body || payload.caption || "").trim();
    let msgType = "text";
    let mediaUrl: string | undefined;

    // Recepción de multimedia (imagen, PDF/documento, audio)
    if (payload.hasMedia && payload.media) {
      const cfg = await getWahaConfig();
      const mime = String(payload.media.mimetype || "application/octet-stream");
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

      if (fileBuf && fileBuf.length > 0 && fileBuf.length <= 10 * 1024 * 1024) {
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

    return ok({ received: true, messageId: res.message.id, type: msgType, hasMedia: Boolean(mediaUrl) });
  } catch (err) {
    console.error("WAHA webhook error:", err);
    return fail("Error procesando webhook WAHA", 400);
  }
}
