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

const globalSync = globalThis as unknown as { __wahaLastAutoSyncAt?: number };

/**
 * Sincroniza chats recientes y sus últimos mensajes desde WAHA hacia la bandeja /app/conversaciones.
 * Idempotente: deduplica mensajes por `waMessageId`.
 * Soporta modo automático (`{ auto: true }`) con enfriamiento de 12 s para respaldo en vivo cuando
 * el webhook aún no está configurado en el contenedor WAHA.
 */
export async function POST(req: Request) {
  const user = await apiPermission("inbox:use");
  if (user instanceof Response) return user;

  const body = (await req.json().catch(() => ({}))) as { auto?: boolean };
  const isAuto = Boolean(body?.auto);

  if (isAuto) {
    const last = globalSync.__wahaLastAutoSyncAt ?? 0;
    if (Date.now() - last < 12_000) {
      return ok({ ok: true, skipped: true, syncedChats: 0, syncedMessages: 0 });
    }
    globalSync.__wahaLastAutoSyncAt = Date.now();
  }

  const cfg = await getWahaConfig();
  if (!cfg.enabled) {
    return fail("WAHA no está habilitado en Configuración.", 400);
  }

  try {
    const chats = await wahaFetchRecentChats(cfg, isAuto ? 12 : 25);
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

      const remoteMsgs = await wahaFetchChatMessages(cfg, chat.id, isAuto ? 8 : 20);
      if (remoteMsgs.length === 0) continue;

      remoteMsgs.sort((a, b) => a.timestamp - b.timestamp);

      let latestMsgAt: Date | null = conv.lastMessageAt;
      let latestInboundAt: Date | null = conv.lastInboundAt;
      let latestPreview: string | null = conv.lastPreview;
      let newInboundCount = 0;

      for (const m of remoteMsgs) {
        const waId = `waha.${m.id}`;
        const existing = await db.message.findUnique({ where: { waMessageId: waId }, select: { id: true, status: true } });
        const createdAt = new Date(m.timestamp > 1e12 ? m.timestamp : m.timestamp * 1000);
        const mappedStatus = m.fromMe ? (mapWahaAckToStatus(m.ack) ?? "enviado") : "recibido";

        if (!existing) {
          await db.message.create({
            data: {
              conversationId: conv.id,
              direction: m.fromMe ? "out" : "in",
              type: m.hasMedia ? "document" : "text",
              body: m.body,
              status: mappedStatus,
              waMessageId: waId,
              createdAt,
            },
          });
          syncedMessages += 1;
          if (!m.fromMe) newInboundCount += 1;
        } else if (m.fromMe && mappedStatus !== existing.status) {
          await db.message.update({
            where: { id: existing.id },
            data: { status: mappedStatus },
          });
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
            ...(newInboundCount > 0 ? { unread: { increment: newInboundCount }, status: "abierta" } : {}),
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
