/**
 * Capa centralizada de IA multi-proveedor (Gemini, OpenAI, Groq, xAI Grok, DeepSeek, Kimi y Custom OpenAI-compatible).
 * Soporta selección global para la app y selección independiente por agente de IA.
 * Las API keys se leen desde variables de entorno o cifradas (AES-256-GCM) en BD y nunca se envían al cliente.
 */

import { db } from "./db";
import { decryptSecret, maskApiKey } from "./ai-crypto";
import {
  AI_PROVIDERS,
  isAiProviderId,
  type AiAgentId,
  type AiProviderId,
} from "./ai-providers";

export type AiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export type ResolvedAiConfig = {
  configured: boolean;
  provider: AiProviderId;
  model: string;
  key: string;
  baseUrl: string;
  source: "env" | "db" | "none";
};

export type AiProviderStatus = {
  configured: boolean;
  source: "env" | "db" | "none";
  masked: string;
};

const AUTO_ORDER: AiProviderId[] = ["gemini", "openai", "groq", "grok", "deepseek", "kimi", "custom"];
const VISION_ORDER: AiProviderId[] = ["gemini", "openai", "grok", "groq", "custom"];

async function loadAiSettingsMap(): Promise<Record<string, string>> {
  try {
    const rows = await db.setting.findMany({
      where: { key: { startsWith: "ai_" } },
    });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  } catch {
    return {};
  }
}

function resolveProviderKey(
  provider: AiProviderId,
  settings: Record<string, string>,
): { key: string; source: "env" | "db" | "none" } {
  const envVar = AI_PROVIDERS[provider].envVar;
  const envKey = process.env[envVar]?.trim() || "";
  if (envKey) return { key: envKey, source: "env" };

  const dbKey = decryptSecret(settings[`ai_key_${provider}`]);
  if (dbKey) return { key: dbKey, source: "db" };

  return { key: "", source: "none" };
}

function resolveBaseUrl(provider: AiProviderId, settings: Record<string, string>): string {
  if (provider === "custom") {
    return (
      settings.ai_custom_base_url?.trim() ||
      process.env.AI_CUSTOM_BASE_URL?.trim() ||
      ""
    ).replace(/\/$/, "");
  }
  return AI_PROVIDERS[provider].defaultBaseUrl;
}

export async function getAiProvidersStatus(): Promise<{
  providers: Record<AiProviderId, AiProviderStatus>;
  customBaseUrl: string;
}> {
  const settings = await loadAiSettingsMap();
  const providers = {} as Record<AiProviderId, AiProviderStatus>;
  for (const id of AUTO_ORDER) {
    const { key, source } = resolveProviderKey(id, settings);
    providers[id] = {
      configured: Boolean(key) && (id !== "custom" || Boolean(resolveBaseUrl("custom", settings))),
      source,
      masked: maskApiKey(key),
    };
  }
  return {
    providers,
    customBaseUrl: resolveBaseUrl("custom", settings),
  };
}

export async function resolveAgentAiConfig(
  agent?: AiAgentId,
  requireVision = false,
): Promise<ResolvedAiConfig> {
  const settings = await loadAiSettingsMap();

  let appProvider: AiProviderId = isAiProviderId(settings.ai_provider)
    ? settings.ai_provider
    : isAiProviderId(process.env.AI_PROVIDER)
      ? (process.env.AI_PROVIDER as AiProviderId)
      : "gemini";

  // Si el proveedor por defecto no tiene clave configurada, buscar el primero configurado
  if (!resolveProviderKey(appProvider, settings).key) {
    const firstConfigured = AUTO_ORDER.find(
      (id) => Boolean(resolveProviderKey(id, settings).key) && (id !== "custom" || Boolean(resolveBaseUrl("custom", settings))),
    );
    if (firstConfigured) appProvider = firstConfigured;
  }

  const agentSettingProvider = agent ? settings[`ai_agent_${agent}_provider`] : undefined;
  const useAgentOverride = Boolean(agentSettingProvider && agentSettingProvider !== "default" && isAiProviderId(agentSettingProvider));

  let provider: AiProviderId = useAgentOverride ? (agentSettingProvider as AiProviderId) : appProvider;
  let model = useAgentOverride
    ? settings[`ai_agent_${agent}_model`]?.trim() || AI_PROVIDERS[provider].defaultModel
    : settings.ai_model?.trim() ||
      (provider === "gemini" ? process.env.GEMINI_MODEL?.trim() : process.env.AI_MODEL?.trim()) ||
      AI_PROVIDERS[provider].defaultModel;

  // Si se requiere visión (imágenes) y el proveedor elegido no la soporta, hacer fallback a un proveedor multimodal configurado
  if (requireVision && !AI_PROVIDERS[provider].supportsVision) {
    const visionFallback = VISION_ORDER.find(
      (id) => Boolean(resolveProviderKey(id, settings).key) && (id !== "custom" || Boolean(resolveBaseUrl("custom", settings))),
    );
    if (visionFallback) {
      provider = visionFallback;
      model =
        provider === "groq"
          ? "meta-llama/llama-4-scout-17b-16e-instruct"
          : provider === "grok"
            ? "grok-2-vision-1212"
            : AI_PROVIDERS[provider].defaultModel;
    }
  }

  const { key, source } = resolveProviderKey(provider, settings);
  const baseUrl = resolveBaseUrl(provider, settings);
  const configured = Boolean(key) && (provider !== "custom" || Boolean(baseUrl));

  return { configured, provider, model, key, baseUrl, source };
}

/** Compatibilidad retroactiva síncrona básica (solo variables de entorno). */
export function aiConfig() {
  const key = process.env.GEMINI_API_KEY?.trim() || "";
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  return { configured: Boolean(key), key, model };
}

function parseJsonLoose<T>(raw: string): T | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    // Extraer bloque ```json ... ``` o primer objeto { ... }
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim()) as T;
      } catch {
        // continuar
      }
    }
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function toOpenAiContent(parts: AiPart[]) {
  const hasImage = parts.some((p) => "inlineData" in p);
  if (!hasImage) {
    return parts.map((p) => ("text" in p ? p.text : "")).join("\n");
  }
  return parts.map((p) =>
    "text" in p
      ? { type: "text", text: p.text }
      : {
          type: "image_url",
          image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` },
        },
  );
}

async function requestOpenAiCompatible(
  cfg: ResolvedAiConfig,
  parts: AiPart[],
  systemInstruction: string | undefined,
  jsonMode: boolean,
): Promise<string | null> {
  const messages: { role: string; content: unknown }[] = [];
  if (systemInstruction) {
    messages.push({ role: "system", content: systemInstruction });
  }
  messages.push({ role: "user", content: toOpenAiContent(parts) });

  const endpoint = `${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`;
  const send = async (withResponseFormat: boolean) => {
    const body: Record<string, unknown> = {
      model: cfg.model,
      messages,
      temperature: jsonMode ? 0.1 : 0.4,
    };
    if (withResponseFormat && jsonMode) {
      body.response_format = { type: "json_object" };
    }
    return fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.key}`,
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify(body),
    });
  };

  let res = await send(jsonMode && cfg.provider !== "kimi" && cfg.provider !== "custom");
  if (!res.ok && res.status === 400 && jsonMode) {
    // Algunos modelos (ej. o1/reasoner o endpoints compatibles) rechazan response_format
    res = await send(false);
  }
  if (!res.ok) return null;

  const data = (await res.json()) as {
    choices?: { message?: { content?: string | null } }[];
  };
  return data.choices?.[0]?.message?.content?.trim() || null;
}

async function requestGemini(
  cfg: ResolvedAiConfig,
  parts: AiPart[],
  systemInstruction: string | undefined,
  jsonMode: boolean,
): Promise<string | null> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": cfg.key,
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: jsonMode ? 0.1 : 0.4,
          ...(jsonMode ? { responseMimeType: "application/json" } : {}),
        },
      }),
    },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

export async function callAiJson<T>(
  parts: AiPart[],
  systemInstruction?: string,
  agent?: AiAgentId,
): Promise<{ data: T; provider: AiProviderId } | null> {
  const requireVision = parts.some((p) => "inlineData" in p);
  const cfg = await resolveAgentAiConfig(agent, requireVision);
  if (!cfg.configured) return null;

  try {
    const raw =
      cfg.provider === "gemini"
        ? await requestGemini(cfg, parts, systemInstruction, true)
        : await requestOpenAiCompatible(cfg, parts, systemInstruction, true);
    if (!raw) return null;
    const parsed = parseJsonLoose<T>(raw);
    if (!parsed) return null;
    return { data: parsed, provider: cfg.provider };
  } catch {
    return null;
  }
}

export async function callAiText(
  parts: AiPart[],
  systemInstruction?: string,
  agent?: AiAgentId,
): Promise<{ text: string; provider: AiProviderId } | null> {
  const requireVision = parts.some((p) => "inlineData" in p);
  const cfg = await resolveAgentAiConfig(agent, requireVision);
  if (!cfg.configured) return null;

  try {
    const text =
      cfg.provider === "gemini"
        ? await requestGemini(cfg, parts, systemInstruction, false)
        : await requestOpenAiCompatible(cfg, parts, systemInstruction, false);
    if (!text) return null;
    return { text, provider: cfg.provider };
  } catch {
    return null;
  }
}

/** Alias de compatibilidad: usa el motor multi-proveedor configurado. */
export async function callGeminiJson<T>(
  parts: AiPart[],
  systemInstruction?: string,
  agent?: AiAgentId,
): Promise<T | null> {
  const res = await callAiJson<T>(parts, systemInstruction, agent);
  return res ? res.data : null;
}

/** Alias de compatibilidad: usa el motor multi-proveedor configurado. */
export async function callGeminiText(
  parts: AiPart[],
  systemInstruction?: string,
  agent?: AiAgentId,
): Promise<string | null> {
  const res = await callAiText(parts, systemInstruction, agent);
  return res ? res.text : null;
}

export async function testAiProviderConnection(
  provider: AiProviderId,
  modelOverride?: string,
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const settings = await loadAiSettingsMap();
  const { key } = resolveProviderKey(provider, settings);
  const baseUrl = resolveBaseUrl(provider, settings);

  if (!key) {
    return { ok: false, latencyMs: 0, message: `Falta configurar la API key de ${AI_PROVIDERS[provider].label}.` };
  }
  if (provider === "custom" && !baseUrl) {
    return { ok: false, latencyMs: 0, message: "Falta configurar la URL base del proveedor personalizado." };
  }

  const cfg: ResolvedAiConfig = {
    configured: true,
    provider,
    model: modelOverride?.trim() || AI_PROVIDERS[provider].defaultModel,
    key,
    baseUrl,
    source: "env",
  };

  const started = Date.now();
  try {
    const parts: AiPart[] = [{ text: 'Responde únicamente con JSON: {"status":"ok"}' }];
    const raw =
      provider === "gemini"
        ? await requestGemini(cfg, parts, undefined, true)
        : await requestOpenAiCompatible(cfg, parts, undefined, true);
    const latencyMs = Date.now() - started;
    if (!raw) {
      return { ok: false, latencyMs, message: "El proveedor no devolvió respuesta válida (verifica clave o modelo)." };
    }
    return {
      ok: true,
      latencyMs,
      message: `Conexión exitosa con ${AI_PROVIDERS[provider].label} (${cfg.model}) en ${latencyMs} ms.`,
    };
  } catch {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: "Error de red o tiempo de espera agotado al conectar con el proveedor.",
    };
  }
}

export type VoucherAnalysis = {
  amount: number | null;
  method: "yape" | "plin" | "transferencia" | "deposito" | null;
  bank: "Yape" | "Plin" | "BCP" | "Interbank" | "BBVA" | "Scotiabank" | "Banco de la Nación" | "Otro" | null;
  reference: string | null;
  dateText: string | null;
  confidence: "alta" | "media" | "baja";
  summary: string;
  mode: string;
};

export async function analyzeVoucherImage(buffer: Buffer, mimeType: string): Promise<VoucherAnalysis> {
  const base64 = buffer.toString("base64");
  const prompt = `Analiza esta imagen de un comprobante / voucher de pago en Perú (Yape, Plin, BCP, Interbank, BBVA, Scotiabank, Banco de la Nación, etc.).
Devuelve ÚNICAMENTE un JSON con esta estructura exacta:
{
  "amount": number | null,
  "method": "yape" | "plin" | "transferencia" | "deposito" | null,
  "bank": "Yape" | "Plin" | "BCP" | "Interbank" | "BBVA" | "Scotiabank" | "Banco de la Nación" | "Otro" | null,
  "reference": string | null,
  "dateText": string | null,
  "confidence": "alta" | "media" | "baja",
  "summary": string
}
Reglas:
- "amount" es el monto numérico en soles (ej. 150.50).
- "reference" es el número de operación o código de constancia.
- "summary" es una frase corta en español describiendo lo observado (máx 140 caracteres).`;

  const res = await callAiJson<Omit<VoucherAnalysis, "mode">>(
    [
      { text: prompt },
      { inlineData: { mimeType, data: base64 } },
    ],
    undefined,
    "vision",
  );

  if (res?.data) {
    const ai = res.data;
    return {
      amount: typeof ai.amount === "number" && Number.isFinite(ai.amount) ? ai.amount : null,
      method: ai.method ?? null,
      bank: ai.bank ?? null,
      reference: ai.reference ? String(ai.reference).trim() : null,
      dateText: ai.dateText ?? null,
      confidence: ai.confidence ?? "media",
      summary: ai.summary || "Comprobante analizado con Visión IA.",
      mode: res.provider,
    };
  }

  return {
    amount: null,
    method: null,
    bank: null,
    reference: null,
    dateText: null,
    confidence: "baja",
    summary: "Imagen cargada. Configura una API key de IA con visión (Gemini, OpenAI, Grok o Groq) para lectura automática.",
    mode: "local",
  };
}

export type IdentityAnalysis = {
  legible: boolean;
  faceMatch: "si" | "duda" | "no";
  dataMatch: boolean;
  extractedDni: string | null;
  extractedName: string | null;
  score: number;
  notes: string;
  mode: string;
};

export async function analyzeIdentityDocs(input: {
  dniFrontBuf: Buffer;
  dniFrontMime: string;
  selfieBuf?: Buffer | null;
  selfieMime?: string | null;
  declared: { dni: string; fullName: string; ocrMatch: boolean | null };
}): Promise<IdentityAnalysis> {
  const parts: AiPart[] = [
    {
      text: `Evalúa estos documentos de identidad de Perú para una solicitud de crédito.
Datos declarados por el solicitante: DNI "${input.declared.dni}", Nombre "${input.declared.fullName}".
Imagen 1: anverso del DNI.${input.selfieBuf ? " Imagen 2: selfie del solicitante." : ""}
Devuelve ÚNICAMENTE un JSON con:
{
  "legible": boolean,
  "faceMatch": "si" | "duda" | "no",
  "dataMatch": boolean,
  "extractedDni": string | null,
  "extractedName": string | null,
  "score": number,
  "notes": string
}
Donde "score" es de 0 a 100 según nitidez, coincidencia de datos y similitud facial, y "notes" es un resumen breve en español (máx 180 caracteres).`,
    },
    { inlineData: { mimeType: input.dniFrontMime, data: input.dniFrontBuf.toString("base64") } },
  ];

  if (input.selfieBuf && input.selfieMime) {
    parts.push({ inlineData: { mimeType: input.selfieMime, data: input.selfieBuf.toString("base64") } });
  }

  const res = await callAiJson<Omit<IdentityAnalysis, "mode">>(parts, undefined, "vision");
  if (res?.data) {
    const ai = res.data;
    return {
      legible: Boolean(ai.legible),
      faceMatch: ai.faceMatch ?? "duda",
      dataMatch: Boolean(ai.dataMatch),
      extractedDni: ai.extractedDni ?? null,
      extractedName: ai.extractedName ?? null,
      score: Math.max(0, Math.min(100, Math.round(Number(ai.score) || 0))),
      notes: ai.notes || "Validación completada con Visión IA.",
      mode: res.provider,
    };
  }

  const okOcr = input.declared.ocrMatch === true;
  return {
    legible: true,
    faceMatch: input.selfieBuf ? "duda" : "no",
    dataMatch: okOcr,
    extractedDni: okOcr ? input.declared.dni : null,
    extractedName: okOcr ? input.declared.fullName : null,
    score: okOcr ? 75 : 50,
    notes: "Análisis local basado en OCR (configura una API key de IA con visión para comparación facial).",
    mode: "local",
  };
}

export type WhatsappSuggestion = {
  reply: string;
  intent: string;
  escalateToHuman: boolean;
  mode: string;
};

export async function suggestWhatsappReply(ctx: {
  contactName: string;
  history: { direction: string; body: string }[];
  clientContext?: {
    loanCode: string;
    balance: number;
    nextDueAmount: number;
    nextDueDate: string | null;
    daysPastDue: number;
    renewalMissing: number;
  } | null;
  leadContext?: {
    code: string;
    stage: string;
    amount: number;
  } | null;
  paymentAccounts: { yape: string; plin: string; bank: string; cci: string };
  appUrl: string;
}): Promise<WhatsappSuggestion> {
  const lastInbound = [...ctx.history].reverse().find((m) => m.direction === "in")?.body ?? "";

  const contextJson = JSON.stringify({
    nombre: ctx.contactName,
    prestamoActivo: ctx.clientContext ?? null,
    solicitudLead: ctx.leadContext ?? null,
    cuentasPago: ctx.paymentAccounts,
    enlacePagar: `${ctx.appUrl}/pagar`,
    enlaceMiCuenta: `${ctx.appUrl}/cuenta`,
  });

  const historyText = ctx.history
    .slice(-10)
    .map((m) => `${m.direction === "in" ? "Cliente" : "Fintech"}: ${m.body}`)
    .join("\n");

  const res = await callAiJson<Omit<WhatsappSuggestion, "mode">>(
    [
      {
        text: `Eres Fintech, el asistente de atención por WhatsApp de Fintech (fintech de préstamos en Perú).
Responde con calidez, claridad y brevedad (máx 350 caracteres), en español de Perú, sin inventar montos ni fechas fuera del contexto.
Contexto del cliente/lead: ${contextJson}
Historial reciente:
${historyText}

Devuelve ÚNICAMENTE un JSON:
{
  "reply": string,
  "intent": "saldo" | "pagos" | "renovacion" | "estado_solicitud" | "reclamo" | "otro",
  "escalateToHuman": boolean
}
Reglas:
- Si el cliente pide hablar con un asesor, tiene un reclamo o pide un acuerdo especial por mora, pon "escalateToHuman": true.
- Si pregunta cómo pagar, incluye las cuentas disponibles y el enlace ${ctx.appUrl}/pagar para subir su voucher.
- Si pregunta por renovación, explica que puede renovar en ${ctx.appUrl}/cuenta pagando intereses + 10 % de capital o al cancelar el préstamo.`,
      },
    ],
    undefined,
    "whatsapp",
  );

  if (res?.data?.reply) {
    const ai = res.data;
    return {
      reply: ai.reply,
      intent: ai.intent || "otro",
      escalateToHuman: Boolean(ai.escalateToHuman),
      mode: res.provider,
    };
  }

  const t = lastInbound.toLowerCase();
  const firstName = ctx.contactName.split(" ")[0] || "hola";

  if (/asesor|humano|persona|reclamo|queja|problema|ayuda/.test(t)) {
    return {
      reply: `Hola ${firstName}, ya derivé tu consulta a un asesor de Fintech para atenderte personalmente en unos minutos.`,
      intent: "reclamo",
      escalateToHuman: true,
      mode: "local",
    };
  }

  if (/renovar|renovacion|renovación|otro prestamo|otro préstamo/.test(t)) {
    if (ctx.clientContext) {
      const msg =
        ctx.clientContext.renewalMissing > 0
          ? `Hola ${firstName}, para renovar tu préstamo ${ctx.clientContext.loanCode} te falta abonar S/ ${ctx.clientContext.renewalMissing.toFixed(2)} (intereses + 10 % de capital). Puedes gestionarlo en ${ctx.appUrl}/cuenta.`
          : `Hola ${firstName}, ya cumples los requisitos para renovar tu préstamo ${ctx.clientContext.loanCode}. Ingresa a ${ctx.appUrl}/cuenta para solicitarlo.`;
      return { reply: msg, intent: "renovacion", escalateToHuman: false, mode: "local" };
    }
  }

  if (/pagar|yape|plin|cuenta|voucher|constancia|deposito|depósito|transferencia/.test(t)) {
    const cuentas = [
      ctx.paymentAccounts.yape ? `Yape: ${ctx.paymentAccounts.yape}` : "",
      ctx.paymentAccounts.plin ? `Plin: ${ctx.paymentAccounts.plin}` : "",
      ctx.paymentAccounts.bank ? `Banco: ${ctx.paymentAccounts.bank}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
    return {
      reply: `Hola ${firstName}, puedes pagar por ${cuentas || "Yape, Plin o transferencia"} y subir tu voucher directamente en ${ctx.appUrl}/pagar para verificarlo.`,
      intent: "pagos",
      escalateToHuman: false,
      mode: "local",
    };
  }

  if (/saldo|cuanto debo|cuánto debo|cuota|vence|fecha|deuda|mora/.test(t) && ctx.clientContext) {
    const c = ctx.clientContext;
    return {
      reply: `Hola ${firstName}, tu préstamo ${c.loanCode} tiene un saldo pendiente de S/ ${c.balance.toFixed(2)}${c.nextDueDate ? ` (próxima cuota S/ ${c.nextDueAmount.toFixed(2)} el ${c.nextDueDate})` : ""}. Reporta tu pago en ${ctx.appUrl}/pagar.`,
      intent: "saldo",
      escalateToHuman: false,
      mode: "local",
    };
  }

  if (ctx.leadContext && /solicitud|aprob|estado|evalua/.test(t)) {
    return {
      reply: `Hola ${firstName}, tu solicitud ${ctx.leadContext.code} por S/ ${ctx.leadContext.amount.toFixed(2)} se encuentra en etapa "${ctx.leadContext.stage}". Puedes revisar avances en ${ctx.appUrl}/cuenta.`,
      intent: "estado_solicitud",
      escalateToHuman: false,
      mode: "local",
    };
  }

  return {
    reply: `Hola ${firstName}, gracias por escribir a Fintech. ¿En qué podemos ayudarte hoy? Puedes consultar tu préstamo en ${ctx.appUrl}/cuenta o reportar un pago en ${ctx.appUrl}/pagar.`,
    intent: "otro",
    escalateToHuman: false,
    mode: "local",
  };
}

export type LeadAiBrief = {
  summary: string;
  recommendation: "aprobar" | "revisar" | "rechazar";
  suggestedLimit: number;
  nextAction: string;
  mode: string;
};

export async function analyzeLeadWithAi(input: {
  fullName: string;
  amount: number;
  installments: number;
  monthlyIncome: number | null;
  employment: string | null;
  score: number;
  phoneVerified: boolean;
  ocrMatch: boolean | null;
  stage: string;
  activities: string[];
}): Promise<LeadAiBrief> {
  const res = await callAiJson<Omit<LeadAiBrief, "mode">>(
    [
      {
        text: `Eres analista de riesgo crediticio (ARM) de Fintech en Perú (montos S/ 100 a S/ 1,000, primer préstamo máx S/ 400).
Evalúa este lead: ${JSON.stringify(input)}.
Devuelve ÚNICAMENTE un JSON:
{
  "summary": string,
  "recommendation": "aprobar" | "revisar" | "rechazar",
  "suggestedLimit": number,
  "nextAction": string
}
Reglas:
- "summary": máximo 220 caracteres, claro y directo.
- "suggestedLimit": múltiplo de 50 entre 100 y 1000.
- "nextAction": acción concreta para el asesor (máx 120 caracteres).`,
      },
    ],
    undefined,
    "leads",
  );

  if (res?.data?.summary) {
    const ai = res.data;
    return {
      summary: ai.summary,
      recommendation: ai.recommendation ?? "revisar",
      suggestedLimit: Math.max(100, Math.min(1000, Math.round((Number(ai.suggestedLimit) || 400) / 50) * 50)),
      nextAction: ai.nextAction || "Validar datos y contactar por WhatsApp.",
      mode: res.provider,
    };
  }

  const ratio = input.monthlyIncome && input.monthlyIncome > 0 ? input.amount / input.monthlyIncome : 1;
  const recommendation: LeadAiBrief["recommendation"] =
    input.score >= 70 && input.phoneVerified && input.ocrMatch !== false
      ? "aprobar"
      : input.score < 45 || input.ocrMatch === false
        ? "rechazar"
        : "revisar";

  const rawLimit =
    recommendation === "aprobar"
      ? Math.min(1000, Math.max(100, Math.round((input.amount * 0.9) / 50) * 50))
      : recommendation === "revisar"
        ? 400
        : 100;

  return {
    summary: `Score ${input.score}/100, solicita S/ ${input.amount} (${input.installments} cuotas). ${
      input.monthlyIncome ? `Carga sobre ingreso: ${(ratio * 100).toFixed(0)} %.` : "Sin ingreso declarado."
    } ${input.phoneVerified ? "Celular verificado." : "Celular sin verificar."}`,
    recommendation,
    suggestedLimit: Math.max(100, Math.min(1000, rawLimit)),
    nextAction:
      recommendation === "aprobar"
        ? "Aprobar solicitud y coordinar desembolso por WhatsApp."
        : recommendation === "revisar"
          ? "Confirmar ingresos y validar DNI con Visión IA antes de aprobar."
          : "Rechazar o solicitar sustento adicional de ingresos.",
    mode: "local",
  };
}

export type ClientAiBrief = {
  summary: string;
  riskAssessment: "bajo" | "medio" | "alto";
  suggestedLimit: number;
  nextAction: string;
  mode: string;
};

export async function analyzeClientWithAi(input: {
  fullName: string;
  creditLimit: number;
  riskLevel: string;
  totalLoans: number;
  paidLoans: number;
  activeBalance: number;
  maxDaysPastDue: number;
  punctualityPct: number;
  renewalMissing: number | null;
  recentNotes: string[];
}): Promise<ClientAiBrief> {
  const res = await callAiJson<Omit<ClientAiBrief, "mode">>(
    [
      {
        text: `Eres gestor de riesgo y cobranzas (ARM/CRM) de Fintech en Perú (montos S/ 100 a S/ 1,000).
Evalúa este cliente: ${JSON.stringify(input)}.
Devuelve ÚNICAMENTE un JSON:
{
  "summary": string,
  "riskAssessment": "bajo" | "medio" | "alto",
  "suggestedLimit": number,
  "nextAction": string
}
Reglas:
- "summary": máximo 220 caracteres.
- "suggestedLimit": múltiplo de 50 entre 100 y 1000.
- "nextAction": mejor acción comercial o de cobranza (ej. ofrecer renovación o gestión de mora).`,
      },
    ],
    undefined,
    "clients",
  );

  if (res?.data?.summary) {
    const ai = res.data;
    return {
      summary: ai.summary,
      riskAssessment: ai.riskAssessment ?? "medio",
      suggestedLimit: Math.max(100, Math.min(1000, Math.round((Number(ai.suggestedLimit) || 400) / 50) * 50)),
      nextAction: ai.nextAction || "Hacer seguimiento por WhatsApp.",
      mode: res.provider,
    };
  }

  const riskAssessment: ClientAiBrief["riskAssessment"] =
    input.maxDaysPastDue > 8 ? "alto" : input.punctualityPct >= 85 && input.maxDaysPastDue === 0 ? "bajo" : "medio";

  const suggestedLimit =
    riskAssessment === "bajo" ? Math.min(1000, Math.max(400, input.creditLimit + 200)) : riskAssessment === "medio" ? 400 : 100;

  let nextAction = "Mantener seguimiento preventivo antes del próximo vencimiento.";
  if (input.maxDaysPastDue > 0) {
    nextAction = `Priorizar cobro por WhatsApp/llamada (${input.maxDaysPastDue} días de atraso).`;
  } else if (input.renewalMissing !== null && input.renewalMissing <= 0) {
    nextAction = "Cliente habilitado para renovar: enviar oferta por WhatsApp.";
  } else if (input.activeBalance === 0 && input.paidLoans > 0) {
    nextAction = "Cliente sin deuda activa y con historial pagado: ofrecer renovación inmediata.";
  }

  return {
    summary: `${input.totalLoans} préstamo(s) (${input.paidLoans} pagado(s)), puntualidad ${input.punctualityPct} %. Saldo actual: S/ ${input.activeBalance.toFixed(2)}.`,
    riskAssessment,
    suggestedLimit: Math.max(100, Math.min(1000, Math.round(suggestedLimit / 50) * 50)),
    nextAction,
    mode: "local",
  };
}
