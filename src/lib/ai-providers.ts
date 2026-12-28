export type AiProviderId =
  | "gemini"
  | "openai"
  | "groq"
  | "grok"
  | "deepseek"
  | "kimi"
  | "custom";

export type AiAgentId = "whatsapp" | "leads" | "clients" | "vision";

export type AiProviderMeta = {
  id: AiProviderId;
  label: string;
  description: string;
  envVar: string;
  defaultModel: string;
  suggestedModels: string[];
  supportsVision: boolean;
  defaultBaseUrl: string;
};

export const AI_PROVIDERS: Record<AiProviderId, AiProviderMeta> = {
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    description: "Multimodal rápido (texto y visión para DNI, selfies y vouchers).",
    envVar: "GEMINI_API_KEY",
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
    supportsVision: true,
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    description: "Modelos GPT-4o / GPT-4.1 con soporte de texto, JSON y visión.",
    envVar: "OPENAI_API_KEY",
    defaultModel: "gpt-4o-mini",
    suggestedModels: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1", "o4-mini"],
    supportsVision: true,
    defaultBaseUrl: "https://api.openai.com/v1",
  },
  groq: {
    id: "groq",
    label: "Groq",
    description: "Inferencia ultrarrápida para Llama, Qwen y modelos Llama 4 Vision.",
    envVar: "GROQ_API_KEY",
    defaultModel: "llama-3.3-70b-versatile",
    suggestedModels: [
      "llama-3.3-70b-versatile",
      "meta-llama/llama-4-scout-17b-16e-instruct",
      "deepseek-r1-distill-llama-70b",
      "qwen-qwq-32b",
    ],
    supportsVision: true,
    defaultBaseUrl: "https://api.groq.com/openai/v1",
  },
  grok: {
    id: "grok",
    label: "xAI Grok",
    description: "Modelos Grok de xAI compatibles con texto y visión.",
    envVar: "XAI_API_KEY",
    defaultModel: "grok-3-mini",
    suggestedModels: ["grok-3-mini", "grok-3", "grok-2-vision-1212"],
    supportsVision: true,
    defaultBaseUrl: "https://api.x.ai/v1",
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    description: "Modelos DeepSeek Chat y Reasoner de alto rendimiento en análisis.",
    envVar: "DEEPSEEK_API_KEY",
    defaultModel: "deepseek-chat",
    suggestedModels: ["deepseek-chat", "deepseek-reasoner"],
    supportsVision: false,
    defaultBaseUrl: "https://api.deepseek.com/v1",
  },
  kimi: {
    id: "kimi",
    label: "Kimi (Moonshot AI)",
    description: "Modelos Kimi K2 / Moonshot de largo contexto para evaluación y chat.",
    envVar: "KIMI_API_KEY",
    defaultModel: "kimi-k2-0711-preview",
    suggestedModels: ["kimi-k2-0711-preview", "moonshot-v1-8k", "moonshot-v1-32k"],
    supportsVision: false,
    defaultBaseUrl: "https://api.moonshot.ai/v1",
  },
  custom: {
    id: "custom",
    label: "Personalizado (OpenAI-compatible)",
    description: "OpenRouter, Together, Ollama, vLLM o cualquier endpoint /chat/completions.",
    envVar: "AI_CUSTOM_API_KEY",
    defaultModel: "gpt-4o-mini",
    suggestedModels: [],
    supportsVision: true,
    defaultBaseUrl: "",
  },
};

export const AI_PROVIDER_LIST: AiProviderMeta[] = [
  AI_PROVIDERS.gemini,
  AI_PROVIDERS.openai,
  AI_PROVIDERS.groq,
  AI_PROVIDERS.grok,
  AI_PROVIDERS.deepseek,
  AI_PROVIDERS.kimi,
  AI_PROVIDERS.custom,
];

export type AiAgentMeta = {
  id: AiAgentId;
  label: string;
  description: string;
  requiresVision?: boolean;
};

export const AI_AGENTS: AiAgentMeta[] = [
  {
    id: "whatsapp",
    label: "Agente WhatsApp",
    description: "Copiloto de respuestas sugeridas y bot automático en conversaciones.",
  },
  {
    id: "leads",
    label: "Agente de Riesgo (Leads)",
    description: "Evaluación crediticia, límite sugerido y siguiente acción en solicitudes.",
  },
  {
    id: "clients",
    label: "Agente de Cobranza y Cartera",
    description: "Resumen de riesgo, renovación y estrategia de cobro en clientes.",
  },
  {
    id: "vision",
    label: "Agente de Visión KYC y Vouchers",
    description: "Lectura de vouchers, validación de DNI y verificación de selfie.",
    requiresVision: true,
  },
];

export function isAiProviderId(value: string | undefined | null): value is AiProviderId {
  return Boolean(value && value in AI_PROVIDERS);
}
