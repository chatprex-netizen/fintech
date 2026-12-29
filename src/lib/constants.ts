// Valores de dominio centralizados. Las etiquetas están en minúsculas/oración
// para respetar el estilo visual (sin mayúsculas sostenidas).

export const ROLES = {
  admin: "Administrador",
  supervisor: "Supervisor",
  analista: "Analista",
  cobranza: "Cobranzas",
  caja: "Caja",
  asesor: "Asesor comercial",
} as const;
export type Role = keyof typeof ROLES;

export const ASSIGNABLE_ROLES = ["admin", "supervisor", "analista", "cobranza", "caja", "asesor"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export const LEAD_STAGES = [
  { id: "nuevo", label: "Nuevo", tone: "neutral" },
  { id: "contactado", label: "Contactado", tone: "info" },
  { id: "evaluacion", label: "En evaluación", tone: "warning" },
  { id: "aprobado", label: "Aprobado", tone: "success" },
  { id: "rechazado", label: "Rechazado", tone: "danger" },
  { id: "convertido", label: "Convertido", tone: "accent" },
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number]["id"];

export const LEAD_SOURCES: Record<string, string> = {
  portal: "Portal web",
  whatsapp: "WhatsApp",
  referido: "Referido",
  manual: "Registro manual",
  facebook: "Facebook Ads",
};

export const EMPLOYMENT: Record<string, string> = {
  dependiente: "Dependiente",
  independiente: "Independiente",
  negocio_propio: "Negocio propio",
  otro: "Otro",
};

export const PURPOSES: Record<string, string> = {
  negocio: "Capital de trabajo",
  salud: "Salud",
  educacion: "Educación",
  hogar: "Mejoras del hogar",
  deudas: "Consolidar deudas",
  otro: "Otro",
};

export const LOAN_STATUS: Record<string, { label: string; tone: Tone }> = {
  pendiente: { label: "Por desembolsar", tone: "neutral" },
  vigente: { label: "Vigente", tone: "info" },
  en_mora: { label: "En mora", tone: "danger" },
  pagado: { label: "Pagado", tone: "success" },
  castigado: { label: "Castigado", tone: "danger" },
  anulado: { label: "Anulado", tone: "neutral" },
};

export const INSTALLMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  pendiente: { label: "Pendiente", tone: "neutral" },
  parcial: { label: "Parcial", tone: "warning" },
  pagada: { label: "Pagada", tone: "success" },
  vencida: { label: "Vencida", tone: "danger" },
};

export const FREQUENCIES: Record<string, { label: string; days: number; periodsPerMonth: number; single?: boolean }> = {
  unico_semanal: { label: "Un pago · 7 días", days: 7, periodsPerMonth: 30 / 7, single: true },
  unico_quincenal: { label: "Un pago · 15 días", days: 15, periodsPerMonth: 2, single: true },
  unico_mensual: { label: "Un pago · 30 días", days: 30, periodsPerMonth: 1, single: true },
  unico: { label: "Un solo pago", days: 30, periodsPerMonth: 1, single: true },
  semanal: { label: "Semanal", days: 7, periodsPerMonth: 30 / 7 },
  quincenal: { label: "Quincenal", days: 15, periodsPerMonth: 2 },
  mensual: { label: "Mensual", days: 30, periodsPerMonth: 1 },
};

export const PAYMENT_METHODS: Record<string, string> = {
  yape: "Yape",
  plin: "Plin",
  transferencia: "Transferencia bancaria",
  ligo: "Ligo",
  pagoefectivo: "PagoEfectivo",
  deposito: "Depósito en agente / ventanilla",
  efectivo: "Efectivo",
};

export const PAYMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  pendiente_verificacion: { label: "Por verificar", tone: "warning" },
  verificado: { label: "Verificado", tone: "success" },
  rechazado: { label: "Rechazado", tone: "danger" },
};

export const DISBURSEMENT_BANKS = [
  "BCP",
  "Interbank",
  "BBVA",
  "Scotiabank",
  "Banco de la Nación",
  "Yape",
  "Plin",
  "Ligo",
  "PagoEfectivo",
  "Otro",
] as const;

export const EXPENSE_CATEGORIES: Record<string, string> = {
  planilla: "Planilla y honorarios",
  marketing: "Marketing y pauta",
  tecnologia: "Tecnología y WhatsApp API",
  alquiler: "Alquiler y oficina",
  servicios: "Servicios básicos",
  comisiones_banco: "Comisiones bancarias",
  impuestos: "Impuestos y tasas",
  otros: "Otros gastos",
};

export const TREASURY_CATEGORIES: Record<string, string> = {
  desembolso: "Desembolso de préstamo",
  pago_cuota: "Cobro de cuota / préstamo",
  gasto_operativo: "Gasto operativo",
  aporte_capital: "Aporte de capital",
  retiro_capital: "Retiro de capital",
  ajuste: "Ajuste de tesorería",
};

export const COLLECTION_ACTION_TYPES: Record<string, string> = {
  llamada: "Llamada",
  whatsapp: "WhatsApp",
  visita: "Visita",
  email: "Correo",
  nota: "Nota",
};

export const COLLECTION_RESULTS: Record<string, string> = {
  contactado: "Contactado",
  no_contesta: "No contesta",
  promesa: "Promesa de pago",
  rechaza: "Se niega a pagar",
  numero_errado: "Número errado",
  pagado: "Pagó",
};

// Tramos de mora (días de atraso)
export const DELINQUENCY_BUCKETS = [
  { id: "al_dia", label: "Al día", min: -Infinity, max: 0 },
  { id: "1_8", label: "1 a 8 días", min: 1, max: 8 },
  { id: "9_30", label: "9 a 30 días", min: 9, max: 30 },
  { id: "31_60", label: "31 a 60 días", min: 31, max: 60 },
  { id: "61_90", label: "61 a 90 días", min: 61, max: 90 },
  { id: "90_mas", label: "Más de 90 días", min: 91, max: Infinity },
] as const;

export const AUTOMATION_TRIGGERS: Record<string, { label: string; description: string; needsDays?: boolean; needsStage?: boolean; needsKeywords?: boolean }> = {
  lead_creado: { label: "Nuevo lead", description: "Cuando se registra una solicitud en el portal" },
  lead_etapa: { label: "Cambio de etapa", description: "Cuando un lead pasa a una etapa específica", needsStage: true },
  prestamo_desembolsado: { label: "Préstamo desembolsado", description: "Cuando se desembolsa un crédito" },
  cuota_por_vencer: { label: "Cuota por vencer", description: "N días antes del vencimiento de una cuota", needsDays: true },
  cuota_vencida: { label: "Cuota vencida", description: "N días después del vencimiento sin pago", needsDays: true },
  promesa_por_vencer: { label: "Promesa de pago hoy", description: "Recordatorio N días antes (0 = mismo día) de una promesa pendiente", needsDays: true },
  promesa_incumplida: { label: "Promesa incumplida", description: "Seguimiento cuando una promesa vence sin pago registrado", needsDays: true },
  pago_recibido: { label: "Pago recibido", description: "Cuando se registra un pago" },
  mensaje_entrante: { label: "Mensaje entrante", description: "Respuesta automática por palabras clave", needsKeywords: true },
};

export const MESSAGE_STATUS: Record<string, string> = {
  en_cola: "En cola",
  enviado: "Enviado",
  entregado: "Entregado",
  leido: "Leído",
  fallido: "Fallido",
  recibido: "Recibido",
};

export type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "accent";

export const TERMS_VERSION = "2026-12";

export const LEAD_REJECTION_REASONS = [
  "Malas referencias crediticias",
  "Sobreendeudado / alta carga financiera",
  "Domicilio incorrecto o no verificable",
  "Sin ingresos fijos o insuficientes",
  "Documentación / DNI inconsistente",
  "No contesta / ilocalizable",
  "Otro motivo",
] as const;

export const LEAD_APPROVAL_NOTES = [
  "Aprobado conforme — listo para desembolso",
  "Aprobado con verificación de domicilio pendiente",
  "Aprobado con límite ajustado",
  "Cliente recurrente con buen historial",
  "Otro comentario",
] as const;

export const RISK_SEVERITIES: Record<string, { label: string; tone: Tone }> = {
  observado: { label: "Observado", tone: "warning" },
  alto: { label: "Riesgo alto", tone: "danger" },
  bloqueado: { label: "Bloqueado", tone: "danger" },
};

export function stageLabel(id: string) {
  return LEAD_STAGES.find((s) => s.id === id)?.label ?? id;
}
export function stageTone(id: string): Tone {
  return (LEAD_STAGES.find((s) => s.id === id)?.tone as Tone) ?? "neutral";
}
