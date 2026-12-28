import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { fullName, startOfDay } from "@/lib/format";
import { can } from "@/lib/permissions";
import { PaymentsView } from "@/components/payments/payments-view";

export const dynamic = "force-dynamic";

export default async function PagosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requirePermission("payments:read");
  const sp = await searchParams;

  const status = sp.status ?? "pendiente_verificacion";
  const q = sp.q?.trim() ?? "";
  const page = Math.max(1, Number(sp.page || 1));
  const pageSize = 25;

  const where: Record<string, unknown> = {};
  if (status && status !== "todos") where.status = status;
  if (q) {
    where.OR = [
      { reference: { contains: q } },
      { loan: { code: { contains: q } } },
      { loan: { client: { firstName: { contains: q } } } },
      { loan: { client: { lastName: { contains: q } } } },
      { loan: { client: { dni: { contains: q } } } },
    ];
  }

  const today = startOfDay(new Date());
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);

  const [payments, total, grouped, pendingAgg, todayAgg, monthAgg] = await Promise.all([
    db.payment.findMany({
      where,
      include: {
        loan: {
          select: {
            id: true,
            code: true,
            client: { select: { id: true, firstName: true, lastName: true, dni: true } },
          },
        },
        user: { select: { name: true } },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.payment.count({ where }),
    db.payment.groupBy({ by: ["status"], _count: { id: true } }),
    db.payment.aggregate({ where: { status: "pendiente_verificacion" }, _sum: { amount: true }, _count: { id: true } }),
    db.payment.aggregate({ where: { status: "verificado", verifiedAt: { gte: today } }, _sum: { amount: true } }),
    db.payment.aggregate({ where: { status: "verificado", paidAt: { gte: monthStart } }, _sum: { amount: true } }),
  ]);

  const counts: Record<string, number> = {};
  for (const g of grouped) counts[g.status] = g._count.id;

  return (
    <PaymentsView
      payments={payments.map((p) => ({
        id: p.id,
        loanId: p.loan.id,
        loanCode: p.loan.code,
        clientId: p.loan.client.id,
        clientName: fullName(p.loan.client),
        clientDni: p.loan.client.dni,
        amount: p.amount,
        method: p.method,
        bank: p.bank,
        reference: p.reference,
        note: p.note,
        status: p.status,
        voucherDocumentId: p.voucherDocumentId,
        aiData: p.aiData,
        rejectionReason: p.rejectionReason,
        paidAt: p.paidAt.toISOString(),
        createdAt: p.createdAt.toISOString(),
        userName: p.user?.name ?? null,
      }))}
      total={total}
      page={page}
      pageSize={pageSize}
      counts={counts}
      kpis={{
        pendingCount: pendingAgg._count.id,
        pendingAmount: pendingAgg._sum.amount ?? 0,
        verifiedTodayAmount: todayAgg._sum.amount ?? 0,
        verifiedMonthAmount: monthAgg._sum.amount ?? 0,
        rejectedCount: counts.rechazado ?? 0,
      }}
      filters={{ status, q }}
      canVerify={can(user.role, "payments:verify")}
    />
  );
}
