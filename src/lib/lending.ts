/**
 * Servicio de créditos: creación, desembolso, pagos y actualización de mora.
 * Toda la lógica que modifica préstamos debe pasar por aquí.
 */
import { db } from "./db";
import { buildSchedule, calculateLoanSettlement, isSinglePayment, LENDING_DEFAULTS } from "./loan";
import { daysBetween, startOfDay } from "./format";
import { logActivity, nextCode, getSetting } from "./records";
import { fireAutomation } from "./automations";
import { sendText } from "./messaging";
import { recordTreasuryMove } from "./erp";
import { checkInternalRisk } from "./risk";

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function createLoan(input: {
  clientId: string;
  principal: number;
  monthlyRate: number;
  installments: number;
  frequency: string;
  fee?: number;
  igvRate?: number;
  startDate?: Date;
  userId?: string;
  parentLoanId?: string;
  renewalNumber?: number;
}) {
  const startDate = input.startDate ?? new Date();

  // Regla de negocio: un cliente solo puede tener UN préstamo vigente/pendiente/en_mora a la vez
  // (las renovaciones/extensiones pasan parentLoanId porque reemplazan al préstamo padre).
  if (!input.parentLoanId) {
    const existingActive = await db.loan.findFirst({
      where: {
        clientId: input.clientId,
        status: { in: ["pendiente", "vigente", "en_mora"] },
      },
      select: { code: true, status: true },
    });
    if (existingActive) {
      throw new Error(
        `El cliente ya tiene un préstamo activo o pendiente (${existingActive.code}). Solo se permite un préstamo vigente a la vez.`,
      );
    }
  }
  let adminFee = input.fee;
  let igvRate = input.igvRate;

  if (adminFee === undefined || igvRate === undefined) {
    const [client, defaultFeeStr, defaultIgvStr] = await Promise.all([
      db.client.findUnique({
        where: { id: input.clientId },
        select: { chargeAdminFee: true, chargeIgv: true },
      }),
      getSetting("disbursement_fee", String(LENDING_DEFAULTS.adminFee)),
      getSetting("igv_rate", String(LENDING_DEFAULTS.igvRate)),
    ]);
    const defaultFee = Number.isFinite(Number(defaultFeeStr)) ? Number(defaultFeeStr) : LENDING_DEFAULTS.adminFee;
    const defaultIgv = Number.isFinite(Number(defaultIgvStr)) ? Number(defaultIgvStr) : LENDING_DEFAULTS.igvRate;
    if (adminFee === undefined) adminFee = client?.chargeAdminFee === false ? 0 : defaultFee;
    if (igvRate === undefined) igvRate = client?.chargeIgv === false ? 0 : defaultIgv;
  }

  const rows = buildSchedule({ ...input, fee: adminFee, igvRate, startDate });
  const totalAmount = round2(rows.reduce((s, r) => s + r.amount, 0));
  const code = await nextCode("loan");
  const client = await db.client.findUnique({
    where: { id: input.clientId },
    select: { dni: true, phone: true },
  });
  const risk = client ? await checkInternalRisk(client.dni, client.phone) : { hasRisk: false };

  const loan = await db.loan.create({
    data: {
      code,
      clientId: input.clientId,
      principal: input.principal,
      monthlyRate: input.monthlyRate,
      installments: rows.length,
      frequency: input.frequency,
      fee: adminFee,
      igvRate,
      totalAmount,
      startDate,
      status: "pendiente",
      requiresSupervisorApproval: risk.hasRisk,
      parentLoanId: input.parentLoanId ?? null,
      renewalNumber: input.renewalNumber ?? 0,
      schedule: {
        create: rows.map((r) => ({
          number: r.number,
          dueDate: r.dueDate,
          principal: r.principal,
          interest: r.interest,
          amount: r.amount,
        })),
      },
    },
  });
  await logActivity({
    type: "sistema",
    description: `Préstamo ${code} creado por S/ ${input.principal.toFixed(2)} en ${input.installments} cuotas`,
    clientId: input.clientId,
    userId: input.userId,
  });
  return loan;
}

export async function disburseLoan(
  loanId: string,
  userId?: string,
  details?: {
    method: string;
    bank: string;
    account: string;
    reference: string;
    note?: string;
  },
) {
  const existing = await db.loan.findUnique({
    where: { id: loanId },
    select: { requiresSupervisorApproval: true, supervisorApprovedAt: true },
  });
  if (existing?.requiresSupervisorApproval && !existing.supervisorApprovedAt) {
    throw new Error(
      "Este cliente presenta alerta en la Central de Riesgos Interna. Requiere autorización previa de un supervisor o administrador para desembolsar.",
    );
  }

  const loan = await db.$transaction(async (tx) => {
    const claimed = await tx.loan.updateMany({
      where: { id: loanId, status: "pendiente" },
      data: {
        status: "vigente",
        disbursedAt: new Date(),
        ...(details
          ? {
              disbursementMethod: details.method,
              disbursementBank: details.bank,
              disbursementAccount: details.account,
              disbursementReference: details.reference,
              disbursementNote: details.note || null,
            }
          : {}),
      },
    });
    if (claimed.count === 0) {
      throw new Error("Este préstamo ya fue desembolsado o no está pendiente");
    }
    return tx.loan.findUniqueOrThrow({ where: { id: loanId } });
  });
  const detailText = details
    ? ` vía ${details.bank} (${details.method}) · Cta/Cel ${details.account} · Op. ${details.reference}`
    : "";
  await logActivity({
    type: "sistema",
    description: `Préstamo ${loan.code} desembolsado${detailText}`,
    clientId: loan.clientId,
    userId,
  });
  await recordTreasuryMove({
    type: "egreso",
    category: "desembolso",
    amount: loan.principal,
    bankHint: details?.bank || details?.method,
    description: `Desembolso préstamo ${loan.code}${details?.bank ? ` (${details.bank})` : ""}`,
    reference: details?.reference,
    loanId: loan.id,
    userId,
  });
  await fireAutomation("prestamo_desembolsado", { loanId: loan.id });
  return loan;
}

async function applyPaymentToSchedule(
  tx: Parameters<Parameters<typeof db.$transaction>[0]>[0],
  loan: { id: string; schedule: { id: string; amount: number; lateFee: number; paidAmount: number }[] },
  amount: number,
  paidAt: Date,
) {
  let remaining = round2(amount);
  for (const inst of loan.schedule) {
    if (remaining <= 0) break;
    const owed = round2(inst.amount + inst.lateFee - inst.paidAmount);
    if (owed <= 0) continue;
    const applied = Math.min(owed, remaining);
    remaining = round2(remaining - applied);
    const newPaid = round2(inst.paidAmount + applied);
    const fullyPaid = newPaid >= round2(inst.amount + inst.lateFee) - 0.009;
    await tx.installment.update({
      where: { id: inst.id },
      data: {
        paidAmount: newPaid,
        status: fullyPaid ? "pagada" : "parcial",
        paidAt: fullyPaid ? paidAt : null,
      },
    });
  }
  await tx.collectionAction.updateMany({
    where: { loanId: loan.id, promiseStatus: "pendiente" },
    data: { promiseStatus: "cumplida" },
  });
}

/** Aplica un pago a las cuotas pendientes en orden (mora -> cuota más antigua). */
export async function registerPayment(input: {
  loanId: string;
  amount: number;
  method: string;
  bank?: string;
  reference?: string;
  note?: string;
  paidAt?: Date;
  userId?: string;
}) {
  const loan = await db.loan.findUniqueOrThrow({
    where: { id: input.loanId },
    include: { schedule: { orderBy: { number: "asc" } } },
  });
  const paidAt = input.paidAt ?? new Date();

  const payment = await db.$transaction(async (tx) => {
    await applyPaymentToSchedule(tx, loan, input.amount, paidAt);
    return tx.payment.create({
      data: {
        loanId: loan.id,
        amount: input.amount,
        method: input.method,
        bank: input.bank,
        reference: input.reference,
        note: input.note,
        status: "verificado",
        verifiedAt: paidAt,
        verifiedById: input.userId,
        paidAt,
        userId: input.userId,
      },
    });
  });

  await refreshLoanStatus(loan.id);
  await logActivity({
    type: "pago",
    description: `Pago de S/ ${input.amount.toFixed(2)} en ${loan.code}`,
    clientId: loan.clientId,
    userId: input.userId,
  });
  await recordTreasuryMove({
    type: "ingreso",
    category: "pago_cuota",
    amount: input.amount,
    bankHint: input.bank || input.method,
    description: `Cobro préstamo ${loan.code}`,
    reference: input.reference,
    loanId: loan.id,
    paymentId: payment.id,
    userId: input.userId,
    movedAt: paidAt,
  });
  await fireAutomation("pago_recibido", { loanId: loan.id, paymentId: payment.id });
  return payment;
}

/** Confirma y verifica un pago reportado desde el portal, aplicándolo a las cuotas. */
export async function verifyPendingPayment(paymentId: string, userId: string) {
  const payment = await db.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: {
      loan: {
        include: { schedule: { orderBy: { number: "asc" } } },
      },
    },
  });
  if (payment.status !== "pendiente_verificacion") {
    throw new Error("Este pago ya fue procesado");
  }

  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    const claimed = await tx.payment.updateMany({
      where: { id: payment.id, status: "pendiente_verificacion" },
      data: {
        status: "verificado",
        verifiedAt: now,
        verifiedById: userId,
      },
    });
    if (claimed.count === 0) {
      throw new Error("Este pago ya fue procesado");
    }
    await applyPaymentToSchedule(tx, payment.loan, payment.amount, payment.paidAt);
    return tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
  });

  await refreshLoanStatus(payment.loanId);
  await logActivity({
    type: "pago",
    description: `Pago verificado de S/ ${payment.amount.toFixed(2)} en ${payment.loan.code}${payment.reference ? ` · Op. ${payment.reference}` : ""}`,
    clientId: payment.loan.clientId,
    userId,
  });
  await recordTreasuryMove({
    type: "ingreso",
    category: "pago_cuota",
    amount: payment.amount,
    bankHint: payment.bank || payment.method,
    description: `Cobro verificado ${payment.loan.code}${payment.bank ? ` (${payment.bank})` : ""}`,
    reference: payment.reference,
    loanId: payment.loanId,
    paymentId: payment.id,
    userId,
    movedAt: payment.paidAt,
  });
  await fireAutomation("pago_recibido", { loanId: payment.loanId, paymentId: payment.id });
  return updated;
}

/** Rechaza un pago reportado desde el portal (no afecta cuotas) y notifica por WhatsApp. */
export async function rejectPendingPayment(paymentId: string, userId: string, reason: string) {
  const payment = await db.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: { loan: { include: { client: true } } },
  });
  if (payment.status !== "pendiente_verificacion") {
    throw new Error("Este pago ya fue procesado");
  }
  const updated = await db.payment.update({
    where: { id: payment.id },
    data: {
      status: "rechazado",
      verifiedAt: new Date(),
      verifiedById: userId,
      rejectionReason: reason,
    },
  });
  await logActivity({
    type: "pago",
    description: `Pago reportado en ${payment.loan.code} rechazado: ${reason}`,
    clientId: payment.loan.clientId,
    userId,
  });

  const appUrl = process.env.APP_URL || "http://localhost:3000";
  const client = payment.loan.client;
  await sendText(
    client.phone,
    `Hola ${client.firstName}, no pudimos validar tu voucher de S/ ${payment.amount.toFixed(2)} para el préstamo ${payment.loan.code}. Motivo: ${reason}. Por favor vuelve a subir tu constancia aquí: ${appUrl}/pagar?q=${payment.loan.code}`,
    {
      clientId: client.id,
      name: `${client.firstName} ${client.lastName}`,
      userId,
    },
  );

  return updated;
}

/** Recalcula estado de cuotas (vencida), mora y estado del préstamo. */
export async function refreshLoanStatus(loanId: string) {
  const loan = await db.loan.findUniqueOrThrow({ where: { id: loanId }, include: { schedule: true } });
  if (["pendiente", "anulado", "castigado"].includes(loan.status)) return loan;
  const today = startOfDay(new Date());
  let anyOverdue = false;
  let allPaid = true;
  for (const inst of loan.schedule) {
    if (inst.status === "pagada") continue;
    allPaid = false;
    const late = daysBetween(inst.dueDate, today);
    if (late > 0) {
      anyOverdue = true;
      const lateFee = round2(inst.amount * LENDING_DEFAULTS.lateFeeDaily * late);
      if (inst.status !== "vencida" && inst.status !== "parcial") {
        await db.installment.update({ where: { id: inst.id }, data: { status: "vencida", lateFee } });
      } else if (lateFee !== inst.lateFee) {
        await db.installment.update({ where: { id: inst.id }, data: { lateFee } });
      }
    }
  }
  const status = allPaid ? "pagado" : anyOverdue ? "en_mora" : "vigente";
  if (status !== loan.status) {
    return db.loan.update({
      where: { id: loan.id },
      data: { status, closedAt: status === "pagado" ? new Date() : null },
    });
  }
  return loan;
}

export async function refreshAllLoans() {
  const loans = await db.loan.findMany({ where: { status: { in: ["vigente", "en_mora"] } }, select: { id: true } });
  for (const l of loans) await refreshLoanStatus(l.id);
  return loans.length;
}

/** Días de atraso de un préstamo = días desde la cuota impaga más antigua. */
export function daysPastDue(schedule: { dueDate: Date; status: string }[]) {
  const today = new Date();
  const oldest = schedule
    .filter((i) => i.status !== "pagada")
    .sort((a, b) => +new Date(a.dueDate) - +new Date(b.dueDate))[0];
  if (!oldest) return 0;
  return Math.max(0, daysBetween(new Date(oldest.dueDate), today));
}

export function outstanding(schedule: { amount: number; lateFee: number; paidAmount: number }[]) {
  return round2(schedule.reduce((s, i) => s + Math.max(0, i.amount + i.lateFee - i.paidAmount), 0));
}

export function overdueAmount(schedule: { dueDate: Date; amount: number; lateFee: number; paidAmount: number; status: string }[]) {
  const today = startOfDay(new Date());
  return round2(
    schedule
      .filter((i) => i.status !== "pagada" && new Date(i.dueDate) < today)
      .reduce((s, i) => s + Math.max(0, i.amount + i.lateFee - i.paidAmount), 0),
  );
}

/**
 * Calcula los requisitos para renovar un préstamo:
 * - Si ya está pagado, puede renovar directamente.
 * - Si está vigente/en mora, debe haber cubierto 100 % de intereses/cargos/mora + 10 % del capital.
 */
export function renewalRequirements(loan: {
  principal: number;
  status: string;
  schedule: { principal: number; amount: number; lateFee: number; paidAmount: number }[];
}) {
  const totalCharges = round2(
    loan.schedule.reduce((s, i) => s + Math.max(0, i.amount - i.principal) + i.lateFee, 0),
  );
  const tenPercentCapital = round2(loan.principal * 0.10);
  const requiredAmount = round2(totalCharges + tenPercentCapital);
  const totalPaid = round2(loan.schedule.reduce((s, i) => s + i.paidAmount, 0));
  const missingForRenewal = loan.status === "pagado" ? 0 : Math.max(0, round2(requiredAmount - totalPaid));
  const missingForExtension = loan.status === "pagado" ? 0 : Math.max(0, round2(totalCharges - totalPaid));
  const remainingBalance = outstanding(loan.schedule);
  return {
    totalCharges,
    tenPercentCapital,
    requiredAmount,
    totalPaid,
    missingForRenewal,
    missingForExtension,
    remainingBalance,
    canRenewNow: loan.status === "pagado" || missingForRenewal <= 0.01,
    canExtendNow: loan.status !== "pagado" && missingForExtension <= 0.01,
  };
}

/**
 * Ejecuta la cancelación / liquidación total anticipada de un préstamo en cuotas
 * al día `settlementDate`, calculando intereses compensatorios devengados y moratorios.
 */
export async function settleLoan(input: {
  loanId: string;
  settlementDate?: Date;
  method: string;
  reference?: string;
  note?: string;
  userId?: string;
}) {
  const loan = await db.loan.findUniqueOrThrow({
    where: { id: input.loanId },
    include: { schedule: { orderBy: { number: "asc" } } },
  });

  if (!["vigente", "en_mora"].includes(loan.status)) {
    throw new Error("Solo se pueden cancelar préstamos vigentes o en mora");
  }
  if (isSinglePayment(loan.frequency) || loan.installments <= 1) {
    throw new Error("La liquidación total anticipada aplica únicamente a préstamos en cuotas");
  }

  const settlementDate = input.settlementDate ?? new Date();
  const settleDay = startOfDay(settlementDate);
  const settlement = calculateLoanSettlement(loan, settleDay);

  const defaultNote = `Liquidación total anticipada al ${settleDay.toLocaleDateString("es-PE")} (ahorro S/ ${settlement.interestSavings.toFixed(2)})`;
  const note = input.note ? `${input.note} · ${defaultNote}` : defaultNote;

  const payment = await db.$transaction(async (tx) => {
    const claimed = await tx.loan.updateMany({
      where: { id: loan.id, status: { in: ["vigente", "en_mora"] } },
      data: { status: "pagado", closedAt: settlementDate },
    });
    if (claimed.count === 0) {
      throw new Error("Este préstamo ya fue cancelado o no está vigente");
    }

    let remainingToAllocate = settlement.totalSettlement;
    const unpaid = loan.schedule.filter((i) => i.status !== "pagada");

    for (let idx = 0; idx < unpaid.length; idx++) {
      const inst = unpaid[idx]!;
      const lateDays = Math.max(0, daysBetween(startOfDay(inst.dueDate), settleDay));
      const instLateFee = lateDays > 0 ? round2(inst.amount * LENDING_DEFAULTS.lateFeeDaily * lateDays) : 0;

      // En la última cuota impaga cerramos el remanente para que la suma pagada coincida con la liquidación
      const isLast = idx === unpaid.length - 1;
      const maxForInst = round2(Math.max(0, inst.amount + instLateFee - inst.paidAmount));
      const applied = isLast ? round2(Math.max(0, remainingToAllocate)) : Math.min(maxForInst, remainingToAllocate);
      remainingToAllocate = round2(Math.max(0, remainingToAllocate - applied));

      await tx.installment.update({
        where: { id: inst.id },
        data: {
          lateFee: instLateFee,
          paidAmount: round2(inst.paidAmount + applied),
          status: "pagada",
          paidAt: settlementDate,
        },
      });
    }

    await tx.collectionAction.updateMany({
      where: { loanId: loan.id, promiseStatus: "pendiente" },
      data: { promiseStatus: "cumplida" },
    });

    return tx.payment.create({
      data: {
        loanId: loan.id,
        amount: settlement.totalSettlement,
        method: input.method,
        reference: input.reference,
        note,
        status: "verificado",
        verifiedAt: settlementDate,
        verifiedById: input.userId,
        paidAt: settlementDate,
        userId: input.userId,
      },
    });
  });

  await logActivity({
    type: "pago",
    description: `Cancelación total de ${loan.code} por S/ ${settlement.totalSettlement.toFixed(2)} (capital S/ ${settlement.pendingPrincipal.toFixed(2)}, int. comp. S/ ${settlement.compensatoryInterest.toFixed(2)}, mora S/ ${settlement.lateFee.toFixed(2)})`,
    clientId: loan.clientId,
    userId: input.userId,
  });

  if (settlement.totalSettlement > 0) {
    await recordTreasuryMove({
      type: "ingreso",
      category: "pago_cuota",
      amount: settlement.totalSettlement,
      bankHint: input.method,
      description: `Liquidación total préstamo ${loan.code}`,
      reference: input.reference,
      loanId: loan.id,
      paymentId: payment.id,
      userId: input.userId,
      movedAt: settlementDate,
    });
  }

  await fireAutomation("pago_recibido", { loanId: loan.id, paymentId: payment.id });
  return { payment, settlement };
}
