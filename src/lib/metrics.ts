import { db } from "./db";
import {
  COLLECTION_ACTION_TYPES,
  DELINQUENCY_BUCKETS,
  EXPENSE_CATEGORIES,
  FREQUENCIES,
  LEAD_SOURCES,
  LEAD_STAGES,
  PAYMENT_METHODS,
} from "./constants";
import { addDays, daysBetween, fullName, startOfDay } from "./format";
import { daysPastDue, outstanding, overdueAmount } from "./lending";
import { annualRate } from "./loan";

export type PeriodKey = "7d" | "30d" | "mes" | "trimestre" | "6m" | "anio" | "custom";

export type DateRange = {
  period: PeriodKey;
  from: Date;
  to: Date;
};

const MONTH_NAMES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  if (!y || !m) return key;
  return `${MONTH_NAMES[m - 1]} ${String(y).slice(2)}`;
}

export function resolveDateRange(period?: string, fromStr?: string, toStr?: string): DateRange {
  const now = new Date();
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);
  const todayStart = startOfDay(now);

  const p = (["7d", "30d", "mes", "trimestre", "6m", "anio", "custom"].includes(period ?? "")
    ? period
    : "30d") as PeriodKey;

  if (p === "custom" && fromStr && toStr) {
    const f = new Date(`${fromStr}T00:00:00`);
    const t = new Date(`${toStr}T23:59:59.999`);
    if (!Number.isNaN(f.getTime()) && !Number.isNaN(t.getTime()) && f <= t) {
      return { period: "custom", from: f, to: t };
    }
  }

  switch (p) {
    case "7d":
      return { period: "7d", from: addDays(todayStart, -6), to: todayEnd };
    case "mes":
      return { period: "mes", from: new Date(now.getFullYear(), now.getMonth(), 1), to: todayEnd };
    case "trimestre":
      return { period: "trimestre", from: addDays(todayStart, -89), to: todayEnd };
    case "6m":
      return { period: "6m", from: new Date(now.getFullYear(), now.getMonth() - 5, 1), to: todayEnd };
    case "anio":
      return { period: "anio", from: new Date(now.getFullYear(), 0, 1), to: todayEnd };
    case "30d":
    default:
      return { period: "30d", from: addDays(todayStart, -29), to: todayEnd };
  }
}

export function toIsoDateInput(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function inRange(d: Date | null | undefined, from: Date, to: Date) {
  if (!d) return false;
  const t = d.getTime();
  return t >= from.getTime() && t <= to.getTime();
}

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/** Calcula los indicadores completos del negocio para un rango de fechas. */
export async function getBusinessMetrics(range: DateRange) {
  const { from, to } = range;

  const [leads, loans, payments, actions, messages, users, automations, operatingExpenses] = await Promise.all([
    db.lead.findMany({
      select: {
        id: true,
        stage: true,
        source: true,
        ownerId: true,
        clientId: true,
        createdAt: true,
      },
    }),
    db.loan.findMany({
      where: { status: { not: "anulado" } },
      include: {
        schedule: {
          orderBy: { number: "asc" },
          select: {
            id: true,
            number: true,
            dueDate: true,
            principal: true,
            interest: true,
            amount: true,
            lateFee: true,
            paidAmount: true,
            status: true,
            paidAt: true,
          },
        },
        client: {
          select: {
            id: true,
            code: true,
            firstName: true,
            lastName: true,
            dni: true,
            ownerId: true,
          },
        },
      },
    }),
    db.payment.findMany({
      where: { status: "verificado" },
      select: {
        id: true,
        loanId: true,
        amount: true,
        method: true,
        paidAt: true,
        userId: true,
      },
    }),
    db.collectionAction.findMany({
      select: {
        id: true,
        loanId: true,
        type: true,
        result: true,
        promiseDate: true,
        promiseAmount: true,
        promiseStatus: true,
        userId: true,
        createdAt: true,
      },
    }),
    db.message.findMany({
      select: {
        id: true,
        conversationId: true,
        direction: true,
        status: true,
        automationId: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    db.user.findMany({
      select: { id: true, name: true, role: true, active: true, supervisorId: true },
    }),
    db.automation.findMany({
      select: { id: true, name: true, trigger: true },
    }),
    db.operatingExpense.findMany({
      select: { id: true, category: true, subtotal: true, igvAmount: true, amount: true, expenseDate: true },
    }),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const autoMap = new Map(automations.map((a) => [a.id, a]));

  // ---------------- 1. Comercial (Leads) ----------------
  const leadsInRange = leads.filter((l) => inRange(l.createdAt, from, to));
  const totalLeads = leadsInRange.length;
  const convertedLeads = leadsInRange.filter((l) => l.stage === "convertido" || l.clientId !== null).length;
  const leadConversionRate = totalLeads > 0 ? convertedLeads / totalLeads : 0;

  const funnel = LEAD_STAGES.map((st) => {
    const count = leadsInRange.filter((l) => l.stage === st.id).length;
    return {
      id: st.id,
      label: st.label,
      tone: st.tone,
      count,
      share: totalLeads > 0 ? count / totalLeads : 0,
    };
  });

  const sourceCounts = new Map<string, { count: number; converted: number }>();
  for (const l of leadsInRange) {
    const cur = sourceCounts.get(l.source) ?? { count: 0, converted: 0 };
    cur.count += 1;
    if (l.stage === "convertido" || l.clientId !== null) cur.converted += 1;
    sourceCounts.set(l.source, cur);
  }
  const leadsBySource = Array.from(sourceCounts.entries())
    .map(([source, v]) => ({
      source,
      label: LEAD_SOURCES[source] ?? source,
      count: v.count,
      converted: v.converted,
      rate: v.count > 0 ? v.converted / v.count : 0,
      share: totalLeads > 0 ? v.count / totalLeads : 0,
    }))
    .sort((a, b) => b.count - a.count);

  // Leads por día en el rango
  const dayMap = new Map<string, number>();
  const dayCount = Math.min(90, Math.max(1, daysBetween(from, to) + 1));
  if (dayCount <= 90) {
    for (let i = 0; i < dayCount; i++) {
      const d = addDays(startOfDay(from), i);
      dayMap.set(toIsoDateInput(d), 0);
    }
  }
  for (const l of leadsInRange) {
    const k = toIsoDateInput(l.createdAt);
    dayMap.set(k, (dayMap.get(k) ?? 0) + 1);
  }
  const leadsByDay = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([iso, count]) => {
      const [y, m, d] = iso.split("-").map(Number);
      return {
        date: iso,
        label: `${d} ${MONTH_NAMES[(m ?? 1) - 1]}`,
        count,
      };
    });

  // Productividad por asesor
  const advisorMap = new Map<string, { assigned: number; converted: number; disbursed: number }>();
  for (const u of users) {
    if (u.role === "asesor" || u.role === "admin") {
      advisorMap.set(u.id, { assigned: 0, converted: 0, disbursed: 0 });
    }
  }
  for (const l of leadsInRange) {
    if (!l.ownerId) continue;
    const cur = advisorMap.get(l.ownerId) ?? { assigned: 0, converted: 0, disbursed: 0 };
    cur.assigned += 1;
    if (l.stage === "convertido" || l.clientId !== null) cur.converted += 1;
    advisorMap.set(l.ownerId, cur);
  }
  for (const loan of loans) {
    const dDate = loan.disbursedAt ?? loan.startDate;
    if (loan.status === "pendiente" || !inRange(dDate, from, to)) continue;
    const ownerId = loan.client.ownerId;
    if (!ownerId) continue;
    const cur = advisorMap.get(ownerId) ?? { assigned: 0, converted: 0, disbursed: 0 };
    cur.disbursed = round2(cur.disbursed + loan.principal);
    advisorMap.set(ownerId, cur);
  }
  const advisorProductivity = Array.from(advisorMap.entries())
    .map(([userId, v]) => ({
      userId,
      name: userMap.get(userId)?.name ?? "Sin asignar",
      leadsAssigned: v.assigned,
      converted: v.converted,
      conversionRate: v.assigned > 0 ? v.converted / v.assigned : 0,
      disbursedAmount: v.disbursed,
    }))
    .filter((a) => a.leadsAssigned > 0 || a.disbursedAmount > 0)
    .sort((a, b) => b.converted - a.converted || b.leadsAssigned - a.leadsAssigned);

  // ---------------- 2. Cartera y colocaciones ----------------
  const disbursedLoans = loans.filter((l) => l.status !== "pendiente");
  const disbursedInRange = disbursedLoans.filter((l) => inRange(l.disbursedAt ?? l.startDate, from, to));

  const colocacionesAmount = round2(disbursedInRange.reduce((s, l) => s + l.principal, 0));
  const colocacionesCount = disbursedInRange.length;
  const avgTicket = colocacionesCount > 0 ? round2(colocacionesAmount / colocacionesCount) : 0;
  const avgTerm =
    colocacionesCount > 0
      ? round2(disbursedInRange.reduce((s, l) => s + l.installments, 0) / colocacionesCount)
      : 0;

  // Colocaciones por mes (dentro del rango)
  const colocByMonthMap = new Map<string, { amount: number; count: number }>();
  for (const l of disbursedInRange) {
    const mk = monthKey(l.disbursedAt ?? l.startDate);
    const cur = colocByMonthMap.get(mk) ?? { amount: 0, count: 0 };
    cur.amount = round2(cur.amount + l.principal);
    cur.count += 1;
    colocByMonthMap.set(mk, cur);
  }
  const placementsByMonth = Array.from(colocByMonthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      label: monthLabel(month),
      amount: v.amount,
      count: v.count,
    }));

  // Cartera activa (vigente + en_mora)
  const activeLoans = loans.filter((l) => l.status === "vigente" || l.status === "en_mora");
  let principalOutstanding = 0; // saldo de capital pendiente (cartera vigente)
  let totalOutstanding = 0; // saldo total pendiente (capital + interés + mora)
  let overdueBalance = 0; // saldo vencido (cuotas vencidas)
  let par30Amount = 0;
  let par30Count = 0;

  const bucketAgg = DELINQUENCY_BUCKETS.map((b) => ({
    id: b.id,
    label: b.label,
    loansCount: 0,
    balance: 0,
    share: 0,
  }));

  for (const loan of activeLoans) {
    const loanOut = outstanding(loan.schedule);
    const loanOverdue = overdueAmount(loan.schedule);
    const dpd = daysPastDue(loan.schedule);

    // Saldo de capital pendiente por cuota
    let loanPrincipalOut = 0;
    for (const inst of loan.schedule) {
      if (inst.status === "pagada") continue;
      const ratioPaid = inst.amount > 0 ? Math.min(1, inst.paidAmount / inst.amount) : 1;
      loanPrincipalOut += Math.max(0, inst.principal * (1 - ratioPaid));
    }

    principalOutstanding = round2(principalOutstanding + loanPrincipalOut);
    totalOutstanding = round2(totalOutstanding + loanOut);
    overdueBalance = round2(overdueBalance + loanOverdue);

    if (dpd > 30) {
      par30Amount = round2(par30Amount + loanOut);
      par30Count += 1;
    }

    const bIdx = DELINQUENCY_BUCKETS.findIndex((b) => dpd >= b.min && dpd <= b.max);
    if (bIdx >= 0) {
      bucketAgg[bIdx]!.loansCount += 1;
      bucketAgg[bIdx]!.balance = round2(bucketAgg[bIdx]!.balance + loanOut);
    }
  }

  for (const b of bucketAgg) {
    b.share = totalOutstanding > 0 ? b.balance / totalOutstanding : 0;
  }

  const moraRatio = totalOutstanding > 0 ? overdueBalance / totalOutstanding : 0;
  const par30Ratio = totalOutstanding > 0 ? par30Amount / totalOutstanding : 0;

  // Intereses devengados y cobrados en el rango
  let interestAccrued = 0;
  let interestCollected = 0;
  let dueInRange = 0;
  let paidOnDueInRange = 0;

  for (const loan of disbursedLoans) {
    for (const inst of loan.schedule) {
      if (inRange(inst.dueDate, from, to)) {
        interestAccrued = round2(interestAccrued + inst.interest);
        dueInRange = round2(dueInRange + inst.amount + inst.lateFee);
        paidOnDueInRange = round2(paidOnDueInRange + Math.min(inst.amount + inst.lateFee, inst.paidAmount));
      }
      if (inst.paidAmount > 0 && inRange(inst.paidAt ?? inst.dueDate, from, to)) {
        const ratio = inst.amount > 0 ? Math.min(1, inst.paidAmount / inst.amount) : 0;
        interestCollected = round2(interestCollected + inst.interest * ratio);
      }
    }
  }

  // Cosechas (Vintage): por mes de originación, % de préstamos que cayeron en mora >30 días
  const now = new Date();
  const vintageMap = new Map<
    string,
    {
      loansCount: number;
      amount: number;
      mora30Count: number;
      mora30Amount: number;
      m1Count: number;
      m2Count: number;
      m3Count: number;
      m4PlusCount: number;
    }
  >();

  for (const loan of disbursedLoans) {
    const origDate = loan.disbursedAt ?? loan.startDate;
    const mk = monthKey(origDate);
    const cur = vintageMap.get(mk) ?? {
      loansCount: 0,
      amount: 0,
      mora30Count: 0,
      mora30Amount: 0,
      m1Count: 0,
      m2Count: 0,
      m3Count: 0,
      m4PlusCount: 0,
    };
    cur.loansCount += 1;
    cur.amount = round2(cur.amount + loan.principal);

    // Determinar si el préstamo cayó alguna vez en mora >30 días o está actualmente >30 días
    let maxDpd = 0;
    let firstLateAgeMonths: number | null = null;
    for (const inst of loan.schedule) {
      const refDate = inst.status === "pagada" && inst.paidAt ? inst.paidAt : now;
      const dpd = Math.max(0, daysBetween(inst.dueDate, refDate));
      if (dpd > maxDpd) maxDpd = dpd;
      if (dpd > 30 && firstLateAgeMonths === null) {
        const monthsSinceOrig = Math.max(1, Math.round(daysBetween(origDate, addDays(inst.dueDate, 30)) / 30));
        firstLateAgeMonths = monthsSinceOrig;
      }
    }
    if (maxDpd > 30 || loan.status === "castigado") {
      cur.mora30Count += 1;
      cur.mora30Amount = round2(cur.mora30Amount + loan.principal);
      if (firstLateAgeMonths === 1) cur.m1Count += 1;
      else if (firstLateAgeMonths === 2) cur.m2Count += 1;
      else if (firstLateAgeMonths === 3) cur.m3Count += 1;
      else cur.m4PlusCount += 1;
    }
    vintageMap.set(mk, cur);
  }

  const vintage = Array.from(vintageMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      label: monthLabel(month),
      loansCount: v.loansCount,
      amount: v.amount,
      mora30Count: v.mora30Count,
      mora30Rate: v.loansCount > 0 ? v.mora30Count / v.loansCount : 0,
      m1Rate: v.loansCount > 0 ? v.m1Count / v.loansCount : 0,
      m2Rate: v.loansCount > 0 ? (v.m1Count + v.m2Count) / v.loansCount : 0,
      m3Rate: v.loansCount > 0 ? (v.m1Count + v.m2Count + v.m3Count) / v.loansCount : 0,
      m4PlusRate: v.loansCount > 0 ? v.mora30Count / v.loansCount : 0,
    }));

  // ---------------- 3. Cobranza y Recaudación ----------------
  const paymentsInRange = payments.filter((p) => inRange(p.paidAt, from, to));
  const totalCollected = round2(paymentsInRange.reduce((s, p) => s + p.amount, 0));
  const recoveryRate = dueInRange > 0 ? Math.min(1.5, paidOnDueInRange / dueInRange) : 0;

  const payByMonthMap = new Map<string, { amount: number; count: number }>();
  const payByMethodMap = new Map<string, { amount: number; count: number }>();
  for (const p of paymentsInRange) {
    const mk = monthKey(p.paidAt);
    const mc = payByMonthMap.get(mk) ?? { amount: 0, count: 0 };
    mc.amount = round2(mc.amount + p.amount);
    mc.count += 1;
    payByMonthMap.set(mk, mc);

    const mm = payByMethodMap.get(p.method) ?? { amount: 0, count: 0 };
    mm.amount = round2(mm.amount + p.amount);
    mm.count += 1;
    payByMethodMap.set(p.method, mm);
  }

  const collectionsByMonth = Array.from(payByMonthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({
      month,
      label: monthLabel(month),
      amount: v.amount,
      count: v.count,
    }));

  const collectionsByMethod = Array.from(payByMethodMap.entries())
    .map(([method, v]) => ({
      method,
      label: PAYMENT_METHODS[method] ?? method,
      amount: v.amount,
      count: v.count,
      share: totalCollected > 0 ? v.amount / totalCollected : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Gestiones y promesas en el rango
  const actionsInRange = actions.filter((a) => inRange(a.createdAt, from, to));
  const promisesInRange = actionsInRange.filter((a) => a.result === "promesa" || a.promiseStatus !== null);
  const promisesKept = promisesInRange.filter((a) => a.promiseStatus === "cumplida").length;
  const promisesBroken = promisesInRange.filter((a) => a.promiseStatus === "incumplida").length;
  const promisesPending = promisesInRange.filter((a) => a.promiseStatus === "pendiente").length;

  const collectorMap = new Map<
    string,
    { actionsCount: number; promisesCount: number; promisesKept: number; recoveredAmount: number }
  >();
  for (const u of users) {
    if (u.role === "cobranza" || u.role === "analista" || u.role === "admin") {
      collectorMap.set(u.id, { actionsCount: 0, promisesCount: 0, promisesKept: 0, recoveredAmount: 0 });
    }
  }
  for (const a of actionsInRange) {
    if (!a.userId) continue;
    const cur = collectorMap.get(a.userId) ?? {
      actionsCount: 0,
      promisesCount: 0,
      promisesKept: 0,
      recoveredAmount: 0,
    };
    cur.actionsCount += 1;
    if (a.result === "promesa" || a.promiseStatus !== null) cur.promisesCount += 1;
    if (a.promiseStatus === "cumplida") cur.promisesKept += 1;
    collectorMap.set(a.userId, cur);
  }
  for (const p of paymentsInRange) {
    if (!p.userId) continue;
    const cur = collectorMap.get(p.userId);
    if (cur) cur.recoveredAmount = round2(cur.recoveredAmount + p.amount);
  }

  const collectorProductivity = Array.from(collectorMap.entries())
    .map(([userId, v]) => ({
      userId,
      name: userMap.get(userId)?.name ?? "Sin asignar",
      actionsCount: v.actionsCount,
      promisesCount: v.promisesCount,
      promisesKept: v.promisesKept,
      promisesKeptRate: v.promisesCount > 0 ? v.promisesKept / v.promisesCount : 0,
      recoveredAmount: v.recoveredAmount,
    }))
    .filter((c) => c.actionsCount > 0 || c.recoveredAmount > 0)
    .sort((a, b) => b.actionsCount - a.actionsCount);

  const actionTypesMap = new Map<string, number>();
  for (const a of actionsInRange) {
    actionTypesMap.set(a.type, (actionTypesMap.get(a.type) ?? 0) + 1);
  }
  const actionsByType = Array.from(actionTypesMap.entries()).map(([type, count]) => ({
    type,
    label: COLLECTION_ACTION_TYPES[type] ?? type,
    count,
  }));

  // ---------------- 4. Mensajería ----------------
  const messagesInRange = messages.filter((m) => inRange(m.createdAt, from, to));
  const messagesSent = messagesInRange.filter((m) => m.direction === "out").length;
  const messagesReceived = messagesInRange.filter((m) => m.direction === "in").length;
  const messagesRead = messagesInRange.filter((m) => m.direction === "out" && m.status === "leido").length;
  const messagesDelivered = messagesInRange.filter(
    (m) => m.direction === "out" && (m.status === "entregado" || m.status === "leido"),
  ).length;
  const readRate = messagesSent > 0 ? messagesRead / messagesSent : 0;

  // Tiempo medio de respuesta: primera respuesta saliente tras entrante por conversación
  const convGroups = new Map<string, typeof messagesInRange>();
  for (const m of messagesInRange) {
    const arr = convGroups.get(m.conversationId) ?? [];
    arr.push(m);
    convGroups.set(m.conversationId, arr);
  }
  const responseMinutesList: number[] = [];
  for (const msgs of convGroups.values()) {
    let pendingInbound: Date | null = null;
    for (const m of msgs) {
      if (m.direction === "in") {
        if (!pendingInbound) pendingInbound = m.createdAt;
      } else if (m.direction === "out" && pendingInbound) {
        const diffMin = (m.createdAt.getTime() - pendingInbound.getTime()) / 60000;
        if (diffMin >= 0 && diffMin <= 60 * 48) {
          responseMinutesList.push(diffMin);
        }
        pendingInbound = null;
      }
    }
  }
  const avgResponseMinutes =
    responseMinutesList.length > 0
      ? round2(responseMinutesList.reduce((s, x) => s + x, 0) / responseMinutesList.length)
      : 0;

  const autoCounts = new Map<string, number>();
  let totalAutomationMessages = 0;
  for (const m of messagesInRange) {
    if (m.direction === "out" && m.automationId) {
      totalAutomationMessages += 1;
      autoCounts.set(m.automationId, (autoCounts.get(m.automationId) ?? 0) + 1);
    }
  }
  const messagesByAutomation = Array.from(autoCounts.entries())
    .map(([automationId, count]) => ({
      automationId,
      name: autoMap.get(automationId)?.name ?? "Automatización",
      trigger: autoMap.get(automationId)?.trigger ?? "",
      count,
    }))
    .sort((a, b) => b.count - a.count);

  // ---------------- 5. Cartera Vigente Detallada, Morosidad (Asesor/Supervisor) y Resultados/Spread ----------------
  let onTimePrincipalOutstanding = 0;
  let onTimeLoansCount = 0;
  let overdueLoansCount = 0;
  let par1Amount = 0;
  let par1Count = 0;
  let par15Amount = 0;
  let par15Count = 0;
  let totalLateFeeActive = 0;
  let weightedTemNumerator = 0;

  const freqMap = new Map<
    string,
    { loansCount: number; principal: number; principalOutstanding: number; totalOutstanding: number; weightedTem: number }
  >();

  type AdvisorRiskAgg = {
    userId: string;
    name: string;
    role: string;
    supervisorId: string | null;
    supervisorName: string;
    activeLoansCount: number;
    overdueLoansCount: number;
    principalOutstanding: number;
    totalOutstanding: number;
    overdueBalance: number;
    par30Amount: number;
    lateFee: number;
  };
  const advisorRiskMap = new Map<string, AdvisorRiskAgg>();

  const activePortfolioRows: {
    id: string;
    code: string;
    clientId: string;
    clientName: string;
    clientDni: string;
    advisorName: string;
    supervisorName: string;
    frequency: string;
    frequencyLabel: string;
    principal: number;
    principalOutstanding: number;
    totalOutstanding: number;
    overdueBalance: number;
    lateFee: number;
    daysPastDue: number;
    nextDueDate: string | null;
    status: string;
  }[] = [];

  for (const loan of activeLoans) {
    const loanOut = outstanding(loan.schedule);
    const loanOverdue = overdueAmount(loan.schedule);
    const dpd = daysPastDue(loan.schedule);
    const loanLateFee = round2(loan.schedule.reduce((s, i) => s + i.lateFee, 0));
    let loanPrincipalOut = 0;
    for (const inst of loan.schedule) {
      if (inst.status === "pagada") continue;
      const ratioPaid = inst.amount > 0 ? Math.min(1, inst.paidAmount / inst.amount) : 1;
      loanPrincipalOut += Math.max(0, inst.principal * (1 - ratioPaid));
    }
    loanPrincipalOut = round2(loanPrincipalOut);

    totalLateFeeActive = round2(totalLateFeeActive + loanLateFee);
    weightedTemNumerator += loanPrincipalOut * loan.monthlyRate;

    if (dpd > 0) {
      overdueLoansCount += 1;
      par1Amount = round2(par1Amount + loanOut);
      par1Count += 1;
    } else {
      onTimeLoansCount += 1;
      onTimePrincipalOutstanding = round2(onTimePrincipalOutstanding + loanPrincipalOut);
    }
    if (dpd > 15) {
      par15Amount = round2(par15Amount + loanOut);
      par15Count += 1;
    }

    const fAgg = freqMap.get(loan.frequency) ?? {
      loansCount: 0,
      principal: 0,
      principalOutstanding: 0,
      totalOutstanding: 0,
      weightedTem: 0,
    };
    fAgg.loansCount += 1;
    fAgg.principal = round2(fAgg.principal + loan.principal);
    fAgg.principalOutstanding = round2(fAgg.principalOutstanding + loanPrincipalOut);
    fAgg.totalOutstanding = round2(fAgg.totalOutstanding + loanOut);
    fAgg.weightedTem += loanPrincipalOut * loan.monthlyRate;
    freqMap.set(loan.frequency, fAgg);

    const owner = loan.client.ownerId ? userMap.get(loan.client.ownerId) : undefined;
    const ownerKey = owner?.id ?? "__unassigned__";
    const sup = owner?.supervisorId ? userMap.get(owner.supervisorId) : undefined;
    const supName = sup?.name ?? "Sin supervisor";

    const aAgg = advisorRiskMap.get(ownerKey) ?? {
      userId: ownerKey,
      name: owner?.name ?? "Sin asesor asignado",
      role: owner?.role ?? "—",
      supervisorId: sup?.id ?? null,
      supervisorName: supName,
      activeLoansCount: 0,
      overdueLoansCount: 0,
      principalOutstanding: 0,
      totalOutstanding: 0,
      overdueBalance: 0,
      par30Amount: 0,
      lateFee: 0,
    };
    aAgg.activeLoansCount += 1;
    if (dpd > 0) aAgg.overdueLoansCount += 1;
    aAgg.principalOutstanding = round2(aAgg.principalOutstanding + loanPrincipalOut);
    aAgg.totalOutstanding = round2(aAgg.totalOutstanding + loanOut);
    aAgg.overdueBalance = round2(aAgg.overdueBalance + loanOverdue);
    if (dpd > 30) aAgg.par30Amount = round2(aAgg.par30Amount + loanOut);
    aAgg.lateFee = round2(aAgg.lateFee + loanLateFee);
    advisorRiskMap.set(ownerKey, aAgg);

    const nextInst = loan.schedule.find((i) => i.status !== "pagada");
    activePortfolioRows.push({
      id: loan.id,
      code: loan.code,
      clientId: loan.client.id,
      clientName: fullName(loan.client),
      clientDni: loan.client.dni,
      advisorName: aAgg.name,
      supervisorName: supName,
      frequency: loan.frequency,
      frequencyLabel: FREQUENCIES[loan.frequency]?.label ?? loan.frequency,
      principal: loan.principal,
      principalOutstanding: loanPrincipalOut,
      totalOutstanding: loanOut,
      overdueBalance: loanOverdue,
      lateFee: loanLateFee,
      daysPastDue: dpd,
      nextDueDate: nextInst ? nextInst.dueDate.toISOString() : null,
      status: loan.status,
    });
  }

  activePortfolioRows.sort((a, b) => b.daysPastDue - a.daysPastDue || b.totalOutstanding - a.totalOutstanding);

  const byFrequency = Array.from(freqMap.entries())
    .map(([frequency, v]) => ({
      frequency,
      label: FREQUENCIES[frequency]?.label ?? frequency,
      loansCount: v.loansCount,
      principal: v.principal,
      principalOutstanding: v.principalOutstanding,
      totalOutstanding: v.totalOutstanding,
      avgMonthlyRate: v.principalOutstanding > 0 ? v.weightedTem / v.principalOutstanding : 0,
      share: totalOutstanding > 0 ? v.totalOutstanding / totalOutstanding : 0,
    }))
    .sort((a, b) => b.totalOutstanding - a.totalOutstanding);

  const byAdvisor = Array.from(advisorRiskMap.values())
    .map((a) => ({
      ...a,
      moraRatio: a.totalOutstanding > 0 ? a.overdueBalance / a.totalOutstanding : 0,
      par30Ratio: a.totalOutstanding > 0 ? a.par30Amount / a.totalOutstanding : 0,
    }))
    .sort((a, b) => b.moraRatio - a.moraRatio || b.overdueBalance - a.overdueBalance);

  const supervisorRiskMap = new Map<
    string,
    {
      supervisorId: string;
      name: string;
      advisors: Set<string>;
      activeLoansCount: number;
      overdueLoansCount: number;
      principalOutstanding: number;
      totalOutstanding: number;
      overdueBalance: number;
      par30Amount: number;
      lateFee: number;
    }
  >();
  for (const a of advisorRiskMap.values()) {
    const sKey = a.supervisorId ?? "__no_supervisor__";
    const sAgg = supervisorRiskMap.get(sKey) ?? {
      supervisorId: sKey,
      name: a.supervisorName,
      advisors: new Set<string>(),
      activeLoansCount: 0,
      overdueLoansCount: 0,
      principalOutstanding: 0,
      totalOutstanding: 0,
      overdueBalance: 0,
      par30Amount: 0,
      lateFee: 0,
    };
    if (a.userId !== "__unassigned__") sAgg.advisors.add(a.userId);
    sAgg.activeLoansCount += a.activeLoansCount;
    sAgg.overdueLoansCount += a.overdueLoansCount;
    sAgg.principalOutstanding = round2(sAgg.principalOutstanding + a.principalOutstanding);
    sAgg.totalOutstanding = round2(sAgg.totalOutstanding + a.totalOutstanding);
    sAgg.overdueBalance = round2(sAgg.overdueBalance + a.overdueBalance);
    sAgg.par30Amount = round2(sAgg.par30Amount + a.par30Amount);
    sAgg.lateFee = round2(sAgg.lateFee + a.lateFee);
    supervisorRiskMap.set(sKey, sAgg);
  }
  const bySupervisor = Array.from(supervisorRiskMap.values())
    .map((s) => ({
      supervisorId: s.supervisorId,
      name: s.name,
      advisorsCount: s.advisors.size,
      activeLoansCount: s.activeLoansCount,
      overdueLoansCount: s.overdueLoansCount,
      principalOutstanding: s.principalOutstanding,
      totalOutstanding: s.totalOutstanding,
      overdueBalance: s.overdueBalance,
      par30Amount: s.par30Amount,
      lateFee: s.lateFee,
      moraRatio: s.totalOutstanding > 0 ? s.overdueBalance / s.totalOutstanding : 0,
      par30Ratio: s.totalOutstanding > 0 ? s.par30Amount / s.totalOutstanding : 0,
    }))
    .sort((a, b) => b.moraRatio - a.moraRatio || b.overdueBalance - a.overdueBalance);

  const castigados = loans.filter((l) => l.status === "castigado");
  const castigadoAmount = round2(castigados.reduce((s, l) => s + outstanding(l.schedule), 0));

  // Resultados y Spread Financiero
  const loanLookup = new Map(loans.map((l) => [l.id, l]));
  let feesCollected = 0;
  let lateFeesCollected = 0;
  let igvCollected = 0;
  let principalCollected = 0;

  const incomeByMonth = new Map<string, { financialIncome: number; principalCollected: number }>();
  for (const p of paymentsInRange) {
    const loan = loanLookup.get(p.loanId);
    if (!loan) continue;
    const totalSchedInt = loan.schedule.reduce((s, i) => s + i.interest, 0);
    const totalSchedLate = loan.schedule.reduce((s, i) => s + i.lateFee, 0);
    const igvTotal = round2((totalSchedInt + loan.fee) * Math.max(0, loan.igvRate));
    const denom = Math.max(1, loan.principal + totalSchedInt + loan.fee + igvTotal + totalSchedLate);
    const pFee = round2((p.amount * loan.fee) / denom);
    const pLate = round2((p.amount * totalSchedLate) / denom);
    const pIgv = round2((p.amount * igvTotal) / denom);
    const pPrincipal = round2((p.amount * loan.principal) / denom);
    const pInt = round2(Math.max(0, p.amount - pFee - pLate - pIgv - pPrincipal));

    feesCollected = round2(feesCollected + pFee);
    lateFeesCollected = round2(lateFeesCollected + pLate);
    igvCollected = round2(igvCollected + pIgv);
    principalCollected = round2(principalCollected + pPrincipal);

    const mk = monthKey(p.paidAt);
    const cur = incomeByMonth.get(mk) ?? { financialIncome: 0, principalCollected: 0 };
    cur.financialIncome = round2(cur.financialIncome + pInt + pFee + pLate);
    cur.principalCollected = round2(cur.principalCollected + pPrincipal);
    incomeByMonth.set(mk, cur);
  }

  const grossFinancialIncome = round2(interestCollected + feesCollected + lateFeesCollected);
  const expensesInRange = operatingExpenses.filter((e) => inRange(e.expenseDate, from, to));
  const operatingExpensesTotal = round2(expensesInRange.reduce((s, e) => s + e.subtotal, 0));

  const expByCatMap = new Map<string, number>();
  const expByMonthMap = new Map<string, number>();
  for (const e of expensesInRange) {
    expByCatMap.set(e.category, round2((expByCatMap.get(e.category) ?? 0) + e.subtotal));
    const mk = monthKey(e.expenseDate);
    expByMonthMap.set(mk, round2((expByMonthMap.get(mk) ?? 0) + e.subtotal));
  }
  const expensesByCategory = Array.from(expByCatMap.entries())
    .map(([category, amount]) => ({
      category,
      label: EXPENSE_CATEGORIES[category] ?? category,
      amount,
      share: operatingExpensesTotal > 0 ? amount / operatingExpensesTotal : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const netOperatingResult = round2(grossFinancialIncome - operatingExpensesTotal);
  const expectedLossProvision = round2(par30Amount * 0.5 + Math.max(0, overdueBalance - par30Amount) * 0.1);
  const resultAfterProvision = round2(netOperatingResult - expectedLossProvision);

  const weightedAvgTem = principalOutstanding > 0 ? weightedTemNumerator / principalOutstanding : 0;
  const weightedAvgTea = annualRate(weightedAvgTem);
  const rangeDays = Math.max(1, daysBetween(from, to) + 1);
  const portfolioBase = principalOutstanding > 0 ? principalOutstanding : Math.max(1, colocacionesAmount);
  const monthlyYieldRate = portfolioBase > 0 ? (grossFinancialIncome / portfolioBase) * (30 / rangeDays) : 0;
  const monthlyOpCostRate = portfolioBase > 0 ? (operatingExpensesTotal / portfolioBase) * (30 / rangeDays) : 0;
  const riskCostRate = totalOutstanding > 0 ? expectedLossProvision / totalOutstanding : 0;
  const netSpreadMonthly = monthlyYieldRate - monthlyOpCostRate;

  const allResultMonths = new Set([...incomeByMonth.keys(), ...expByMonthMap.keys()]);
  const resultsByMonth = Array.from(allResultMonths)
    .sort((a, b) => a.localeCompare(b))
    .map((month) => {
      const inc = incomeByMonth.get(month)?.financialIncome ?? 0;
      const exp = expByMonthMap.get(month) ?? 0;
      return {
        month,
        label: monthLabel(month),
        financialIncome: inc,
        operatingExpenses: exp,
        netResult: round2(inc - exp),
      };
    });

  return {
    comercial: {
      totalLeads,
      convertedLeads,
      leadConversionRate,
      funnel,
      leadsBySource,
      leadsByDay,
      advisorProductivity,
    },
    cartera: {
      principalOutstanding,
      totalOutstanding,
      onTimePrincipalOutstanding,
      onTimeLoansCount,
      overdueLoansCount,
      activeLoansCount: activeLoans.length,
      overdueBalance,
      moraRatio,
      par30Amount,
      par30Count,
      par30Ratio,
      colocacionesAmount,
      colocacionesCount,
      avgTicket,
      avgTerm,
      interestAccrued,
      interestCollected,
      placementsByMonth,
      delinquencyBuckets: bucketAgg,
      vintage,
      byFrequency,
      activePortfolioRows: activePortfolioRows.slice(0, 50),
    },
    resultados: {
      interestCollected,
      feesCollected,
      lateFeesCollected,
      igvCollected,
      principalCollected,
      grossFinancialIncome,
      operatingExpensesTotal,
      netOperatingResult,
      expectedLossProvision,
      resultAfterProvision,
      weightedAvgTem,
      weightedAvgTea,
      monthlyYieldRate,
      monthlyOpCostRate,
      riskCostRate,
      netSpreadMonthly,
      expensesByCategory,
      resultsByMonth,
    },
    morosidad: {
      moraRatio,
      overdueBalance,
      totalOutstanding,
      onTimeRatio: totalOutstanding > 0 ? Math.max(0, 1 - moraRatio) : 1,
      par1Amount,
      par1Count,
      par1Ratio: totalOutstanding > 0 ? par1Amount / totalOutstanding : 0,
      par15Amount,
      par15Count,
      par15Ratio: totalOutstanding > 0 ? par15Amount / totalOutstanding : 0,
      par30Amount,
      par30Count,
      par30Ratio,
      totalLateFee: totalLateFeeActive,
      castigadoCount: castigados.length,
      castigadoAmount,
      byAdvisor,
      bySupervisor,
      delinquentLoans: activePortfolioRows.filter((r) => r.daysPastDue > 0).slice(0, 50),
    },
    cobranza: {
      totalCollected,
      paymentsCount: paymentsInRange.length,
      dueInRange,
      recoveryRate,
      collectionsByMonth,
      collectionsByMethod,
      actionsCount: actionsInRange.length,
      actionsByType,
      promisesTotal: promisesInRange.length,
      promisesKept,
      promisesBroken,
      promisesPending,
      promisesKeptRate: promisesInRange.length > 0 ? promisesKept / promisesInRange.length : 0,
      collectorProductivity,
    },
    mensajeria: {
      messagesSent,
      messagesReceived,
      messagesRead,
      messagesDelivered,
      readRate,
      avgResponseMinutes,
      totalAutomationMessages,
      messagesByAutomation,
    },
  };
}

/** Datos específicos para el tablero de Inicio (/app). */
export async function getDashboardData(userId: string) {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = new Date(todayStart);
  todayEnd.setHours(23, 59, 59, 999);

  const curMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthEnd = new Date(curMonthStart.getTime() - 1);
  const sixMonthsStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);
  const thirtyDaysAgo = addDays(todayStart, -29);

  const [
    activeLoans,
    disbursed6m,
    payments6m,
    leads30d,
    recentLeads,
    unreadConversations,
    pendingTasks,
    promisesToday,
    installmentsDueToday,
  ] = await Promise.all([
    db.loan.findMany({
      where: { status: { in: ["vigente", "en_mora"] } },
      include: {
        schedule: {
          select: { dueDate: true, principal: true, interest: true, amount: true, lateFee: true, paidAmount: true, status: true },
        },
      },
    }),
    db.loan.findMany({
      where: {
        status: { notIn: ["pendiente", "anulado"] },
        OR: [{ disbursedAt: { gte: sixMonthsStart } }, { startDate: { gte: sixMonthsStart } }],
      },
      select: { principal: true, disbursedAt: true, startDate: true },
    }),
    db.payment.findMany({
      where: { status: "verificado", paidAt: { gte: sixMonthsStart } },
      select: { amount: true, paidAt: true },
    }),
    db.lead.findMany({
      where: { createdAt: { gte: thirtyDaysAgo } },
      select: { stage: true, clientId: true },
    }),
    db.lead.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        code: true,
        firstName: true,
        lastName: true,
        amount: true,
        stage: true,
        source: true,
        score: true,
        createdAt: true,
      },
    }),
    db.conversation.findMany({
      where: { unread: { gt: 0 } },
      orderBy: { lastMessageAt: "desc" },
      take: 6,
      select: {
        id: true,
        phone: true,
        name: true,
        unread: true,
        lastPreview: true,
        lastMessageAt: true,
      },
    }),
    db.task.findMany({
      where: {
        done: false,
        OR: [{ assigneeId: userId }, { assigneeId: null }],
      },
      orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }],
      take: 6,
      select: {
        id: true,
        title: true,
        dueAt: true,
        leadId: true,
        clientId: true,
      },
    }),
    db.collectionAction.findMany({
      where: {
        promiseStatus: "pendiente",
        promiseDate: { gte: todayStart, lte: todayEnd },
      },
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
        loan: { select: { id: true, code: true } },
      },
      take: 6,
    }),
    db.installment.findMany({
      where: {
        dueDate: { gte: todayStart, lte: todayEnd },
        status: { in: ["pendiente", "parcial", "vencida"] },
      },
      include: {
        loan: {
          select: {
            id: true,
            code: true,
            client: { select: { id: true, firstName: true, lastName: true } },
          },
        },
      },
      take: 6,
    }),
  ]);

  // Cartera vigente y mora %
  let principalOutstanding = 0;
  let totalOutstanding = 0;
  let overdueBalance = 0;
  for (const loan of activeLoans) {
    totalOutstanding = round2(totalOutstanding + outstanding(loan.schedule));
    overdueBalance = round2(overdueBalance + overdueAmount(loan.schedule));
    for (const inst of loan.schedule) {
      if (inst.status === "pagada") continue;
      const ratioPaid = inst.amount > 0 ? Math.min(1, inst.paidAmount / inst.amount) : 1;
      principalOutstanding = round2(principalOutstanding + Math.max(0, inst.principal * (1 - ratioPaid)));
    }
  }
  const moraRatio = totalOutstanding > 0 ? overdueBalance / totalOutstanding : 0;

  // Colocaciones del mes vs mes anterior
  let placementsCurMonth = 0;
  let placementsPrevMonth = 0;
  for (const l of disbursed6m) {
    const d = l.disbursedAt ?? l.startDate;
    if (d >= curMonthStart) placementsCurMonth = round2(placementsCurMonth + l.principal);
    else if (d >= prevMonthStart && d <= prevMonthEnd) placementsPrevMonth = round2(placementsPrevMonth + l.principal);
  }
  const placementsDelta =
    placementsPrevMonth > 0 ? (placementsCurMonth - placementsPrevMonth) / placementsPrevMonth : null;

  // Recaudación del mes
  let collectionsCurMonth = 0;
  for (const p of payments6m) {
    if (p.paidAt >= curMonthStart) collectionsCurMonth = round2(collectionsCurMonth + p.amount);
  }

  // Serie mensual últimos 6 meses (colocaciones vs recaudación)
  const monthlySeries: { month: string; label: string; colocaciones: number; recaudacion: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const mk = monthKey(d);
    monthlySeries.push({ month: mk, label: monthLabel(mk), colocaciones: 0, recaudacion: 0 });
  }
  const seriesMap = new Map(monthlySeries.map((m) => [m.month, m]));
  for (const l of disbursed6m) {
    const row = seriesMap.get(monthKey(l.disbursedAt ?? l.startDate));
    if (row) row.colocaciones = round2(row.colocaciones + l.principal);
  }
  for (const p of payments6m) {
    const row = seriesMap.get(monthKey(p.paidAt));
    if (row) row.recaudacion = round2(row.recaudacion + p.amount);
  }

  // Embudo últimos 30 días
  const totalLeads30d = leads30d.length;
  const funnel30d = LEAD_STAGES.map((st) => {
    const count = leads30d.filter((l) => l.stage === st.id).length;
    return {
      id: st.id,
      label: st.label,
      tone: st.tone,
      count,
      share: totalLeads30d > 0 ? count / totalLeads30d : 0,
    };
  });

  return {
    stats: {
      principalOutstanding,
      activeLoansCount: activeLoans.length,
      moraRatio,
      overdueBalance,
      placementsCurMonth,
      placementsDelta,
      collectionsCurMonth,
    },
    monthlySeries,
    funnel30d,
    totalLeads30d,
    today: {
      tasks: pendingTasks,
      promises: promisesToday,
      installments: installmentsDueToday,
    },
    recentLeads,
    unreadConversations,
  };
}
