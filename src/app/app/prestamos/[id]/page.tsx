import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fullName } from "@/lib/format";
import { daysPastDue, outstanding, refreshLoanStatus } from "@/lib/lending";
import { annualRate } from "@/lib/loan";
import { checkInternalRisk } from "@/lib/risk";
import { LoanDetail } from "@/components/loans/loan-detail";

export const dynamic = "force-dynamic";

export default async function LoanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const exists = await db.loan.findUnique({ where: { id }, select: { id: true } });
  if (!exists) notFound();

  await refreshLoanStatus(id);

  const loan = await db.loan.findUniqueOrThrow({
    where: { id },
    include: {
      client: { select: { id: true, code: true, firstName: true, lastName: true, dni: true, phone: true, disbursementBank: true, disbursementAccount: true } },
      supervisorApprovedBy: { select: { name: true } },
      schedule: { orderBy: { number: "asc" } },
      payments: {
        include: { user: { select: { name: true } } },
        orderBy: { paidAt: "desc" },
      },
    },
  });

  const totalInterest = loan.schedule.reduce((s, i) => s + i.interest, 0);
  const totalLateFee = loan.schedule.reduce((s, i) => s + i.lateFee, 0);
  const balance = outstanding(loan.schedule);
  const dpd = daysPastDue(loan.schedule);
  const nextInst = loan.schedule.find((i) => i.status !== "pagada");
  const suggestedPayment = nextInst ? Math.max(0, nextInst.amount + nextInst.lateFee - nextInst.paidAmount) : 0;
  const riskSummary = await checkInternalRisk(loan.client.dni, loan.client.phone);

  return (
    <LoanDetail
      loan={{
        id: loan.id,
        code: loan.code,
        status: loan.status,
        principal: loan.principal,
        monthlyRate: loan.monthlyRate,
        tea: annualRate(loan.monthlyRate),
        installments: loan.installments,
        frequency: loan.frequency,
        fee: loan.fee,
        igvRate: loan.igvRate,
        totalAmount: loan.totalAmount,
        startDate: loan.startDate.toISOString(),
        disbursedAt: loan.disbursedAt ? loan.disbursedAt.toISOString() : null,
        disbursementMethod: loan.disbursementMethod,
        disbursementBank: loan.disbursementBank,
        disbursementAccount: loan.disbursementAccount,
        disbursementReference: loan.disbursementReference,
        disbursementNote: loan.disbursementNote,
        requiresSupervisorApproval: loan.requiresSupervisorApproval,
        supervisorApprovedAt: loan.supervisorApprovedAt ? loan.supervisorApprovedAt.toISOString() : null,
        supervisorApprovedByName: loan.supervisorApprovedBy?.name ?? null,
        closedAt: loan.closedAt ? loan.closedAt.toISOString() : null,
        client: {
          id: loan.client.id,
          code: loan.client.code,
          name: fullName(loan.client),
          dni: loan.client.dni,
          disbursementBank: loan.client.disbursementBank,
          disbursementAccount: loan.client.disbursementAccount,
        },
      }}
      summary={{
        totalInterest,
        balance,
        totalLateFee,
        daysPastDue: dpd,
      }}
      schedule={loan.schedule.map((i) => ({
        id: i.id,
        number: i.number,
        dueDate: i.dueDate.toISOString(),
        principal: i.principal,
        interest: i.interest,
        amount: i.amount,
        lateFee: i.lateFee,
        paidAmount: i.paidAmount,
        status: i.status,
        paidAt: i.paidAt ? i.paidAt.toISOString() : null,
      }))}
      payments={loan.payments.map((p) => ({
        id: p.id,
        amount: p.amount,
        method: p.method,
        bank: p.bank,
        reference: p.reference,
        note: p.note,
        status: p.status,
        voucherDocumentId: p.voucherDocumentId,
        paidAt: p.paidAt.toISOString(),
        userName: p.user?.name ?? null,
      }))}
      suggestedPayment={suggestedPayment}
      userRole={user.role}
      riskSummary={riskSummary}
    />
  );
}
