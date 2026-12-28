import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fullName } from "@/lib/format";
import { outstanding } from "@/lib/lending";
import { LENDING_DEFAULTS } from "@/lib/loan";
import { getSetting } from "@/lib/records";
import { LoansView, type LoanRow } from "@/components/loans/loans-view";

export const dynamic = "force-dynamic";

export default async function PrestamosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");

  const status = str("status");
  const q = str("q").trim();
  const page = Math.max(1, Number(str("page") || 1));
  const pageSize = 25;
  const initialNewOpen = str("nuevo") === "1";
  const initialClientId = str("clientId");

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (q) {
    where.OR = [
      { code: { contains: q } },
      { client: { firstName: { contains: q } } },
      { client: { lastName: { contains: q } } },
      { client: { dni: { contains: q } } },
    ];
  }

  const [rawLoans, total, grouped, clients, defaultRateStr, defaultFeeStr, defaultIgvStr] = await Promise.all([
    db.loan.findMany({
      where,
      include: {
        client: { select: { id: true, firstName: true, lastName: true, dni: true } },
        schedule: { orderBy: { number: "asc" } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.loan.count({ where }),
    db.loan.groupBy({ by: ["status"], _count: { _all: true } }),
    db.client.findMany({
      select: {
        id: true,
        code: true,
        firstName: true,
        lastName: true,
        dni: true,
        chargeAdminFee: true,
        chargeIgv: true,
      },
      orderBy: { firstName: "asc" },
    }),
    getSetting("monthly_rate", String(LENDING_DEFAULTS.monthlyRate)),
    getSetting("disbursement_fee", String(LENDING_DEFAULTS.adminFee)),
    getSetting("igv_rate", String(LENDING_DEFAULTS.igvRate)),
  ]);

  const statusCounts: Record<string, number> = {};
  for (const g of grouped) statusCounts[g.status] = g._count._all;

  const loans: LoanRow[] = rawLoans.map((l) => {
    const nextInst = l.schedule.find((i) => i.status !== "pagada");
    return {
      id: l.id,
      code: l.code,
      clientId: l.clientId,
      clientName: fullName(l.client),
      clientDni: l.client.dni,
      principal: l.principal,
      installments: l.installments,
      frequency: l.frequency,
      balance: outstanding(l.schedule),
      nextDueDate: nextInst ? nextInst.dueDate.toISOString() : null,
      nextAmount: nextInst ? nextInst.amount + nextInst.lateFee - nextInst.paidAmount : null,
      status: l.status,
    };
  });

  const defaultMonthlyRate = Number(defaultRateStr);
  const defaultFee = Number(defaultFeeStr);
  const defaultIgvRate = Number(defaultIgvStr);

  return (
    <LoansView
      loans={loans}
      total={total}
      page={page}
      pageSize={pageSize}
      statusCounts={statusCounts}
      filters={{ status, q }}
      clients={clients}
      defaultMonthlyRate={Number.isFinite(defaultMonthlyRate) ? defaultMonthlyRate : LENDING_DEFAULTS.monthlyRate}
      defaultFee={Number.isFinite(defaultFee) ? defaultFee : LENDING_DEFAULTS.adminFee}
      defaultIgvRate={Number.isFinite(defaultIgvRate) ? defaultIgvRate : LENDING_DEFAULTS.igvRate}
      initialNewOpen={initialNewOpen}
      initialClientId={initialClientId}
    />
  );
}
