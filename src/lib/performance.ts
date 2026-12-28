import { db } from "./db";
import { daysPastDue, outstanding } from "./lending";

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface AdvisorPerformance {
  userId: string;
  name: string;
  email: string;
  role: string;
  supervisorId: string | null;
  supervisorName: string | null;
  leadsTotal: number;
  leadsContacted: number;
  leadsApproved: number;
  leadsConverted: number;
  leadsRejected: number;
  contactRate: number;
  approvalRate: number;
  conversionRate: number;
  disbursedCount: number;
  disbursedAmount: number;
  avgTicket: number;
  activePortfolio: number;
  overdueBalance: number;
  moraRatio: number;
  bucket1to7: number;
  bucket8to30: number;
  bucket30plus: number;
  collectedTotal: number;
  collectedInterestAndFees: number;
  provision: number;
  commission: number;
  netProfit: number;
  roi: number;
  avgFirstResponseMinutes: number | null;
  avgApprovalHours: number | null;
  responseSamples: number;
  approvalSamples: number;
}

export interface SupervisorPerformance {
  supervisorId: string;
  name: string;
  email: string;
  role: string;
  teamSize: number;
  memberIds: string[];
  leadsTotal: number;
  leadsConverted: number;
  conversionRate: number;
  disbursedCount: number;
  disbursedAmount: number;
  activePortfolio: number;
  overdueBalance: number;
  moraRatio: number;
  collectedTotal: number;
  collectedInterestAndFees: number;
  provision: number;
  commission: number;
  netProfit: number;
  roi: number;
  avgFirstResponseMinutes: number | null;
  avgApprovalHours: number | null;
}

export interface PerformanceReport {
  from: string | null;
  to: string | null;
  advisors: AdvisorPerformance[];
  supervisors: SupervisorPerformance[];
  totals: {
    leadsTotal: number;
    leadsConverted: number;
    conversionRate: number;
    disbursedAmount: number;
    activePortfolio: number;
    overdueBalance: number;
    moraRatio: number;
    collectedInterestAndFees: number;
    provision: number;
    commission: number;
    netProfit: number;
    roi: number;
    avgFirstResponseMinutes: number | null;
    avgApprovalHours: number | null;
  };
}

const COMMISSION_RATE = 0.02;

function avgOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(values.reduce((s, v) => s + v, 0) / values.length);
}

export async function getPerformanceReport(opts?: {
  from?: Date | null;
  to?: Date | null;
  supervisorId?: string | null;
}): Promise<PerformanceReport> {
  const from = opts?.from ?? null;
  const to = opts?.to ?? null;
  const dateFilter =
    from || to
      ? {
          ...(from ? { gte: from } : {}),
          ...(to ? { lte: to } : {}),
        }
      : undefined;

  const [users, leads, loans] = await Promise.all([
    db.user.findMany({
      where: { active: true },
      select: { id: true, name: true, email: true, role: true, supervisorId: true },
      orderBy: { name: "asc" },
    }),
    db.lead.findMany({
      where: dateFilter ? { createdAt: dateFilter } : undefined,
      include: {
        conversations: {
          include: {
            messages: {
              where: { direction: "outbound" },
              orderBy: { createdAt: "asc" },
              take: 1,
              select: { createdAt: true },
            },
          },
        },
        activities: {
          orderBy: { createdAt: "asc" },
          take: 1,
          select: { createdAt: true },
        },
      },
    }),
    db.loan.findMany({
      where: { status: { not: "anulado" } },
      include: {
        client: { select: { id: true, ownerId: true } },
        schedule: true,
        payments: {
          where: {
            status: "verificado",
            ...(dateFilter ? { paidAt: dateFilter } : {}),
          },
        },
      },
    }),
  ]);

  const userMap = new Map(users.map((u) => [u.id, u]));

  // Construimos métricas para todos los usuarios que tienen leads, clientes/préstamos, rol asesor o supervisorId
  const relevantUserIds = new Set<string>();
  for (const u of users) {
    if (u.role === "asesor" || u.supervisorId) relevantUserIds.add(u.id);
  }
  for (const l of leads) {
    if (l.ownerId) relevantUserIds.add(l.ownerId);
  }
  for (const loan of loans) {
    if (loan.client.ownerId) relevantUserIds.add(loan.client.ownerId);
  }

  const advisorMap = new Map<
    string,
    {
      advisor: AdvisorPerformance;
      responseMinutes: number[];
      approvalHours: number[];
    }
  >();

  for (const uid of relevantUserIds) {
    const u = userMap.get(uid);
    if (!u) continue;
    const sup = u.supervisorId ? userMap.get(u.supervisorId) : null;
    advisorMap.set(uid, {
      advisor: {
        userId: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        supervisorId: u.supervisorId,
        supervisorName: sup?.name ?? null,
        leadsTotal: 0,
        leadsContacted: 0,
        leadsApproved: 0,
        leadsConverted: 0,
        leadsRejected: 0,
        contactRate: 0,
        approvalRate: 0,
        conversionRate: 0,
        disbursedCount: 0,
        disbursedAmount: 0,
        avgTicket: 0,
        activePortfolio: 0,
        overdueBalance: 0,
        moraRatio: 0,
        bucket1to7: 0,
        bucket8to30: 0,
        bucket30plus: 0,
        collectedTotal: 0,
        collectedInterestAndFees: 0,
        provision: 0,
        commission: 0,
        netProfit: 0,
        roi: 0,
        avgFirstResponseMinutes: null,
        avgApprovalHours: null,
        responseSamples: 0,
        approvalSamples: 0,
      },
      responseMinutes: [],
      approvalHours: [],
    });
  }

  for (const lead of leads) {
    if (!lead.ownerId) continue;
    const bucket = advisorMap.get(lead.ownerId);
    if (!bucket) continue;
    const a = bucket.advisor;
    a.leadsTotal += 1;
    if (lead.stage !== "nuevo") a.leadsContacted += 1;
    if (lead.stage === "aprobado" || lead.stage === "convertido") a.leadsApproved += 1;
    if (lead.stage === "convertido") a.leadsConverted += 1;
    if (lead.stage === "rechazado") a.leadsRejected += 1;

    const firstOutboundMsg = lead.conversations
      .flatMap((c) => c.messages)
      .sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime())[0]?.createdAt;

    const firstContact =
      lead.firstContactAt ??
      firstOutboundMsg ??
      lead.activities[0]?.createdAt ??
      (lead.stage !== "nuevo" ? lead.updatedAt : null);

    if (firstContact && firstContact >= lead.createdAt) {
      const mins = (firstContact.getTime() - lead.createdAt.getTime()) / 60000;
      if (mins >= 0 && mins <= 60 * 24 * 30) {
        bucket.responseMinutes.push(mins);
      }
    }

    const approvedAt =
      lead.approvedAt ??
      (lead.stage === "aprobado" || lead.stage === "convertido" ? lead.updatedAt : null);

    if (approvedAt && approvedAt >= lead.createdAt) {
      const hrs = (approvedAt.getTime() - lead.createdAt.getTime()) / 3600000;
      if (hrs >= 0 && hrs <= 24 * 90) {
        bucket.approvalHours.push(hrs);
      }
    }
  }

  for (const loan of loans) {
    const ownerId = loan.client.ownerId;
    if (!ownerId) continue;
    const bucket = advisorMap.get(ownerId);
    if (!bucket) continue;
    const a = bucket.advisor;

    const inPeriodDisbursement =
      loan.disbursedAt &&
      (!from || loan.disbursedAt >= from) &&
      (!to || loan.disbursedAt <= to);

    if (inPeriodDisbursement) {
      a.disbursedCount += 1;
      a.disbursedAmount = round2(a.disbursedAmount + loan.principal);
    }

    if (loan.status === "vigente" || loan.status === "en_mora") {
      const rem = outstanding(loan.schedule);
      a.activePortfolio = round2(a.activePortfolio + rem);

      for (const inst of loan.schedule) {
        if (inst.status === "pagado") continue;
        const dpd = daysPastDue([inst]);
        if (dpd > 0) {
          const left = Math.max(0, inst.amount + inst.lateFee - inst.paidAmount);
          a.overdueBalance = round2(a.overdueBalance + left);
          if (dpd <= 7) a.bucket1to7 = round2(a.bucket1to7 + left);
          else if (dpd <= 30) a.bucket8to30 = round2(a.bucket8to30 + left);
          else a.bucket30plus = round2(a.bucket30plus + left);
        }
      }
    } else if (loan.status === "castigado") {
      const rem = outstanding(loan.schedule);
      a.provision = round2(a.provision + rem);
    }

    const totalIncomeAndTax = Math.max(0, loan.totalAmount - loan.principal);
    const incomeShare = loan.totalAmount > 0 ? totalIncomeAndTax / loan.totalAmount : 0;
    const igvRate = loan.igvRate ?? 0.18;

    for (const p of loan.payments) {
      a.collectedTotal = round2(a.collectedTotal + p.amount);
      const grossIncomePortion = p.amount * incomeShare;
      const netIncomePortion = igvRate > 0 ? grossIncomePortion / (1 + igvRate) : grossIncomePortion;
      a.collectedInterestAndFees = round2(a.collectedInterestAndFees + netIncomePortion);
    }
  }

  let advisors: AdvisorPerformance[] = [];
  for (const { advisor: a, responseMinutes, approvalHours } of advisorMap.values()) {
    a.contactRate = a.leadsTotal > 0 ? a.leadsContacted / a.leadsTotal : 0;
    a.approvalRate = a.leadsTotal > 0 ? a.leadsApproved / a.leadsTotal : 0;
    a.conversionRate = a.leadsTotal > 0 ? a.leadsConverted / a.leadsTotal : 0;
    a.avgTicket = a.disbursedCount > 0 ? round2(a.disbursedAmount / a.disbursedCount) : 0;
    a.moraRatio = a.activePortfolio > 0 ? a.overdueBalance / a.activePortfolio : 0;
    a.provision = round2(a.provision + a.bucket30plus);
    a.commission = round2(a.collectedTotal * COMMISSION_RATE);
    a.netProfit = round2(a.collectedInterestAndFees - a.provision - a.commission);
    a.roi = a.disbursedAmount > 0 ? a.netProfit / a.disbursedAmount : 0;
    a.avgFirstResponseMinutes = avgOrNull(responseMinutes);
    a.avgApprovalHours = avgOrNull(approvalHours);
    a.responseSamples = responseMinutes.length;
    a.approvalSamples = approvalHours.length;
    advisors.push(a);
  }

  if (opts?.supervisorId) {
    advisors = advisors.filter(
      (a) => a.supervisorId === opts.supervisorId || a.userId === opts.supervisorId,
    );
  }

  advisors.sort((x, y) => y.netProfit - x.netProfit);

  // Consolidación por Supervisor
  const supervisorUsers = users.filter(
    (u) =>
      u.role === "supervisor" ||
      advisors.some((a) => a.supervisorId === u.id),
  );

  const supervisors: SupervisorPerformance[] = supervisorUsers.map((sup) => {
    const members = advisors.filter((a) => a.supervisorId === sup.id);
    const leadsTotal = members.reduce((s, m) => s + m.leadsTotal, 0);
    const leadsConverted = members.reduce((s, m) => s + m.leadsConverted, 0);
    const disbursedCount = members.reduce((s, m) => s + m.disbursedCount, 0);
    const disbursedAmount = round2(members.reduce((s, m) => s + m.disbursedAmount, 0));
    const activePortfolio = round2(members.reduce((s, m) => s + m.activePortfolio, 0));
    const overdueBalance = round2(members.reduce((s, m) => s + m.overdueBalance, 0));
    const collectedTotal = round2(members.reduce((s, m) => s + m.collectedTotal, 0));
    const collectedInterestAndFees = round2(
      members.reduce((s, m) => s + m.collectedInterestAndFees, 0),
    );
    const provision = round2(members.reduce((s, m) => s + m.provision, 0));
    const commission = round2(members.reduce((s, m) => s + m.commission, 0));
    const netProfit = round2(collectedInterestAndFees - provision - commission);

    const respWeighted = members.filter((m) => m.avgFirstResponseMinutes !== null && m.responseSamples > 0);
    const respSamples = respWeighted.reduce((s, m) => s + m.responseSamples, 0);
    const avgFirstResponseMinutes =
      respSamples > 0
        ? round2(
            respWeighted.reduce(
              (s, m) => s + (m.avgFirstResponseMinutes ?? 0) * m.responseSamples,
              0,
            ) / respSamples,
          )
        : null;

    const appWeighted = members.filter((m) => m.avgApprovalHours !== null && m.approvalSamples > 0);
    const appSamples = appWeighted.reduce((s, m) => s + m.approvalSamples, 0);
    const avgApprovalHours =
      appSamples > 0
        ? round2(
            appWeighted.reduce(
              (s, m) => s + (m.avgApprovalHours ?? 0) * m.approvalSamples,
              0,
            ) / appSamples,
          )
        : null;

    return {
      supervisorId: sup.id,
      name: sup.name,
      email: sup.email,
      role: sup.role,
      teamSize: members.length,
      memberIds: members.map((m) => m.userId),
      leadsTotal,
      leadsConverted,
      conversionRate: leadsTotal > 0 ? leadsConverted / leadsTotal : 0,
      disbursedCount,
      disbursedAmount,
      activePortfolio,
      overdueBalance,
      moraRatio: activePortfolio > 0 ? overdueBalance / activePortfolio : 0,
      collectedTotal,
      collectedInterestAndFees,
      provision,
      commission,
      netProfit,
      roi: disbursedAmount > 0 ? netProfit / disbursedAmount : 0,
      avgFirstResponseMinutes,
      avgApprovalHours,
    };
  });

  supervisors.sort((x, y) => y.netProfit - x.netProfit);

  const totLeads = advisors.reduce((s, a) => s + a.leadsTotal, 0);
  const totConverted = advisors.reduce((s, a) => s + a.leadsConverted, 0);
  const totDisbursed = round2(advisors.reduce((s, a) => s + a.disbursedAmount, 0));
  const totPortfolio = round2(advisors.reduce((s, a) => s + a.activePortfolio, 0));
  const totOverdue = round2(advisors.reduce((s, a) => s + a.overdueBalance, 0));
  const totIncome = round2(advisors.reduce((s, a) => s + a.collectedInterestAndFees, 0));
  const totProv = round2(advisors.reduce((s, a) => s + a.provision, 0));
  const totComm = round2(advisors.reduce((s, a) => s + a.commission, 0));
  const totProfit = round2(totIncome - totProv - totComm);

  const allRespSamples = advisors.reduce((s, a) => s + a.responseSamples, 0);
  const avgRespAll =
    allRespSamples > 0
      ? round2(
          advisors.reduce(
            (s, a) => s + (a.avgFirstResponseMinutes ?? 0) * a.responseSamples,
            0,
          ) / allRespSamples,
        )
      : null;

  const allAppSamples = advisors.reduce((s, a) => s + a.approvalSamples, 0);
  const avgAppAll =
    allAppSamples > 0
      ? round2(
          advisors.reduce(
            (s, a) => s + (a.avgApprovalHours ?? 0) * a.approvalSamples,
            0,
          ) / allAppSamples,
        )
      : null;

  return {
    from: from ? from.toISOString() : null,
    to: to ? to.toISOString() : null,
    advisors,
    supervisors,
    totals: {
      leadsTotal: totLeads,
      leadsConverted: totConverted,
      conversionRate: totLeads > 0 ? totConverted / totLeads : 0,
      disbursedAmount: totDisbursed,
      activePortfolio: totPortfolio,
      overdueBalance: totOverdue,
      moraRatio: totPortfolio > 0 ? totOverdue / totPortfolio : 0,
      collectedInterestAndFees: totIncome,
      provision: totProv,
      commission: totComm,
      netProfit: totProfit,
      roi: totDisbursed > 0 ? totProfit / totDisbursed : 0,
      avgFirstResponseMinutes: avgRespAll,
      avgApprovalHours: avgAppAll,
    },
  };
}
