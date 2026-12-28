import { db } from "./db";

export interface InternalRiskSummary {
  hasRisk: boolean;
  highestSeverity: "observado" | "alto" | "bloqueado" | null;
  alerts: {
    id: string;
    dni: string;
    phone: string | null;
    fullName: string;
    severity: string;
    reason: string;
    notes: string | null;
    createdAt: string;
    reportedByName: string | null;
  }[];
  rejectedLeads: {
    id: string;
    code: string;
    lostReason: string | null;
    updatedAt: string;
  }[];
  delinquentLoans: {
    id: string;
    code: string;
    status: string;
    principal: number;
  }[];
}

const SEVERITY_RANK: Record<string, number> = {
  observado: 1,
  alto: 2,
  bloqueado: 3,
};

export async function checkInternalRisk(
  dni: string,
  phone?: string | null,
): Promise<InternalRiskSummary> {
  const cleanDni = dni.trim();
  const cleanPhone = phone?.trim() || null;

  const [alerts, rejectedLeads, delinquentLoans] = await Promise.all([
    db.riskAlert.findMany({
      where: {
        active: true,
        OR: [
          { dni: cleanDni },
          ...(cleanPhone ? [{ phone: cleanPhone }] : []),
        ],
      },
      include: {
        reportedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.lead.findMany({
      where: {
        dni: cleanDni,
        stage: "rechazado",
      },
      select: { id: true, code: true, lostReason: true, updatedAt: true },
      orderBy: { updatedAt: "desc" },
      take: 5,
    }),
    db.loan.findMany({
      where: {
        client: { dni: cleanDni },
        status: { in: ["en_mora", "castigado"] },
      },
      select: { id: true, code: true, status: true, principal: true },
    }),
  ]);

  let highestSeverity: "observado" | "alto" | "bloqueado" | null = null;
  for (const a of alerts) {
    if (
      !highestSeverity ||
      (SEVERITY_RANK[a.severity] ?? 0) > (SEVERITY_RANK[highestSeverity] ?? 0)
    ) {
      highestSeverity = a.severity as "observado" | "alto" | "bloqueado";
    }
  }
  if (!highestSeverity && delinquentLoans.length > 0) {
    highestSeverity = delinquentLoans.some((l) => l.status === "castigado") ? "bloqueado" : "alto";
  }
  if (!highestSeverity && rejectedLeads.length > 0) {
    highestSeverity = "observado";
  }

  return {
    hasRisk: alerts.length > 0 || rejectedLeads.length > 0 || delinquentLoans.length > 0,
    highestSeverity,
    alerts: alerts.map((a) => ({
      id: a.id,
      dni: a.dni,
      phone: a.phone,
      fullName: a.fullName,
      severity: a.severity,
      reason: a.reason,
      notes: a.notes,
      createdAt: a.createdAt.toISOString(),
      reportedByName: a.reportedBy?.name ?? null,
    })),
    rejectedLeads: rejectedLeads.map((l) => ({
      id: l.id,
      code: l.code,
      lostReason: l.lostReason,
      updatedAt: l.updatedAt.toISOString(),
    })),
    delinquentLoans,
  };
}

export async function recordAutoRiskAlert(input: {
  dni: string;
  phone?: string | null;
  fullName: string;
  severity: "observado" | "alto" | "bloqueado";
  reason: string;
  notes?: string | null;
  reportedById?: string | null;
}) {
  const existing = await db.riskAlert.findFirst({
    where: {
      dni: input.dni.trim(),
      reason: input.reason,
      active: true,
    },
  });
  if (existing) return existing;

  return db.riskAlert.create({
    data: {
      dni: input.dni.trim(),
      phone: input.phone?.trim() || null,
      fullName: input.fullName.trim(),
      severity: input.severity,
      reason: input.reason.trim(),
      notes: input.notes?.trim() || null,
      reportedById: input.reportedById ?? null,
      active: true,
    },
  });
}
