/**
 * Cliente de bajo nivel para Meta WhatsApp Cloud API (Graph API).
 * Docs: https://developers.facebook.com/docs/whatsapp/cloud-api
 *
 * Con META_MOCK_MODE=true no se hace ninguna llamada HTTP: se devuelve un id simulado.
 */
import crypto from "node:crypto";
import { resolveSocialToken } from "./social-config";

export type MetaSendResult = { ok: true; id: string; mock: boolean } | { ok: false; error: string };

export function metaConfig() {
  const mock = process.env.META_MOCK_MODE !== "false";
  return {
    mock,
    version: process.env.META_API_VERSION || "v21.0",
    phoneNumberId: process.env.META_PHONE_NUMBER_ID || "",
    wabaId: process.env.META_WABA_ID || "",
    token: process.env.META_ACCESS_TOKEN || "",
    appSecret: process.env.META_APP_SECRET || "",
    verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN || "",
    otpTemplate: process.env.META_OTP_TEMPLATE || "codigo_verificacion",
    configured: Boolean(process.env.META_PHONE_NUMBER_ID && process.env.META_ACCESS_TOKEN),
  };
}

async function post(payload: Record<string, unknown>): Promise<MetaSendResult> {
  const cfg = metaConfig();
  if (cfg.mock) {
    return { ok: true, id: `wamid.mock.${crypto.randomUUID()}`, mock: true };
  }
  if (!cfg.configured) return { ok: false, error: "Meta no está configurado (META_PHONE_NUMBER_ID / META_ACCESS_TOKEN)" };
  try {
    const res = await fetch(`https://graph.facebook.com/${cfg.version}/${cfg.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...payload }),
    });
    const data = (await res.json()) as { messages?: { id: string }[]; error?: { message: string; code?: number } };
    if (!res.ok || !data.messages?.[0]?.id) {
      return { ok: false, error: data.error?.message || `Error HTTP ${res.status}` };
    }
    return { ok: true, id: data.messages[0].id, mock: false };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error de red" };
  }
}

export function metaSendText(to: string, body: string) {
  return post({ to, type: "text", text: { preview_url: true, body } });
}

/** Envía texto a Facebook Messenger o Instagram DM vía Meta Graph API (o mock si META_MOCK_MODE=true). */
export async function metaSendSocialText(
  channel: "messenger" | "instagram",
  recipientId: string,
  body: string,
): Promise<MetaSendResult> {
  const cfg = metaConfig();
  if (cfg.mock) {
    return { ok: true, id: `${channel}.mock.${crypto.randomUUID()}`, mock: true };
  }
  const { token } = await resolveSocialToken(channel);
  if (!token) {
    return { ok: false, error: `Falta configurar token de ${channel === "instagram" ? "Instagram" : "Messenger"}` };
  }
  try {
    const res = await fetch(`https://graph.facebook.com/${cfg.version}/me/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipient: { id: recipientId },
        messaging_type: "RESPONSE",
        message: { text: body },
      }),
    });
    const data = (await res.json()) as { message_id?: string; error?: { message: string } };
    if (!res.ok || !data.message_id) {
      return { ok: false, error: data.error?.message || `Error HTTP ${res.status}` };
    }
    return { ok: true, id: data.message_id, mock: false };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error de red" };
  }
}

/** Envía texto a Telegram Bot API (o mock si META_MOCK_MODE=true). */
export async function telegramSendText(chatId: string, body: string): Promise<MetaSendResult> {
  const cfg = metaConfig();
  if (cfg.mock) {
    return { ok: true, id: `telegram.mock.${crypto.randomUUID()}`, mock: true };
  }
  const { token } = await resolveSocialToken("telegram");
  if (!token) {
    return { ok: false, error: "Falta configurar TELEGRAM_BOT_TOKEN en Integraciones o .env" };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ chat_id: chatId, text: body }),
    });
    const data = (await res.json()) as { ok?: boolean; result?: { message_id?: number }; description?: string };
    if (!res.ok || !data.ok || !data.result?.message_id) {
      return { ok: false, error: data.description || `Error HTTP ${res.status}` };
    }
    return { ok: true, id: `tg.${data.result.message_id}`, mock: false };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error de red" };
  }
}

export function metaSendTemplate(to: string, name: string, language: string, params: string[] = []) {
  return post({
    to,
    type: "template",
    template: {
      name,
      language: { code: language },
      components: params.length
        ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }]
        : [],
    },
  });
}

/** Plantilla de autenticación (OTP) con botón de copiar código. */
export function metaSendOtp(to: string, code: string) {
  const cfg = metaConfig();
  return post({
    to,
    type: "template",
    template: {
      name: cfg.otpTemplate,
      language: { code: "es" },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    },
  });
}

export function metaMarkRead(waMessageId: string) {
  return post({ status: "read", message_id: waMessageId });
}

/** Valida la firma X-Hub-Signature-256 del webhook. Si no hay APP_SECRET se omite (solo desarrollo). */
export function verifyMetaSignature(rawBody: string, signature: string | null) {
  const { appSecret } = metaConfig();
  if (!appSecret) return true;
  if (!signature?.startsWith("sha256=")) return false;
  const expected = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const a = Buffer.from(signature.slice(7));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Reemplaza {{1}}, {{2}}... por los parámetros para mostrar la vista previa local. */
export function renderTemplate(body: string, params: string[]) {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, i: string) => params[Number(i) - 1] ?? `{{${i}}}`);
}

/** Estados de Meta -> estados internos */
export const META_STATUS_MAP: Record<string, string> = {
  sent: "enviado",
  delivered: "entregado",
  read: "leido",
  failed: "fallido",
};
