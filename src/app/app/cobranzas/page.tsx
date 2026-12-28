import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { DELINQUENCY_BUCKETS } from "@/lib/constants";
import { fullName, startOfDay } from "@/lib/format";
import { daysPastDue, outstanding, overdueAmount, refreshAllLoans } from "@/lib/lending";
import {
  CollectionsView,
  type OverdueCase,
  type PromiseRow,
  type UpcomingInstallmentRow,
} from "@/components/collections/collections-view";

export const dynamic = "force-dynamic";

export default async function CobranzasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("collections:read");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");

  const bucketFilter = str("bucket");
  const ownerFilter = str("ownerId");

  await refreshAllLoans();

  const todayStart = startOfDay(new Date());
  const todayEnd = new Date(todayStart);
  todayEnd.setHours(23, 59, 59, 999);

  // Marcar promesas incumplidas automáticamente si la fecha ya pasó sin pago
  await db.collectionAction.updateMany({
    where: {
      promiseStatus: "pendiente",
      promiseDate: { lt: todayStart },
    },
    data: { promiseStatus: "incumplida" },
  });

  const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
  const next7Days = new Date(todayStart);
  next7Days.setDate(next7Days.getDate() + 7);
  next7Days.setHours(23, 59, 59, 999);

  const [activeLoans, monthPayments, pendingPromises, upcomingInstallments, users] = await Promise.all([
    db.loan.findMany({
      where: { status: { in: ["vigente", "en_mora"] } },
      include: {
        client: { include: { owner: { select: { id: true, name: true } } } },
        schedule: { orderBy: { number: "asc" } },
        actions: {
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
          take: 15,
        },
      },
    }),
    db.payment.aggregate({
      where: { status: "verificado", paidAt: { gte: monthStart } },
      _sum: { amount: true },
    }),
    db.collectionAction.findMany({
      where: { result: "promesa", promiseStatus: { in: ["pendiente", "incumplida"] } },
      include: {
        client: { select: { id: true, firstName: true, lastName: true } },
        loan: { select: { id: true, code: true } },
        user: { select: { name: true } },
      },
      orderBy: { promiseDate: "asc" },
      take: 50,
    }),
    db.installment.findMany({
      where: {
        status: { in: ["pendiente", "parcial"] },
        dueDate: { gte: todayStart, lte: next7Days },
        loan: { status: { in: ["vigente", "en_mora"] } },
      },
      include: {
        loan: {
          include: { client: { select: { id: true, firstName: true, lastName: true, phone: true } } },
        },
      },
      orderBy: { dueDate: "asc" },
      take: 60,
    }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
  ]);

  let totalActiveBalance = 0;
  let overduePortfolio = 0;
  const bucketTotals: Record<string, { count: number; amount: number }> = {};
  for (const b of DELINQUENCY_BUCKETS) {
    if (b.id !== "al_dia") bucketTotals[b.id] = { count: 0, amount: 0 };
  }

  const allOverdueCases: OverdueCase[] = [];

  for (const loan of activeLoans) {
    const bal = outstanding(loan.schedule);
    totalActiveBalance += bal;
    if (loan.status !== "en_mora") continue;

    const dpd = daysPastDue(loan.schedule);
    const ovAmount = overdueAmount(loan.schedule);
    overduePortfolio += ovAmount;

    const bucket =
      DELINQUENCY_BUCKETS.find((b) => b.id !== "al_dia" && dpd >= b.min && dpd <= b.max) ??
      DELINQUENCY_BUCKETS[DELINQUENCY_BUCKETS.length - 1];

    if (bucketTotals[bucket.id]) {
      bucketTotals[bucket.id]!.count += 1;
      bucketTotals[bucket.id]!.amount += ovAmount;
    }

    const overdueInsts = loan.schedule.filter((i) => i.status !== "pagada" && i.dueDate < todayStart);
    const last = loan.actions[0] ?? null;
    const activeProm = loan.actions.find((a) => a.promiseStatus === "pendiente" && a.promiseDate);

    allOverdueCases.push({
      loanId: loan.id,
      loanCode: loan.code,
      clientId: loan.clientId,
      clientName: fullName(loan.client),
      clientDni: loan.client.dni,
      clientPhone: loan.client.phone,
      ownerId: loan.client.ownerId,
      ownerName: loan.client.owner?.name ?? null,
      daysPastDue: dpd,
      bucketId: bucket.id,
      overdueAmount: ovAmount,
      balance: bal,
      overdueInstallments: overdueInsts.map((i) => ({
        id: i.id,
        number: i.number,
        dueDate: i.dueDate.toISOString(),
        amount: i.amount,
        lateFee: i.lateFee,
        paidAmount: i.paidAmount,
      })),
      lastAction: last
        ? { type: last.type, result: last.result, createdAt: last.createdAt.toISOString() }
        : null,
      activePromise:
        activeProm && activeProm.promiseDate
          ? {
              promiseDate: activeProm.promiseDate.toISOString(),
              promiseAmount: activeProm.promiseAmount ?? ovAmount,
            }
          : null,
      actions: loan.actions.map((a) => ({
        id: a.id,
        type: a.type,
        result: a.result,
        promiseDate: a.promiseDate ? a.promiseDate.toISOString() : null,
        promiseAmount: a.promiseAmount,
        promiseStatus: a.promiseStatus,
        note: a.note,
        createdAt: a.createdAt.toISOString(),
        userName: a.user?.name ?? null,
      })),
    });
  }

  allOverdueCases.sort((a, b) => b.daysPastDue - a.daysPastDue || b.overdueAmount - a.overdueAmount);

  const filteredCases = allOverdueCases.filter((c) => {
    if (bucketFilter && c.bucketId !== bucketFilter) return false;
    if (ownerFilter && c.ownerId !== ownerFilter) return false;
    return true;
  });

  const promisesToday = pendingPromises.filter(
    (p) => p.promiseStatus === "pendiente" && p.promiseDate && p.promiseDate >= todayStart && p.promiseDate <= todayEnd,
  ).length;

  const promises: PromiseRow[] = pendingPromises
    .filter((p) => p.promiseDate)
    .map((p) => ({
      id: p.id,
      loanId: p.loanId,
      loanCode: p.loan.code,
      clientId: p.clientId,
      clientName: fullName(p.client),
      promiseDate: p.promiseDate!.toISOString(),
      promiseAmount: p.promiseAmount ?? 0,
      promiseStatus: p.promiseStatus ?? "pendiente",
      userName: p.user?.name ?? null,
    }));

  const upcoming: UpcomingInstallmentRow[] = upcomingInstallments.map((i) => ({
    id: i.id,
    loanId: i.loanId,
    loanCode: i.loan.code,
    clientId: i.loan.clientId,
    clientName: fullName(i.loan.client),
    clientPhone: i.loan.client.phone,
    number: i.number,
    dueDate: i.dueDate.toISOString(),
    amountDue: Math.max(0, i.amount + i.lateFee - i.paidAmount),
  }));

  const buckets = DELINQUENCY_BUCKETS.filter((b) => b.id !== "al_dia").map((b) => ({
    id: b.id,
    label: b.label,
    count: bucketTotals[b.id]?.count ?? 0,
    amount: bucketTotals[b.id]?.amount ?? 0,
  }));

  return (
    <CollectionsView
      kpis={{
        overduePortfolio,
        moraRate: totalActiveBalance > 0 ? overduePortfolio / totalActiveBalance : 0,
        promisesToday,
        recoveredMonth: monthPayments._sum.amount ?? 0,
      }}
      buckets={buckets}
      cases={filteredCases}
      promises={promises}
      upcoming={upcoming}
      users={users}
      filters={{ bucket: bucketFilter, ownerId: ownerFilter }}
      userRole={user.role}
    />
  );
}
