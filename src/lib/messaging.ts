/**
 * Capa de mensajería de alto nivel: envía por Meta y persiste Conversation + Message.
 * Úsala desde rutas, automatizaciones y el portal. Nunca llames a meta.ts directamente
 * si quieres que el mensaje aparezca en el inbox.
 */
import crypto from "node:crypto";
import { db } from "./db";
import { metaSendSocialText, metaSendTemplate, metaSendText, renderTemplate, telegramSendText } from "./meta";
import { getWahaConfig, wahaSendMedia, wahaSendText } from "./waha";
import type { OmniChannel } from "./channels";

const WINDOW_MS = 24 * 60 * 60 * 1000;

export async function getOrCreateConversation(
  phone: string,
  opts: { name?: string; leadId?: string; clientId?: string; channel?: OmniChannel; externalId?: string } = {},
) {
  const existing = await db.conversation.findUnique({ where: { phone } });
  if (existing) {
    const data: Record<string, string> = {};
    if (opts.leadId && !existing.leadId) data.leadId = opts.leadId;
    if (opts.clientId && !existing.clientId) data.clientId = opts.clientId;
    if (opts.name && !existing.name) data.name = opts.name;
    if (opts.externalId && !existing.externalId) data.externalId = opts.externalId;
    if (Object.keys(data).length) return db.conversation.update({ where: { id: existing.id }, data });
    return existing;
  }
  const channel = opts.channel ?? "whatsapp";
  // Vincular automáticamente con lead / cliente existente por teléfono en WhatsApp
  const [client, lead] =
    channel === "whatsapp"
      ? await Promise.all([
          opts.clientId ? null : db.client.findFirst({ where: { phone } }),
          opts.leadId ? null : db.lead.findFirst({ where: { phone }, orderBy: { createdAt: "desc" } }),
        ])
      : [null, null];
  return db.conversation.create({
    data: {
      phone,
      channel,
      externalId: opts.externalId ?? null,
      name: opts.name ?? (client ? `${client.firstName} ${client.lastName}` : lead ? `${lead.firstName} ${lead.lastName}` : null),
      leadId: opts.leadId ?? lead?.id ?? null,
      clientId: opts.clientId ?? client?.id ?? null,
    },
  });
}

export function isWindowOpen(lastInboundAt: Date | null | undefined) {
  return Boolean(lastInboundAt && Date.now() - new Date(lastInboundAt).getTime() < WINDOW_MS);
}

type SendCtx = {
  userId?: string;
  automationId?: string;
  leadId?: string;
  clientId?: string;
  name?: string;
  channel?: OmniChannel;
  externalId?: string;
};

export async function sendText(phone: string, body: string, ctx: SendCtx = {}) {
  const conv = await getOrCreateConversation(phone, ctx);
  const channel = (conv.channel || "whatsapp") as OmniChannel;

  let res: Awaited<ReturnType<typeof metaSendText>>;
  if (channel === "whatsapp") {
    // Híbrido: si WAHA está habilitado, envía texto libre vía WAHA (con protección de contactos guardados)
    const waha = await getWahaConfig();
    if (waha.enabled) {
      res = await wahaSendText(phone, body);
    } else {
      res = await metaSendText(phone, body);
    }
  } else if (channel === "messenger" || channel === "instagram") {
    const recipientId = conv.externalId || phone.replace(/^(messenger|instagram):/, "");
    res = await metaSendSocialText(channel, recipientId, body);
  } else if (channel === "telegram") {
    const chatId = phone.replace(/^telegram:/, "");
    res = await telegramSendText(chatId, body);
  } else {
    // chatweb, tiktok: persistido directamente en bandeja omnicanal
    res = { ok: true, id: `${channel}.${crypto.randomUUID()}`, mock: false };
  }

  return persistOutbound(conv.id, { type: "text", body }, res, ctx);
}

/** Envía multimedia (imágenes, PDFs, audio) vía WAHA con guardia de contactos guardados y lo persiste en el inbox. */
export async function sendMedia(
  phone: string,
  media: {
    base64: string;
    mimeType: string;
    filename: string;
    caption?: string;
    mediaUrl: string;
  },
  ctx: SendCtx = {},
) {
  const conv = await getOrCreateConversation(phone, ctx);
  const msgType = media.mimeType.startsWith("image/")
    ? "image"
    : media.mimeType.startsWith("audio/")
      ? "audio"
      : "document";

  const waha = await getWahaConfig();
  const res = waha.enabled
    ? await wahaSendMedia(phone, media)
    : { ok: false as const, error: "Activa WAHA en Configuración para enviar archivos multimedia por WhatsApp." };

  const body = media.caption?.trim() || `[${msgType === "image" ? "Imagen" : "Archivo"}: ${media.filename}]`;
  return persistOutbound(conv.id, { type: msgType, body, mediaUrl: media.mediaUrl }, res, ctx);
}

/** Las plantillas oficiales (ej. recordatorios de vencimiento) SIEMPRE se envían por Meta Cloud API oficial. */
export async function sendTemplate(phone: string, templateName: string, params: string[], ctx: SendCtx = {}) {
  const tpl = await db.template.findUnique({ where: { name: templateName } });
  const conv = await getOrCreateConversation(phone, ctx);
  const res = await metaSendTemplate(phone, templateName, tpl?.language ?? "es", params);
  const body = tpl ? renderTemplate(tpl.body, params) : `[Plantilla ${templateName}] ${params.join(" · ")}`;
  return persistOutbound(conv.id, { type: "template", body, templateName }, res, ctx);
}

async function persistOutbound(
  conversationId: string,
  msg: { type: string; body: string; templateName?: string; mediaUrl?: string },
  res: Awaited<ReturnType<typeof metaSendText>>,
  ctx: SendCtx,
) {
  const message = await db.message.create({
    data: {
      conversationId,
      direction: "out",
      type: msg.type,
      body: msg.body,
      templateName: msg.templateName,
      mediaUrl: msg.mediaUrl,
      status: res.ok ? "enviado" : "fallido",
      waMessageId: res.ok ? res.id : null,
      error: res.ok ? null : res.error,
      userId: ctx.userId,
      automationId: ctx.automationId,
    },
  });
  await db.conversation.update({
    where: { id: conversationId },
    data: { lastMessageAt: new Date(), lastPreview: msg.body.slice(0, 120) },
  });
  return { ok: res.ok, message, error: res.ok ? undefined : res.error };
}

/** Registra un mensaje entrante (usado por el webhook omnicanal, chatweb y simulador). */
export async function recordInbound(params: {
  phone: string;
  name?: string;
  body: string;
  type?: string;
  waMessageId?: string;
  mediaUrl?: string;
  channel?: OmniChannel;
  externalId?: string;
}) {
  const conv = await getOrCreateConversation(params.phone, {
    name: params.name,
    channel: params.channel,
    externalId: params.externalId,
  });
  if (params.waMessageId) {
    const dup = await db.message.findUnique({ where: { waMessageId: params.waMessageId } });
    if (dup) return { conversation: conv, message: dup, duplicate: true };
  }
  const message = await db.message.create({
    data: {
      conversationId: conv.id,
      direction: "in",
      type: params.type ?? "text",
      body: params.body,
      waMessageId: params.waMessageId,
      mediaUrl: params.mediaUrl,
      status: "recibido",
    },
  });
  const now = new Date();
  const conversation = await db.conversation.update({
    where: { id: conv.id },
    data: {
      lastMessageAt: now,
      lastInboundAt: now,
      lastPreview: params.body.slice(0, 120),
      unread: { increment: 1 },
      status: conv.status === "cerrada" ? "abierta" : conv.status,
    },
  });
  return { conversation, message, duplicate: false };
}
