import { EMPLOYMENT, FREQUENCIES, PURPOSES } from "./constants";
import { normalizeWahaPhone } from "./waha";

export type LoanConfirmMessageInput = {
  code: string;
  fullName: string;
  dni: string;
  phone: string;
  email?: string | null;
  amount: number;
  frequency?: string | null;
  installments?: number;
  purpose?: string | null;
  monthlyIncome?: number | null;
  employment?: string | null;
  address?: string | null;
  addressReference?: string | null;
  district?: string | null;
  disbursementBank?: string | null;
  referenceContact?: string | null;
  isRenewal?: boolean;
  isExtension?: boolean;
};

/** Resuelve el número de WhatsApp del negocio usando todos los respaldos configurados. */
export function resolveBusinessWhatsappPhone(
  settings: Record<string, string>,
  wahaAdminNotifyPhone?: string | null,
): string {
  const candidates = [
    wahaAdminNotifyPhone,
    settings.waha_admin_notify_phone,
    settings.company_phone,
    settings.waha_connected_phone,
    settings.payment_yape,
    settings.payment_plin,
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const norm = normalizeWahaPhone(raw);
    if (norm.length >= 9 && norm.length <= 15) return norm;
  }
  return "";
}

/** Construye el mensaje completo que el cliente envía por WhatsApp al confirmar su solicitud (abre ventana de conversación). */
export function buildClientLoanConfirmMessage(input: LoanConfirmMessageInput): string {
  const freqLabel = input.frequency
    ? (FREQUENCIES[input.frequency]?.label ?? input.frequency)
    : input.installments && input.installments > 1
      ? `${input.installments} cuotas`
      : "Un solo pago";

  const header = input.isExtension
    ? `Hola Fintech, confirmo mi solicitud de extensión de préstamo (${input.code}):`
    : input.isRenewal
      ? `Hola Fintech, confirmo mi solicitud de renovación de préstamo (${input.code}):`
      : `Hola Fintech, confirmo mi solicitud de préstamo (${input.code}):`;

  const lines = [
    header,
    `• Titular: ${input.fullName}`,
    `• DNI: ${input.dni}`,
    `• Celular: ${input.phone}`,
    ...(input.email ? [`• Correo: ${input.email}`] : []),
    `• Monto solicitado: S/ ${input.amount.toFixed(2)}`,
    `• Plazo / modalidad: ${freqLabel}`,
    ...(input.purpose ? [`• Propósito: ${PURPOSES[input.purpose] ?? input.purpose}`] : []),
    ...(input.employment ? [`• Ocupación: ${EMPLOYMENT[input.employment] ?? input.employment}`] : []),
    ...(input.monthlyIncome ? [`• Ingreso mensual: S/ ${input.monthlyIncome.toFixed(2)}`] : []),
    ...(input.address ? [`• Domicilio: ${input.address}`] : []),
    ...(input.addressReference ? [`• Referencia ubicación: ${input.addressReference}`] : []),
    ...(input.district ? [`• Distrito: ${input.district}`] : []),
    ...(input.disbursementBank ? [`• Banco desembolso: ${input.disbursementBank}`] : []),
    ...(input.referenceContact ? [`• Referencia personal: ${input.referenceContact}`] : []),
    "",
    "Quedo atento(a) a la evaluación por este chat.",
  ];

  return lines.join("\n");
}

/** Construye el enlace `https://wa.me/...` prellenado para abrir la ventana de conversación con el equipo. */
export function buildWhatsappConfirmUrl(companyPhone: string | null | undefined, message: string): string | null {
  const clean = companyPhone ? normalizeWahaPhone(companyPhone) : "";
  if (!clean || clean.length < 9) return null;
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}
