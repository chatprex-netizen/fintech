/**
 * Motor antifraude para préstamos online (Perú):
 * 1. Cruce automático contra Central de Riesgos Interna (`RiskAlert`).
 * 2. Detección de duplicidad cruzada (mismo celular, correo o cuenta bancaria/Yape en distintos DNIs).
 * 3. Bloqueo de vouchers/referencias duplicadas (Yape, Plin, BCP, Interbank, BBVA).
 */
import { db } from "./db";
import { normalizeWahaPhone } from "./waha";

export type RiskCheckResult = {
  blocked: boolean;
  highestSeverity: "bloqueado" | "alto" | "observado" | null;
  scorePenalty: number;
  alerts: { id: string; severity: string; reason: string; dni: string }[];
};

/** Consulta alertas activas en Central de Riesgos Interna por DNI o celular. */
export async function checkInternalRiskBureau(dni: string, phone?: string | null): Promise<RiskCheckResult> {
  const cleanDni = dni.replace(/\D/g, "");
  const cleanPhone = phone ? normalizeWahaPhone(phone) : "";
  const phoneVariants = cleanPhone
    ? [cleanPhone, cleanPhone.startsWith("51") ? cleanPhone.slice(2) : `51${cleanPhone}`]
    : [];

  const alerts = await db.riskAlert.findMany({
    where: {
      active: true,
      OR: [
        ...(cleanDni ? [{ dni: cleanDni }] : []),
        ...(phoneVariants.length ? [{ phone: { in: phoneVariants } }] : []),
      ],
    },
    select: { id: true, severity: true, reason: true, dni: true },
  });

  if (alerts.length === 0) {
    return { blocked: false, highestSeverity: null, scorePenalty: 0, alerts: [] };
  }

  const hasBlocked = alerts.some((a) => a.severity === "bloqueado");
  const hasHigh = alerts.some((a) => a.severity === "alto");
  const highestSeverity = hasBlocked ? "bloqueado" : hasHigh ? "alto" : "observado";
  const scorePenalty = hasBlocked ? 100 : hasHigh ? 25 : 12;

  return {
    blocked: hasBlocked,
    highestSeverity,
    scorePenalty,
    alerts,
  };
}

export type CrossIdentityResult = {
  flags: string[];
  scorePenalty: number;
  hardBlockReason: string | null;
};

/** Detecta si otro DNI distinto ya registró el mismo celular, correo o cuenta de desembolso. */
export async function detectCrossIdentityDuplicates(input: {
  dni: string;
  phone?: string | null;
  email?: string | null;
  disbursementAccount?: string | null;
}): Promise<CrossIdentityResult> {
  const cleanDni = input.dni.replace(/\D/g, "");
  const cleanPhone = input.phone ? normalizeWahaPhone(input.phone) : "";
  const phoneVariants = cleanPhone
    ? [cleanPhone, cleanPhone.startsWith("51") ? cleanPhone.slice(2) : `51${cleanPhone}`]
    : [];
  const cleanEmail = input.email?.trim().toLowerCase() || "";
  const cleanAccount = input.disbursementAccount?.replace(/[\s-]/g, "").trim() || "";

  const flags: string[] = [];
  let scorePenalty = 0;
  let hardBlockReason: string | null = null;

  if (phoneVariants.length > 0) {
    const otherClientByPhone = await db.client.findFirst({
      where: { phone: { in: phoneVariants }, dni: { not: cleanDni } },
      select: { code: true, dni: true, status: true },
    });
    if (otherClientByPhone) {
      flags.push(`Celular ya registrado en otro cliente (${otherClientByPhone.code}, DNI ${otherClientByPhone.dni})`);
      scorePenalty += 20;
      if (otherClientByPhone.status === "bloqueado") {
        hardBlockReason = "Este número de celular está asociado a una cuenta bloqueada por seguridad.";
      }
    }
  }

  if (cleanAccount && cleanAccount.length >= 6) {
    const otherClientByAcc = await db.client.findFirst({
      where: { disbursementAccount: { contains: cleanAccount }, dni: { not: cleanDni } },
      select: { code: true, dni: true },
    });
    if (otherClientByAcc) {
      flags.push(
        `Cuenta bancaria/billetera de desembolso coincide con otro cliente (${otherClientByAcc.code}, DNI ${otherClientByAcc.dni})`,
      );
      scorePenalty += 25;
    }
  }

  if (cleanEmail) {
    const otherClientByEmail = await db.client.findFirst({
      where: { email: cleanEmail, dni: { not: cleanDni } },
      select: { code: true, dni: true },
    });
    if (otherClientByEmail) {
      flags.push(`Correo ya asociado a otro cliente (${otherClientByEmail.code})`);
      scorePenalty += 10;
    }
  }

  return { flags, scorePenalty, hardBlockReason };
}

/** Normaliza un N.º de operación bancario o Yape/Plin para detección de duplicados. */
export function normalizePaymentReference(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/** Verifica que el N.º de operación no haya sido usado previamente en otro pago activo/verificado. */
export async function checkDuplicatePaymentReference(
  reference: string | null | undefined,
  amount?: number,
): Promise<{ duplicate: boolean; existingLoanCode?: string; existingPaymentId?: string }> {
  const norm = normalizePaymentReference(reference);
  if (norm.length < 4) return { duplicate: false };

  // Buscar referencias coincidentes en los últimos 90 días (verificadas o pendientes)
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const candidates = await db.payment.findMany({
    where: {
      status: { in: ["verificado", "pendiente_verificacion"] },
      reference: { not: null },
      createdAt: { gte: ninetyDaysAgo },
    },
    select: {
      id: true,
      reference: true,
      amount: true,
      loan: { select: { code: true } },
    },
    take: 500,
  });

  const match = candidates.find((p) => {
    const pNorm = normalizePaymentReference(p.reference);
    if (!pNorm || pNorm !== norm) return false;
    if (amount !== undefined && Math.abs(p.amount - amount) > 0.5) return false;
    return true;
  });

  if (match) {
    return {
      duplicate: true,
      existingLoanCode: match.loan.code,
      existingPaymentId: match.id,
    };
  }
  return { duplicate: false };
}
