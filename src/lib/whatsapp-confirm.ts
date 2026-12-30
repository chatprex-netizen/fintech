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
  district?: string | null;
  disbursementBank?: string | null;
  isRenewal?: boolean;
};

/** Construye el mensaje completo que el cliente envía por WhatsApp al confirmar su solicitud (abre ventana de conversación). */
export function buildClientLoanConfirmMessage(input: LoanConfirmMessageInput): string {
  const freqLabel = input.frequency
    ? (FREQUENCIES[input.frequency]?.label ?? input.frequency)
    : input.installments && input.installments > 1
      ? `${input.installments} cuotas`
      : "Un solo pago";

  const lines = [
    input.isRenewal
      ? `Hola Fintech, confirmo mi solicitud de renovación de préstamo (${input.code}):`
      : `Hola Fintech, confirmo mi solicitud de préstamo (${input.code}):`,
    `• Titular: ${input.fullName}`,
    `• DNI: ${input.dni}`,
    `• Celular: ${input.phone}`,
    ...(input.email ? [`• Correo: ${input.email}`] : []),
    `• Monto solicitado: S/ ${input.amount.toFixed(2)}`,
    `• Plazo / modalidad: ${freqLabel}`,
    ...(input.purpose ? [`• Propósito: ${PURPOSES[input.purpose] ?? input.purpose}`] : []),
    ...(input.employment ? [`• Ocupación: ${EMPLOYMENT[input.employment] ?? input.employment}`] : []),
    ...(input.monthlyIncome ? [`• Ingreso mensual: S/ ${input.monthlyIncome.toFixed(2)}`] : []),
    ...(input.district ? [`• Distrito: ${input.district}`] : []),
    ...(input.disbursementBank ? [`• Banco desembolso: ${input.disbursementBank}`] : []),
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
