/**
 * Cliente WAHA (WhatsApp HTTP API vía teléfono propio / QR) con:
 * 1. Envío de texto y multimedia (imágenes, PDFs, documentos, audio).
 * 2. Guardia anti-masivos (límite por hora) y restricción estricta a contactos guardados.
 * 3. Notificaciones automáticas al equipo (nueva solicitud, pago, extensión).
 */
import crypto from "node:crypto";
import { db } from "./db";
import { getSettings } from "./records";
import type { MetaSendResult } from "./meta";

export type WahaConfig = {
  enabled: boolean;
  url: string;
  apiKey: string;
  session: string;
  adminNotifyPhone: string;
  onlySavedContacts: boolean;
  maxPerHour: number;
};

export async function getWahaConfig(): Promise<WahaConfig> {
  const s = await getSettings();
  const enabled = (s.waha_enabled ?? process.env.WAHA_ENABLED ?? "false") === "true";
  const url = (s.waha_url || process.env.WAHA_URL || "http://localhost:3001").replace(/\/+$/, "");
  const apiKey = (s.waha_api_key || process.env.WAHA_API_KEY || "").trim();
  const session = (s.waha_session || process.env.WAHA_SESSION || "default").trim();
  const adminNotifyPhone = (s.waha_admin_notify_phone || process.env.WAHA_ADMIN_NOTIFY_PHONE || s.company_phone || "").replace(/\D/g, "");
  const onlySavedContacts = (s.waha_only_saved_contacts ?? "true") !== "false";
  const maxPerHour = Math.max(5, Math.min(200, Number(s.waha_max_per_hour || 30) || 30));

  return { enabled, url, apiKey, session, adminNotifyPhone, onlySavedContacts, maxPerHour };
}

export function normalizeWahaPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("9")) return `51${digits}`;
  return digits;
}

export function toWahaChatId(phone: string): string {
  const clean = normalizeWahaPhone(phone);
  return clean.includes("@") ? clean : `${clean}@c.us`;
}

function wahaHeaders(cfg: WahaConfig): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(cfg.apiKey ? { "X-Api-Key": cfg.apiKey } : {}),
  };
}

/**
 * Guardia anti-baneo y anti-masivos:
 * - Bloquea envíos masivos si se supera el tope horario configurado.
 * - Si `onlySavedContacts` está activo, solo permite enviar a números guardados en CRM
 *   (Client / Lead / conversación con mensaje entrante previo) o agendados en el teléfono WAHA.
 */
export async function assertWahaAllowedRecipient(
  phone: string,
  cfg: WahaConfig,
  opts: { isInternalAdmin?: boolean; isBulk?: boolean } = {},
): Promise<{ allowed: true } | { allowed: false; reason: string }> {
  const clean = normalizeWahaPhone(phone);
  if (!clean || clean.length < 9) {
    return { allowed: false, reason: "Número de WhatsApp inválido." };
  }

  // Notificaciones internas al teléfono del equipo siempre están permitidas
  if (opts.isInternalAdmin && cfg.adminNotifyPhone && clean === normalizeWahaPhone(cfg.adminNotifyPhone)) {
    return { allowed: true };
  }

  // 1. Bloqueo de envíos masivos / rate limit horario
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const sentLastHour = await db.message.count({
    where: {
      direction: "out",
      createdAt: { gte: oneHourAgo },
      waMessageId: { startsWith: "waha." },
    },
  });
  if (sentLastHour >= cfg.maxPerHour) {
    return {
      allowed: false,
      reason: `Límite anti-masivos alcanzado (${cfg.maxPerHour} mensajes/hora por WAHA). Espera unos minutos o usa Meta API.`,
    };
  }

  // 2. Restricción estricta a contactos guardados
  if (cfg.onlySavedContacts) {
    const phoneVariants = [clean, clean.startsWith("51") ? clean.slice(2) : `51${clean}`];
    const [client, lead, inboundConv] = await Promise.all([
      db.client.findFirst({ where: { phone: { in: phoneVariants } }, select: { id: true } }),
      db.lead.findFirst({ where: { phone: { in: phoneVariants } }, select: { id: true } }),
      db.conversation.findFirst({
        where: { phone: { in: phoneVariants }, lastInboundAt: { not: null } },
        select: { id: true },
      }),
    ]);

    const savedInCrm = Boolean(client || lead || inboundConv);

    // Si es envío masivo, exigir obligatoriamente que esté guardado como contacto en el teléfono WAHA
    if (opts.isBulk && !savedInCrm) {
      return {
        allowed: false,
        reason: "Bloqueado: no se permiten mensajes masivos a números que no estén guardados como contacto.",
      };
    }

    if (!savedInCrm) {
      // Última verificación contra la agenda del teléfono en WAHA
      const inPhoneBook = await checkWahaPhoneContact(clean, cfg);
      if (!inPhoneBook) {
        return {
          allowed: false,
          reason:
            "Envío restringido por seguridad WAHA: el número no está guardado como contacto en Fintech ni en la agenda del teléfono.",
        };
      }
    }
  }

  return { allowed: true };
}

async function checkWahaPhoneContact(cleanPhone: string, cfg: WahaConfig): Promise<boolean> {
  try {
    const res = await fetch(
      `${cfg.url}/api/contacts?contactId=${encodeURIComponent(toWahaChatId(cleanPhone))}&session=${encodeURIComponent(cfg.session)}`,
      { headers: wahaHeaders(cfg), signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { isMyContact?: boolean; name?: string };
    return Boolean(data?.isMyContact);
  } catch {
    return false;
  }
}

export async function wahaSendText(
  phone: string,
  text: string,
  opts: { isInternalAdmin?: boolean; isBulk?: boolean } = {},
): Promise<MetaSendResult> {
  const cfg = await getWahaConfig();
  if (!cfg.enabled) {
    return { ok: false, error: "WAHA no está habilitado en Configuración." };
  }

  const guard = await assertWahaAllowedRecipient(phone, cfg, opts);
  if (!guard.allowed) {
    return { ok: false, error: guard.reason };
  }

  try {
    const res = await fetch(`${cfg.url}/api/sendText`, {
      method: "POST",
      headers: wahaHeaders(cfg),
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        session: cfg.session,
        chatId: toWahaChatId(phone),
        text,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; _data?: { id?: { _serialized?: string } }; message?: string };
    if (!res.ok) {
      return { ok: false, error: data.message || `Error WAHA HTTP ${res.status}` };
    }
    const rawId = data.id || data._data?.id?._serialized || crypto.randomUUID();
    return { ok: true, id: `waha.${rawId}`, mock: false };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `WAHA sin conexión: ${e.message}` : "Error de red con WAHA" };
  }
}

export async function wahaSendMedia(
  phone: string,
  media: {
    base64: string;
    mimeType: string;
    filename: string;
    caption?: string;
  },
  opts: { isInternalAdmin?: boolean } = {},
): Promise<MetaSendResult> {
  const cfg = await getWahaConfig();
  if (!cfg.enabled) {
    return { ok: false, error: "WAHA no está habilitado en Configuración." };
  }

  const guard = await assertWahaAllowedRecipient(phone, cfg, opts);
  if (!guard.allowed) {
    return { ok: false, error: guard.reason };
  }

  const isImage = media.mimeType.startsWith("image/");
  const endpoint = isImage ? "/api/sendImage" : "/api/sendFile";

  try {
    const res = await fetch(`${cfg.url}${endpoint}`, {
      method: "POST",
      headers: wahaHeaders(cfg),
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        session: cfg.session,
        chatId: toWahaChatId(phone),
        caption: media.caption || "",
        file: {
          mimetype: media.mimeType,
          filename: media.filename,
          data: media.base64,
        },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!res.ok) {
      return { ok: false, error: data.message || `Error WAHA media HTTP ${res.status}` };
    }
    return { ok: true, id: `waha.${data.id || crypto.randomUUID()}`, mock: false };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `WAHA media error: ${e.message}` : "Error de red WAHA" };
  }
}

/**
 * Envía una notificación operativa automática al WhatsApp del equipo vía WAHA
 * (nueva solicitud, pago de cuota o extensión). Nunca falla el flujo principal si WAHA está offline.
 */
export async function notifyTeamViaWaha(message: string): Promise<void> {
  try {
    const cfg = await getWahaConfig();
    if (!cfg.enabled || !cfg.adminNotifyPhone) return;
    await wahaSendText(cfg.adminNotifyPhone, message, { isInternalAdmin: true });
  } catch (err) {
    console.warn("WAHA team notify warning:", err);
  }
}
