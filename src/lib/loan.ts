import { FREQUENCIES } from "./constants";
import { addDays, daysBetween, startOfDay } from "./format";

export type ScheduleRow = {
  number: number;
  dueDate: Date;
  principal: number;
  interest: number;
  extra: number; // gastos administrativos + IGV prorrateado
  amount: number;
  balance: number;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Parámetros comerciales por defecto (sobrescribibles desde Configuración). */
export const LENDING_DEFAULTS = {
  minAmount: 100,
  maxAmount: 1000,
  newClientMaxAmount: 400,
  minInstallments: 3,
  maxInstallments: 6,
  monthlyRate: 0.12, // 12 % mensual fijo por defecto en cuotas semanales/quincenales (10 % - 15 %)
  minFixedMonthlyRate: 0.10,
  maxFixedMonthlyRate: 0.15,
  singleRates: {
    unico_semanal: 0.10,
    unico_quincenal: 0.12,
    unico_mensual: 0.15,
    unico: 0.15,
  } as Record<string, number>,
  monthlyFrenchTea: 1.20, // 120 % TEA en modalidad mensual (método francés)
  monthlyFrenchTem: Math.pow(1 + 1.20, 1 / 12) - 1, // ≈ 6.7892 % TEM
  adminFee: 20, // S/ 20.00 gastos administrativos fijos
  igvRate: 0.18, // 18 % IGV sobre interés + gastos administrativos
  lateFeeDaily: 0.001, // 0.1 % diario sobre cuota vencida
};

/** Escala progresiva de monto máximo según historial de préstamos pagados puntualmente. */
export const CLIENT_AMOUNT_TIERS = [
  { level: 1, label: "Cliente nuevo (1er préstamo)", minPaidLoans: 0, maxAmount: 400 },
  { level: 2, label: "2do préstamo", minPaidLoans: 1, maxAmount: 600 },
  { level: 3, label: "3er préstamo", minPaidLoans: 2, maxAmount: 800 },
  { level: 4, label: "4to+ préstamo (clientes puntuales)", minPaidLoans: 3, maxAmount: 1000 },
] as const;

export function maxAmountForPaidLoans(paidLoansCount: number, customCreditLimit?: number | null): number {
  const tier =
    paidLoansCount >= 3
      ? 1000
      : paidLoansCount === 2
        ? 800
        : paidLoansCount === 1
          ? 600
          : 400;
  if (customCreditLimit && customCreditLimit > tier) {
    return customCreditLimit;
  }
  return tier;
}

/**
 * Cuenta únicamente los préstamos pagados con puntualidad real (sin cuotas pagadas con más de `maxAllowedLateDays` días de atraso).
 * Evita que clientes con mora grave escalen automáticamente de S/ 400 → S/ 600 → S/ 800 → S/ 1,000.
 */
export function eligiblePaidLoansForScaling(
  loans: {
    status: string;
    schedule: { dueDate: Date | string; paidAt?: Date | string | null }[];
  }[],
  maxAllowedLateDays = 5,
): number {
  let punctualCount = 0;
  for (const loan of loans) {
    if (loan.status !== "pagado") continue;
    let hadSevereDelay = false;
    for (const inst of loan.schedule) {
      if (!inst.paidAt) continue;
      const lateDays = daysBetween(startOfDay(new Date(inst.dueDate)), startOfDay(new Date(inst.paidAt)));
      if (lateDays > maxAllowedLateDays) {
        hadSevereDelay = true;
        break;
      }
    }
    if (!hadSevereDelay) punctualCount += 1;
  }
  return punctualCount;
}

/** Tasa de interés escalonada (10 % mínimo a 20 % máximo: a menor monto y mayor plazo, mayor tasa). */
export const RATE_TIERS = [
  { min: 100, max: 300, r7: 0.16, r15: 0.18, r30: 0.20, monthlyRate: 0.20, label: "S/ 100 – S/ 300" },
  { min: 301, max: 500, r7: 0.14, r15: 0.16, r30: 0.18, monthlyRate: 0.18, label: "S/ 350 – S/ 500" },
  { min: 501, max: 750, r7: 0.12, r15: 0.14, r30: 0.16, monthlyRate: 0.16, label: "S/ 550 – S/ 750" },
  { min: 751, max: 1000, r7: 0.10, r15: 0.12, r30: 0.14, monthlyRate: 0.14, label: "S/ 800 – S/ 1,000" },
] as const;

export function tieredMonthlyRate(amount: number, frequency = "unico_mensual"): number {
  const tier =
    amount <= 300
      ? RATE_TIERS[0]
      : amount <= 500
        ? RATE_TIERS[1]
        : amount <= 750
          ? RATE_TIERS[2]
          : RATE_TIERS[3];
  if (frequency === "unico_semanal") return tier.r7;
  if (frequency === "unico_quincenal") return tier.r15;
  return tier.r30;
}

export function isSinglePayment(frequency: string) {
  return Boolean(FREQUENCIES[frequency]?.single || frequency.startsWith("unico"));
}

/** Devuelve la tasa que corresponde según modalidad y monto (si se pasa customRate, se respeta tal cual). */
export function effectiveMonthlyRate(frequency: string, customRate?: number, amount?: number) {
  if (customRate !== undefined && Number.isFinite(customRate)) {
    return Math.max(0, customRate);
  }
  if (isSinglePayment(frequency)) {
    if (amount !== undefined) {
      return tieredMonthlyRate(amount, frequency);
    }
    return LENDING_DEFAULTS.singleRates[frequency] ?? 0.20;
  }
  if (frequency === "mensual") {
    return LENDING_DEFAULTS.monthlyFrenchTem;
  }
  return LENDING_DEFAULTS.monthlyRate;
}

/** Convierte una TEM (tasa efectiva mensual) a la tasa efectiva del periodo. */
export function periodRate(monthlyRate: number, frequency: string) {
  const f = FREQUENCIES[frequency] ?? FREQUENCIES.mensual;
  return Math.pow(1 + monthlyRate, 1 / f.periodsPerMonth) - 1;
}

/** TEA a partir de TEM */
export function annualRate(monthlyRate: number) {
  return Math.pow(1 + monthlyRate, 12) - 1;
}

/** Cuota fija (sistema francés). */
export function fixedPayment(principal: number, rate: number, n: number) {
  if (rate === 0) return principal / n;
  return (principal * rate) / (1 - Math.pow(1 + rate, -n));
}

/**
 * Cronograma de pagos:
 * - Un solo pago al vencimiento: semanal (7d, 10 %), quincenal (15d, 12 %), mensual (30d, 15 %).
 * - Cuotas semanales / quincenales: interés fijo mensual (10 % - 15 %).
 * - Cuotas mensuales: método francés con 120 % TEA (TEM ≈ 6.79 %).
 * - Incluye gastos administrativos fijos (S/ 10.00) + IGV (18 % sobre interés + gastos admin).
 */
export function buildSchedule(params: {
  principal: number;
  monthlyRate: number;
  installments: number;
  frequency: string;
  fee?: number;
  igvRate?: number;
  startDate: Date;
}): ScheduleRow[] {
  const { principal, monthlyRate, frequency, startDate } = params;
  const single = isSinglePayment(frequency);
  const installments = single ? 1 : Math.max(1, params.installments);
  const f = FREQUENCIES[frequency] ?? FREQUENCIES.mensual;
  const adminFee = params.fee ?? LENDING_DEFAULTS.adminFee;
  const igvRate = params.igvRate ?? LENDING_DEFAULTS.igvRate;

  const baseRows: { number: number; dueDate: Date; principal: number; interest: number; balance: number }[] = [];

  if (single) {
    const rate = effectiveMonthlyRate(frequency, monthlyRate, principal);
    const interest = round2(principal * rate);
    baseRows.push({
      number: 1,
      dueDate: addDays(startDate, f.days),
      principal: round2(principal),
      interest,
      balance: 0,
    });
  } else if (frequency === "mensual") {
    const r = periodRate(monthlyRate, "mensual");
    const pmt = round2(fixedPayment(principal, r, installments));
    let balance = principal;
    for (let i = 1; i <= installments; i++) {
      const interest = round2(balance * r);
      let capital = round2(pmt - interest);
      if (i === installments) capital = round2(balance);
      balance = round2(balance - capital);
      baseRows.push({
        number: i,
        dueDate: addMonths(startDate, i),
        principal: capital,
        interest,
        balance: Math.max(0, balance),
      });
    }
  } else {
    // Interés fijo mensual (10 % - 15 %) para semanal y quincenal en cuotas
    const months = (installments * f.days) / 30;
    const totalInterest = round2(principal * monthlyRate * months);
    const baseCap = round2(principal / installments);
    const baseInt = round2(totalInterest / installments);
    let remCap = principal;
    let remInt = totalInterest;
    let balance = principal;

    for (let i = 1; i <= installments; i++) {
      const capital = i === installments ? round2(remCap) : baseCap;
      const interest = i === installments ? round2(remInt) : baseInt;
      remCap = round2(remCap - capital);
      remInt = round2(remInt - interest);
      balance = round2(balance - capital);
      baseRows.push({
        number: i,
        dueDate: addDays(startDate, f.days * i),
        principal: capital,
        interest,
        balance: Math.max(0, balance),
      });
    }
  }

  const totalInterest = round2(baseRows.reduce((s, r) => s + r.interest, 0));
  const igv = round2((totalInterest + adminFee) * Math.max(0, igvRate));
  const totalExtras = round2(adminFee + igv);
  const baseExtra = round2(totalExtras / baseRows.length);
  let remExtra = totalExtras;

  return baseRows.map((r, idx) => {
    const extra = idx === baseRows.length - 1 ? round2(remExtra) : baseExtra;
    remExtra = round2(remExtra - extra);
    return {
      ...r,
      extra,
      amount: round2(r.principal + r.interest + extra),
    };
  });
}

function addMonths(d: Date, months: number) {
  const x = new Date(d);
  const day = x.getDate();
  x.setMonth(x.getMonth() + months);
  if (x.getDate() < day) x.setDate(0);
  return x;
}

/** Simulación rápida para el portal público y vistas previas. */
export function simulate(
  principal: number,
  installments: number,
  monthlyRate?: number,
  frequency = "mensual",
  adminFee = LENDING_DEFAULTS.adminFee,
  igvRate = LENDING_DEFAULTS.igvRate,
) {
  const single = isSinglePayment(frequency);
  const n = single ? 1 : Math.max(1, installments);
  const rate = effectiveMonthlyRate(frequency, monthlyRate, principal);
  const rows = buildSchedule({
    principal,
    monthlyRate: rate,
    installments: n,
    frequency,
    fee: adminFee,
    igvRate,
    startDate: new Date(),
  });
  const interest = round2(rows.reduce((s, r) => s + r.interest, 0));
  const igv = round2((interest + adminFee) * Math.max(0, igvRate));
  const total = round2(rows.reduce((s, r) => s + r.amount, 0));
  const payment = rows[0]?.amount ?? total;
  return {
    payment,
    total,
    interest,
    adminFee,
    igv,
    monthlyRate: rate,
    tea: annualRate(rate),
    method: frequency === "mensual" ? ("francés" as const) : ("fijo" as const),
    single,
  };
}

export type CommercialLimits = {
  minAmount: number;
  maxAmount: number;
  minInstallments: number;
  maxInstallments: number;
  monthlyRate: number;
  adminFee: number;
  igvRate: number;
};

/** Lee límites y parámetros comerciales desde settings (cuotas en créditos por cuotas entre 3 y 6). */
export function getCommercialLimits(settings?: Record<string, string>): CommercialLimits {
  const rawMinAmt = Number(settings?.min_amount);
  const rawMaxAmt = Number(settings?.max_amount);
  const minAmount = Number.isFinite(rawMinAmt) && rawMinAmt >= 50 ? rawMinAmt : LENDING_DEFAULTS.minAmount;
  const maxAmount = Number.isFinite(rawMaxAmt) && rawMaxAmt >= minAmount ? rawMaxAmt : LENDING_DEFAULTS.maxAmount;

  const rawMinInst = Number(settings?.min_installments);
  const rawMaxInst = Number(settings?.max_installments);
  const minInstallments = Number.isFinite(rawMinInst)
    ? Math.max(3, Math.min(6, Math.round(rawMinInst)))
    : LENDING_DEFAULTS.minInstallments;
  const maxInstallments = Number.isFinite(rawMaxInst)
    ? Math.max(minInstallments, Math.min(6, Math.round(rawMaxInst)))
    : LENDING_DEFAULTS.maxInstallments;

  const rawRate = Number(settings?.monthly_rate);
  const rawFee = Number(settings?.disbursement_fee);
  const rawIgv = Number(settings?.igv_rate);

  return {
    minAmount,
    maxAmount,
    minInstallments,
    maxInstallments,
    monthlyRate: Number.isFinite(rawRate) && rawRate >= 0 ? rawRate : LENDING_DEFAULTS.monthlyRate,
    adminFee: Number.isFinite(rawFee) && rawFee >= 0 ? rawFee : LENDING_DEFAULTS.adminFee,
    igvRate: Number.isFinite(rawIgv) && rawIgv >= 0 ? rawIgv : LENDING_DEFAULTS.igvRate,
  };
}

export type SettlementInstallmentInput = {
  id: string;
  number: number;
  dueDate: Date | string;
  principal: number;
  interest: number;
  amount: number;
  lateFee: number;
  paidAmount: number;
  status: string;
};

export type LoanSettlement = {
  settlementDate: string;
  pendingPrincipal: number;
  overdueInterest: number;
  accruedCurrentInterest: number;
  compensatoryInterest: number;
  waivedInterest: number;
  lateFee: number;
  lateDays: number;
  pendingExtras: number;
  partialPaid: number;
  totalSettlement: number;
  scheduledOutstanding: number;
  interestSavings: number;
  currentPeriodDays: number;
  currentElapsedDays: number;
  overdueInstallmentsCount: number;
  unpaidInstallmentsCount: number;
};

/**
 * Calcula la liquidación total anticipada (cancelación) al día `settlementDate`
 * para préstamos en cuotas:
 * - 100 % del capital pendiente de cuotas impagas.
 * - 100 % del interés compensatorio de cuotas vencidas a la fecha de cancelación.
 * - Interés compensatorio prorrateado por días transcurridos de la cuota del periodo vigente.
 * - Condonación del interés compensatorio de cuotas futuras.
 * - Interés moratorio (0.1 % diario) sobre cuotas vencidas hasta la fecha de cancelación.
 * - Gastos administrativos e IGV proporcional al interés efectivamente devengado.
 */
export function calculateLoanSettlement(
  loan: {
    startDate: Date | string;
    disbursedAt: Date | string | null;
    igvRate: number;
    schedule: SettlementInstallmentInput[];
  },
  settlementDateInput: Date | string = new Date(),
): LoanSettlement {
  const settleDay = startOfDay(typeof settlementDateInput === "string" ? new Date(settlementDateInput) : settlementDateInput);
  const sorted = [...loan.schedule].sort((a, b) => a.number - b.number);
  const originDate = startOfDay(
    new Date(loan.disbursedAt ?? loan.startDate),
  );

  let pendingPrincipal = 0;
  let overdueInterest = 0;
  let accruedCurrentInterest = 0;
  let waivedInterest = 0;
  let lateFee = 0;
  let maxLateDays = 0;
  let pendingExtras = 0;
  let partialPaid = 0;
  let scheduledOutstanding = 0;
  let currentPeriodDays = 0;
  let currentElapsedDays = 0;
  let overdueInstallmentsCount = 0;
  let unpaidInstallmentsCount = 0;
  let currentPeriodFound = false;

  for (let idx = 0; idx < sorted.length; idx++) {
    const inst = sorted[idx]!;
    if (inst.status === "pagada") continue;

    unpaidInstallmentsCount++;
    const due = startOfDay(new Date(inst.dueDate));
    const prevDue = idx > 0 ? startOfDay(new Date(sorted[idx - 1]!.dueDate)) : originDate;

    const lateDays = Math.max(0, daysBetween(due, settleDay));
    const instLateFee = lateDays > 0 ? round2(inst.amount * LENDING_DEFAULTS.lateFeeDaily * lateDays) : 0;

    pendingPrincipal = round2(pendingPrincipal + inst.principal);
    partialPaid = round2(partialPaid + inst.paidAmount);
    scheduledOutstanding = round2(scheduledOutstanding + Math.max(0, inst.amount + instLateFee - inst.paidAmount));

    const instExtraTotal = round2(Math.max(0, inst.amount - inst.principal - inst.interest));
    const igvOnFullInterest = round2(inst.interest * Math.max(0, loan.igvRate));
    const nonInterestExtra = round2(Math.max(0, instExtraTotal - igvOnFullInterest));

    if (lateDays > 0) {
      // Cuota vencida a la fecha de cancelación: 100 % interés compensatorio + mora acumulada
      overdueInstallmentsCount++;
      overdueInterest = round2(overdueInterest + inst.interest);
      lateFee = round2(lateFee + instLateFee);
      maxLateDays = Math.max(maxLateDays, lateDays);
      pendingExtras = round2(pendingExtras + instExtraTotal);
    } else if (!currentPeriodFound) {
      // Cuota del periodo en curso: prorrateo de interés compensatorio por días transcurridos
      currentPeriodFound = true;
      currentPeriodDays = Math.max(1, daysBetween(prevDue, due));
      currentElapsedDays = Math.max(0, Math.min(currentPeriodDays, daysBetween(prevDue, settleDay)));
      const accrued = round2(inst.interest * (currentElapsedDays / currentPeriodDays));
      const waived = round2(Math.max(0, inst.interest - accrued));
      accruedCurrentInterest = round2(accruedCurrentInterest + accrued);
      waivedInterest = round2(waivedInterest + waived);
      const igvOnAccrued = round2(accrued * Math.max(0, loan.igvRate));
      pendingExtras = round2(pendingExtras + nonInterestExtra + igvOnAccrued);
    } else {
      // Cuota futura: se condona el interés compensatorio y su IGV asociado
      waivedInterest = round2(waivedInterest + inst.interest);
      pendingExtras = round2(pendingExtras + nonInterestExtra);
    }
  }

  const compensatoryInterest = round2(overdueInterest + accruedCurrentInterest);
  const grossSettlement = round2(pendingPrincipal + compensatoryInterest + lateFee + pendingExtras);
  const totalSettlement = round2(Math.max(0, grossSettlement - partialPaid));
  const interestSavings = round2(Math.max(0, scheduledOutstanding - totalSettlement));

  return {
    settlementDate: settleDay.toISOString(),
    pendingPrincipal,
    overdueInterest,
    accruedCurrentInterest,
    compensatoryInterest,
    waivedInterest,
    lateFee,
    lateDays: maxLateDays,
    pendingExtras,
    partialPaid,
    totalSettlement,
    scheduledOutstanding,
    interestSavings,
    currentPeriodDays,
    currentElapsedDays,
    overdueInstallmentsCount,
    unpaidInstallmentsCount,
  };
}
