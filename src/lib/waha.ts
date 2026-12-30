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
  const withoutDomain = phone.split("@")[0] ?? "";
  const withoutDevice = withoutDomain.split(":")[0] ?? "";
  const digits = withoutDevice.replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("9")) return `51${digits}`;
  return digits;
}

/** Extrae el número real de teléfono de un payload WAHA (incluye fallback para JIDs @lid). */
export function extractWahaPhone(payload: {
  from?: unknown;
  chatId?: unknown;
  _data?: {
    key?: { remoteJidAlt?: unknown; participantAlt?: unknown };
    Info?: { SenderAlt?: unknown; Chat?: unknown };
  };
}): string {
  const candidates = [
    payload._data?.key?.remoteJidAlt,
    payload._data?.key?.participantAlt,
    payload._data?.Info?.SenderAlt,
    payload.from,
    payload.chatId,
  ];

  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw) continue;
    if (raw.endsWith("@g.us") || raw === "status@broadcast") continue;
    // Preferir JIDs que no sean @lid cuando existan alternativas
    if (raw.endsWith("@lid")) continue;
    const norm = normalizeWahaPhone(raw);
    if (norm.length >= 9 && norm.length <= 15) return norm;
  }

  // Fallback final si solo vino @lid
  const fallback = typeof payload.from === "string" ? normalizeWahaPhone(payload.from) : "";
  return fallback.length >= 9 ? fallback : "";
}

/** Mapea el código numérico ACK de WAHA/WhatsApp al estado de Message en Fintech. */
export function mapWahaAckToStatus(ack: unknown): "enviado" | "entregado" | "leido" | null {
  const n = typeof ack === "number" ? ack : Number(ack);
  if (n === 1) return "enviado";
  if (n === 2) return "entregado";
  if (n === 3 || n === 4) return "leido";
  return null;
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

/** Genera un retardo aleatorio en milisegundos dentro de [minSec, maxSec] segundos. */
export function pickRandomDelayMs(minSec = 10, maxSec = 30): number {
  const low = Math.max(0, Math.min(minSec, maxSec));
  const high = Math.max(low, maxSec);
  const seconds = low + Math.random() * (high - low);
  return Math.round(seconds * 1000);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Marca el chat como visto en WAHA (mejor esfuerzo). */
export async function wahaSendSeen(phone: string): Promise<void> {
  try {
    const cfg = await getWahaConfig();
    if (!cfg.enabled) return;
    await fetch(`${cfg.url}/api/sendSeen`, {
      method: "POST",
      headers: wahaHeaders(cfg),
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ session: cfg.session, chatId: toWahaChatId(phone) }),
    }).catch(() => null);
  } catch {
    // silencioso
  }
}

/** Activa el indicador "escribiendo..." en WhatsApp vía WAHA. */
export async function wahaStartTyping(phone: string): Promise<void> {
  try {
    const cfg = await getWahaConfig();
    if (!cfg.enabled) return;
    await fetch(`${cfg.url}/api/startTyping`, {
      method: "POST",
      headers: wahaHeaders(cfg),
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ session: cfg.session, chatId: toWahaChatId(phone) }),
    }).catch(() => null);
  } catch {
    // silencioso
  }
}

/** Detiene el indicador "escribiendo..." en WhatsApp vía WAHA. */
export async function wahaStopTyping(phone: string): Promise<void> {
  try {
    const cfg = await getWahaConfig();
    if (!cfg.enabled) return;
    await fetch(`${cfg.url}/api/stopTyping`, {
      method: "POST",
      headers: wahaHeaders(cfg),
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ session: cfg.session, chatId: toWahaChatId(phone) }),
    }).catch(() => null);
  } catch {
    // silencioso
  }
}

/**
 * Simula comportamiento humano antes de enviar una respuesta automática:
 * 1. Pausa breve de lectura (25% del tiempo) + marca visto (`sendSeen`).
 * 2. Activa "escribiendo..." (`startTyping`) durante el 75% restante (refrescando si supera 10 s).
 * 3. Detiene "escribiendo..." (`stopTyping`) justo antes de enviar el mensaje.
 * Duración total aleatoria entre 10 y 30 segundos por defecto.
 */
export async function simulateHumanTypingDelay(
  phone: string,
  opts: { minSec?: number; maxSec?: number } = {},
): Promise<number> {
  const minSec = opts.minSec ?? 10;
  const maxSec = opts.maxSec ?? 30;
  const totalMs = pickRandomDelayMs(minSec, maxSec);
  if (totalMs <= 0) return 0;

  const isWhatsappPhone = /^\d{9,15}$/.test(normalizeWahaPhone(phone)) && !phone.includes(":");
  if (!isWhatsappPhone) {
    await sleep(totalMs);
    return totalMs;
  }

  // Fase 1: pausa breve de lectura (2–6 s aprox., 25% del total)
  const readMs = Math.min(6000, Math.max(1500, Math.round(totalMs * 0.25)));
  const typingMs = Math.max(1000, totalMs - readMs);

  await sleep(readMs);
  await wahaSendSeen(phone);

  // Fase 2: simular "escribiendo..." (WhatsApp expira el estado cada ~10 s, así que lo refrescamos)
  await wahaStartTyping(phone);
  let remaining = typingMs;
  while (remaining > 0) {
    const chunk = Math.min(remaining, 9000);
    await sleep(chunk);
    remaining -= chunk;
    if (remaining > 1500) {
      await wahaStartTyping(phone);
    }
  }
  await wahaStopTyping(phone);

  return totalMs;
}

export type WahaChatItem = {
  id: string;
  name?: string;
  unreadCount?: number;
  lastMessage?: {
    id?: string;
    body?: string;
    timestamp?: number;
    fromMe?: boolean;
  };
};

export type WahaRemoteMessage = {
  id: string;
  body: string;
  fromMe: boolean;
  timestamp: number;
  ack?: number;
  hasMedia?: boolean;
};

/** Consulta chats recientes directamente desde WAHA para sincronizarlos con el inbox. */
export async function wahaFetchRecentChats(cfg: WahaConfig, limit = 25): Promise<WahaChatItem[]> {
  const res = await fetch(
    `${cfg.url}/api/${encodeURIComponent(cfg.session)}/chats?limit=${limit}`,
    { headers: wahaHeaders(cfg), signal: AbortSignal.timeout(12000) },
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`WAHA chats HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ""}`);
  }
  const raw = (await res.json().catch(() => [])) as Array<Record<string, unknown>>;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c) => {
      const id =
        typeof c.id === "string"
          ? c.id
          : typeof (c.id as { _serialized?: unknown })?._serialized === "string"
            ? String((c.id as { _serialized: string })._serialized)
            : "";
      return {
        id,
        name: typeof c.name === "string" ? c.name : undefined,
        unreadCount: typeof c.unreadCount === "number" ? c.unreadCount : undefined,
        lastMessage: (c.lastMessage as WahaChatItem["lastMessage"]) ?? undefined,
      };
    })
    .filter((c) => c.id && !c.id.endsWith("@g.us") && c.id !== "status@broadcast");
}

/** Obtiene los últimos mensajes de un chat específico en WAHA. */
export async function wahaFetchChatMessages(
  cfg: WahaConfig,
  chatId: string,
  limit = 20,
): Promise<WahaRemoteMessage[]> {
  const res = await fetch(
    `${cfg.url}/api/${encodeURIComponent(cfg.session)}/chats/${encodeURIComponent(chatId)}/messages?limit=${limit}&downloadMedia=false`,
    { headers: wahaHeaders(cfg), signal: AbortSignal.timeout(12000) },
  );
  if (!res.ok) return [];
  const raw = (await res.json().catch(() => [])) as Array<Record<string, unknown>>;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((m) => {
      const id =
        typeof m.id === "string"
          ? m.id
          : typeof (m.id as { _serialized?: unknown })?._serialized === "string"
            ? String((m.id as { _serialized: string })._serialized)
            : "";
      const body = String(m.body || m.caption || "").trim();
      const timestamp = typeof m.timestamp === "number" ? m.timestamp : Math.floor(Date.now() / 1000);
      return {
        id,
        body: body || (m.hasMedia ? "[Archivo multimedia]" : ""),
        fromMe: Boolean(m.fromMe),
        timestamp,
        ack: typeof m.ack === "number" ? m.ack : undefined,
        hasMedia: Boolean(m.hasMedia),
      };
    })
    .filter((m) => m.id && m.body);
}
