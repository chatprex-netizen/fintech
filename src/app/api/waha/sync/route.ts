import { apiPermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { getOrCreateConversation } from "@/lib/messaging";
import {
  getWahaConfig,
  mapWahaAckToStatus,
  normalizeWahaPhone,
  wahaFetchChatMessages,
  wahaFetchRecentChats,
} from "@/lib/waha";

/**
 * Sincroniza chats recientes y sus últimos mensajes desde WAHA hacia la bandeja /app/conversaciones.
 * Idempotente: deduplica mensajes por `waMessageId`.
 */
export async function POST() {
  const user = await apiPermission("inbox:use");
  if (user instanceof Response) return user;

  const cfg = await getWahaConfig();
  if (!cfg.enabled) {
    return fail("WAHA no está habilitado en Configuración.", 400);
  }

  try {
    const chats = await wahaFetchRecentChats(cfg, 20);
    let syncedChats = 0;
    let syncedMessages = 0;

    for (const chat of chats) {
      const phone = normalizeWahaPhone(chat.id);
      if (!phone || phone.length < 9 || phone.length > 15) continue;

      const conv = await getOrCreateConversation(phone, {
        name: chat.name && chat.name !== phone ? chat.name : undefined,
        channel: "whatsapp",
      });
      syncedChats += 1;

      const remoteMsgs = await wahaFetchChatMessages(cfg, chat.id, 15);
      if (remoteMsgs.length === 0) continue;

      remoteMsgs.sort((a, b) => a.timestamp - b.timestamp);

      let latestMsgAt: Date | null = conv.lastMessageAt;
      let latestInboundAt: Date | null = conv.lastInboundAt;
      let latestPreview: string | null = conv.lastPreview;

      for (const m of remoteMsgs) {
        const waId = `waha.${m.id}`;
        const existing = await db.message.findUnique({ where: { waMessageId: waId }, select: { id: true } });
        const createdAt = new Date(m.timestamp > 1e12 ? m.timestamp : m.timestamp * 1000);

        if (!existing) {
          await db.message.create({
            data: {
              conversationId: conv.id,
              direction: m.fromMe ? "out" : "in",
              type: m.hasMedia ? "document" : "text",
              body: m.body,
              status: m.fromMe ? (mapWahaAckToStatus(m.ack) ?? "enviado") : "recibido",
              waMessageId: waId,
              createdAt,
            },
          });
          syncedMessages += 1;
        }

        if (!latestMsgAt || createdAt > latestMsgAt) {
          latestMsgAt = createdAt;
          latestPreview = m.body.slice(0, 120);
        }
        if (!m.fromMe && (!latestInboundAt || createdAt > latestInboundAt)) {
          latestInboundAt = createdAt;
        }
      }

      if (latestMsgAt) {
        await db.conversation.update({
          where: { id: conv.id },
          data: {
            lastMessageAt: latestMsgAt,
            lastInboundAt: latestInboundAt,
            lastPreview: latestPreview,
          },
        });
      }
    }

    return ok({ ok: true, syncedChats, syncedMessages });
  } catch (err) {
    return fail(
      err instanceof Error ? err.message : "No se pudieron sincronizar los chats desde WAHA",
      502,
    );
  }
}
