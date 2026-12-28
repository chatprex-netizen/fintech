import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { outstanding } from "@/lib/lending";
import { checkInternalRisk } from "@/lib/risk";
import { ClientDetail } from "@/components/crm/client-detail";

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const sessionUser = await requireUser();
  const { id } = await params;

  const [client, users] = await Promise.all([
    db.client.findUnique({
      where: { id },
      include: {
        loans: {
          include: {
            schedule: { orderBy: { number: "asc" } },
            payments: {
              include: { user: { select: { name: true } } },
              orderBy: { paidAt: "desc" },
            },
          },
          orderBy: { createdAt: "desc" },
        },
        actions: {
          include: {
            loan: { select: { code: true } },
            user: { select: { name: true } },
          },
          orderBy: { createdAt: "desc" },
        },
        documents: { orderBy: { createdAt: "asc" } },
        activities: {
          include: { user: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
        tasks: {
          include: { assignee: { select: { id: true, name: true } } },
          orderBy: [{ done: "asc" }, { createdAt: "desc" }],
        },
      },
    }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
  ]);

  if (!client) notFound();

  const riskSummary = await checkInternalRisk(client.dni, client.phone);

  const activeLoans = client.loans.filter((l) => ["vigente", "en_mora", "pendiente"].includes(l.status));
  const balance = activeLoans.reduce((s, l) => s + outstanding(l.schedule), 0);
  const allPayments = client.loans.flatMap((l) =>
    l.payments.map((p) => ({
      id: p.id,
      loanId: l.id,
      loanCode: l.code,
      amount: p.amount,
      method: p.method,
      reference: p.reference,
      paidAt: p.paidAt.toISOString(),
      userName: p.user?.name ?? null,
    })),
  );
  allPayments.sort((a, b) => +new Date(b.paidAt) - +new Date(a.paidAt));

  const totalPaid = allPayments.reduce((s, p) => s + p.amount, 0);

  // Puntualidad: cuotas pagadas a tiempo / cuotas vencidas o pagadas
  const now = new Date();
  const evaluable = client.loans
    .filter((l) => l.status !== "anulado" && l.status !== "pendiente")
    .flatMap((l) => l.schedule)
    .filter((i) => i.status === "pagada" || i.dueDate < now);
  const onTime = evaluable.filter((i) => i.status === "pagada" && (!i.paidAt || i.paidAt <= i.dueDate)).length;
  const punctuality = evaluable.length > 0 ? onTime / evaluable.length : null;

  return (
    <ClientDetail
      client={{
        id: client.id,
        code: client.code,
        firstName: client.firstName,
        lastName: client.lastName,
        dni: client.dni,
        phone: client.phone,
        email: client.email,
        address: client.address,
        district: client.district,
        employment: client.employment,
        monthlyIncome: client.monthlyIncome,
        workplace: client.workplace,
        workAddress: client.workAddress,
        workPhone: client.workPhone,
        creditLimit: client.creditLimit,
        chargeAdminFee: client.chargeAdminFee,
        chargeIgv: client.chargeIgv,
        riskLevel: client.riskLevel,
        status: client.status,
        tags: client.tags,
        ownerId: client.ownerId,
        disbursementBank: client.disbursementBank,
        disbursementAccount: client.disbursementAccount,
      }}
      kpis={{
        balance,
        totalPaid,
        loanCount: client.loans.length,
        punctuality,
      }}
      loans={client.loans.map((l) => {
        const nextInst = l.schedule.find((i) => i.status !== "pagada");
        return {
          id: l.id,
          code: l.code,
          principal: l.principal,
          totalAmount: l.totalAmount,
          installments: l.installments,
          frequency: l.frequency,
          status: l.status,
          balance: outstanding(l.schedule),
          paidCount: l.schedule.filter((i) => i.status === "pagada").length,
          nextDueDate: nextInst ? nextInst.dueDate.toISOString() : null,
          nextInstallmentNumber: nextInst ? nextInst.number : null,
          createdAt: l.createdAt.toISOString(),
        };
      })}
      payments={allPayments}
      actions={client.actions.map((a) => ({
        id: a.id,
        loanCode: a.loan.code,
        type: a.type,
        result: a.result,
        promiseDate: a.promiseDate ? a.promiseDate.toISOString() : null,
        promiseAmount: a.promiseAmount,
        promiseStatus: a.promiseStatus,
        note: a.note,
        createdAt: a.createdAt.toISOString(),
        userName: a.user?.name ?? null,
      }))}
      activities={client.activities.map((a) => ({
        id: a.id,
        type: a.type,
        description: a.description,
        createdAt: a.createdAt.toISOString(),
        user: a.user,
      }))}
      tasks={client.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        dueAt: t.dueAt ? t.dueAt.toISOString() : null,
        done: t.done,
        doneAt: t.doneAt ? t.doneAt.toISOString() : null,
        assignee: t.assignee,
      }))}
      documents={client.documents.map((d) => ({
        id: d.id,
        type: d.type,
        mimeType: d.mimeType,
        createdAt: d.createdAt.toISOString(),
      }))}
      users={users}
      userRole={sessionUser.role}
      riskSummary={riskSummary}
    />
  );
}
