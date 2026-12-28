import { renderFintechEmailHtml, sendEmail } from "./mailer";
import { sendText } from "./messaging";
import { date, money } from "./format";

function getAppUrl() {
  return (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Envía notificación prioritariamente por correo electrónico y adicionalmente por WhatsApp.
 */
async function sendDualNotification(params: {
  email?: string | null;
  phone?: string | null;
  subject: string;
  html: string;
  emailText: string;
  whatsappText: string;
  leadId?: string;
  clientId?: string;
}) {
  const tasks: Promise<unknown>[] = [];

  if (params.email?.trim()) {
    tasks.push(
      sendEmail({
        to: params.email.trim(),
        subject: params.subject,
        html: params.html,
        text: params.emailText,
      }),
    );
  }

  if (params.phone?.trim()) {
    tasks.push(
      sendText(params.phone.trim(), params.whatsappText, {
        leadId: params.leadId,
        clientId: params.clientId,
      }),
    );
  }

  await Promise.allSettled(tasks);
}

/** Confirmación de registro / activación de acceso: correo con enlace de verificación + aviso por WhatsApp. */
export async function notifyRegistrationConfirm(input: {
  firstName: string;
  email: string;
  phone: string;
  verifyToken: string;
  leadId?: string;
  clientId?: string;
  loanCodeOrLeadCode?: string;
}) {
  const appUrl = getAppUrl();
  const confirmUrl = `${appUrl}/cuenta/confirmar?token=${encodeURIComponent(input.verifyToken)}`;

  await sendDualNotification({
    email: input.email,
    phone: input.phone,
    leadId: input.leadId,
    clientId: input.clientId,
    subject: "Confirma tu correo para ingresar a Fintech",
    html: renderFintechEmailHtml({
      title: "¡Bienvenido a Fintech! Confirma tu correo",
      greeting: `¡Hola, ${input.firstName}!`,
      bodyLines: [
        "Recibimos tu registro en Fintech. Por seguridad y para habilitar el ingreso a tu cuenta, confirma tu correo electrónico haciendo clic en el botón:",
      ],
      highlightBox: input.loanCodeOrLeadCode
        ? [{ label: "Solicitud", value: input.loanCodeOrLeadCode }]
        : undefined,
      ctaLabel: "Confirmar mi correo y activar acceso",
      ctaUrl: confirmUrl,
      footerNote: "Este enlace expira en 24 horas. Si no solicitaste este registro, puedes ignorar este mensaje.",
    }),
    emailText: `Hola ${input.firstName}, confirma tu correo en Fintech para habilitar tu acceso: ${confirmUrl}`,
    whatsappText: `¡Hola ${input.firstName}! Soy Fintech. Recibimos tu registro${input.loanCodeOrLeadCode ? ` (${input.loanCodeOrLeadCode})` : ""}. Te enviamos un correo a ${input.email} con el enlace para confirmar tu cuenta y habilitar tu ingreso en ${appUrl}/cuenta.`,
  });
}

/** Confirmación de solicitud de crédito recibida (correo prioritario + WhatsApp). */
export async function notifyLeadReceived(input: {
  firstName: string;
  email?: string | null;
  phone: string;
  leadCode: string;
  amount: number;
  leadId: string;
}) {
  const appUrl = getAppUrl();
  await sendDualNotification({
    email: input.email,
    phone: input.phone,
    leadId: input.leadId,
    subject: `Fintech · Solicitud ${input.leadCode} recibida`,
    html: renderFintechEmailHtml({
      title: "¡Recibimos tu solicitud de crédito!",
      greeting: `¡Hola, ${input.firstName}!`,
      bodyLines: [
        "¡Vamos paso a paso! Tu solicitud ya está en evaluación con nuestro equipo.",
        "Te avisaremos por este correo y por WhatsApp apenas tengamos una respuesta.",
      ],
      highlightBox: [
        { label: "Código de solicitud", value: input.leadCode },
        { label: "Monto solicitado", value: money(input.amount) },
      ],
      ctaLabel: "Ver estado en Mi cuenta",
      ctaUrl: `${appUrl}/cuenta`,
    }),
    emailText: `Hola ${input.firstName}, recibimos tu solicitud ${input.leadCode} por ${money(input.amount)}. Revisa el estado en ${appUrl}/cuenta.`,
    whatsappText: `¡Hola ${input.firstName}! Recibimos tu solicitud ${input.leadCode} por ${money(input.amount)}. Te confirmamos los detalles en tu correo ${input.email || ""} y te avisaremos por aquí apenas esté evaluada.`,
  });
}

/** Notificación de aprobación de solicitud / línea de crédito. */
export async function notifyCreditApproved(input: {
  firstName: string;
  email?: string | null;
  phone: string;
  amount: number;
  leadId?: string;
  clientId?: string;
}) {
  const appUrl = getAppUrl();
  await sendDualNotification({
    email: input.email,
    phone: input.phone,
    leadId: input.leadId,
    clientId: input.clientId,
    subject: "¡Buenas noticias! Tu préstamo Fintech fue aprobado",
    html: renderFintechEmailHtml({
      title: "¡Tu préstamo fue aprobado!",
      greeting: `¡Felicidades, ${input.firstName}!`,
      bodyLines: [
        "¡Buenas noticias! Tu solicitud fue aprobada y estamos preparando el desembolso hacia tu cuenta registrada.",
      ],
      highlightBox: [{ label: "Monto aprobado", value: money(input.amount) }],
      ctaLabel: "Ingresar a Mi cuenta",
      ctaUrl: `${appUrl}/cuenta`,
    }),
    emailText: `¡Buenas noticias ${input.firstName}! Tu préstamo Fintech por ${money(input.amount)} fue aprobado. Ingresa a ${appUrl}/cuenta.`,
    whatsappText: `¡Buenas noticias, ${input.firstName}! Tu préstamo Fintech por ${money(input.amount)} fue aprobado. También te enviamos la confirmación a tu correo ${input.email || ""}.`,
  });
}

/** Notificación de desembolso realizado. */
export async function notifyLoanDisbursed(input: {
  firstName: string;
  email?: string | null;
  phone: string;
  loanCode: string;
  principal: number;
  dueDate: Date;
  bank: string;
  reference: string;
  clientId: string;
}) {
  const appUrl = getAppUrl();
  const dueStr = date(input.dueDate);
  await sendDualNotification({
    email: input.email,
    phone: input.phone,
    clientId: input.clientId,
    subject: `¡Listo! Desembolsamos tu préstamo ${input.loanCode}`,
    html: renderFintechEmailHtml({
      title: "¡Listo! Tu dinero está en camino",
      greeting: `¡Hola, ${input.firstName}!`,
      bodyLines: [
        "Realizamos el desembolso de tu préstamo Fintech. Recuerda pagar a tiempo para desbloquear montos mayores en tu próximo nivel.",
      ],
      highlightBox: [
        { label: "Préstamo", value: input.loanCode },
        { label: "Monto desembolsado", value: money(input.principal) },
        { label: "Banco / Billetera", value: input.bank },
        { label: "N.º operación", value: input.reference },
        { label: "Vencimiento", value: dueStr },
      ],
      ctaLabel: "Ver mi cronograma",
      ctaUrl: `${appUrl}/cuenta`,
    }),
    emailText: `Hola ${input.firstName}, desembolsamos tu préstamo ${input.loanCode} por ${money(input.principal)} (${input.bank}, op. ${input.reference}). Vence el ${dueStr}.`,
    whatsappText: `¡Listo, ${input.firstName}! Desembolsamos tu préstamo ${input.loanCode} por ${money(input.principal)} (${input.bank} · op. ${input.reference}). Vence el ${dueStr}. Enviamos la constancia a tu correo ${input.email || ""}.`,
  });
}

/** Notificación de pago verificado o cancelación. */
export async function notifyPaymentConfirmed(input: {
  firstName: string;
  email?: string | null;
  phone: string;
  loanCode: string;
  amount: number;
  remainingBalance: number;
  clientId: string;
}) {
  const appUrl = getAppUrl();
  const paidOff = input.remainingBalance <= 0.01;
  await sendDualNotification({
    email: input.email,
    phone: input.phone,
    clientId: input.clientId,
    subject: paidOff
      ? `¡Excelente! Préstamo ${input.loanCode} cancelado`
      : `Fintech · Pago confirmado en ${input.loanCode}`,
    html: renderFintechEmailHtml({
      title: paidOff ? "¡Excelente! Cumpliste al 100 %" : "Pago verificado correctamente",
      greeting: `¡Gracias, ${input.firstName}!`,
      bodyLines: [
        paidOff
          ? "¡Excelente! Cumpliste y cancelaste tu préstamo por completo. Sigues construyendo tu historial en Fintech."
          : "Registramos y verificamos tu pago en nuestro sistema.",
      ],
      highlightBox: [
        { label: "Préstamo", value: input.loanCode },
        { label: "Monto abonado", value: money(input.amount) },
        { label: "Saldo pendiente", value: money(Math.max(0, input.remainingBalance)) },
      ],
      ctaLabel: "Ver mi historial en Fintech",
      ctaUrl: `${appUrl}/cuenta`,
    }),
    emailText: `Gracias ${input.firstName}, confirmamos tu pago de ${money(input.amount)} en ${input.loanCode}. Saldo pendiente: ${money(Math.max(0, input.remainingBalance))}.`,
    whatsappText: `¡Excelente, ${input.firstName}! Confirmamos tu pago de ${money(input.amount)} en el préstamo ${input.loanCode}. Saldo pendiente: ${money(Math.max(0, input.remainingBalance))}. Constancia enviada a tu correo.`,
  });
}
