import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getClientSession } from "@/lib/client-auth";
import { FREQUENCIES, INSTALLMENT_STATUS, LOAN_STATUS, PAYMENT_METHODS } from "@/lib/constants";
import { date, dateTime, fullName, money, percent, phone } from "@/lib/format";
import { annualRate } from "@/lib/loan";
import { getSettings } from "@/lib/records";
import { PrintButton } from "@/components/loans/print-button";

export const dynamic = "force-dynamic";

export default async function LoanSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [staff, clientSession] = await Promise.all([getSession(), getClientSession()]);
  if (!staff && !clientSession) redirect("/cuenta/login");

  const loan = await db.loan.findUnique({
    where: { id },
    include: {
      client: true,
      schedule: { orderBy: { number: "asc" } },
    },
  });
  if (!loan) notFound();

  if (!staff && clientSession && loan.client.dni !== clientSession.dni) {
    notFound();
  }

  const settings = await getSettings();
  const companyName = settings.company_name || "Prestia";
  const companyRuc = settings.company_ruc || "";
  const totalInterest = loan.schedule.reduce((s, r) => s + r.interest, 0);
  const igvTotal = Math.round((totalInterest + loan.fee) * loan.igvRate * 100) / 100;

  return (
    <div className="min-h-screen bg-zinc-50 py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl space-y-6 px-5">
        <div className="flex items-center justify-between print:hidden">
          <p className="text-[13px] text-zinc-500">Vista previa de hoja resumen</p>
          <PrintButton />
        </div>

        <div className="rounded-xl bg-white p-8 print:p-0">
          {/* Encabezado */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-[13px] font-semibold text-white">
                  p
                </span>
                <span className="text-[17px] font-semibold tracking-tight text-zinc-900">
                  {companyName}
                </span>
              </div>
              {companyRuc && <p className="mt-1 text-[12.5px] text-zinc-500">RUC {companyRuc}</p>}
            </div>
            <div className="text-right">
              <h1 className="text-[18px] font-semibold text-zinc-900">Hoja resumen de crédito</h1>
              <p className="num mt-0.5 text-[13.5px] font-medium text-zinc-700">{loan.code}</p>
              <p className="text-[12px] text-zinc-400">
                Estado: {LOAN_STATUS[loan.status]?.label ?? loan.status}
              </p>
            </div>
          </div>

          {/* Datos del titular */}
          <div className="grid gap-4 border-b border-zinc-100 py-5 text-[13.5px] sm:grid-cols-3">
            <div>
              <span className="block text-[12px] text-zinc-400">Titular</span>
              <span className="font-medium text-zinc-900">{fullName(loan.client)}</span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">DNI</span>
              <span className="num font-medium text-zinc-900">{loan.client.dni}</span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Celular</span>
              <span className="num font-medium text-zinc-900">{phone(loan.client.phone)}</span>
            </div>
          </div>

          {/* Condiciones */}
          <div className="grid gap-4 border-b border-zinc-100 py-5 text-[13.5px] sm:grid-cols-3">
            <div>
              <span className="block text-[12px] text-zinc-400">Capital prestado</span>
              <span className="num font-semibold text-zinc-900">{money(loan.principal)}</span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Modalidad y cuotas</span>
              <span className="font-medium text-zinc-900">
                {FREQUENCIES[loan.frequency]?.label ?? loan.frequency} · {loan.installments} cuota(s)
              </span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Tasa / TEA</span>
              <span className="num font-medium text-zinc-900">
                {percent(loan.monthlyRate, 2)} · TEA {percent(annualRate(loan.monthlyRate), 2)}
              </span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Interés compensatorio</span>
              <span className="num font-medium text-zinc-900">{money(totalInterest)}</span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">
                Gastos administrativos + IGV ({Math.round(loan.igvRate * 100)} %)
              </span>
              <span className="num font-medium text-zinc-900">
                {money(loan.fee)} + {money(igvTotal)}
              </span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Total a pagar</span>
              <span className="num font-semibold text-accent-700">{money(loan.totalAmount)}</span>
            </div>
          </div>

          {/* Datos del desembolso si aplica */}
          {loan.disbursedAt && (
            <div className="grid gap-4 border-b border-zinc-100 py-5 text-[13px] sm:grid-cols-4">
              <div>
                <span className="block text-[12px] text-zinc-400">Fecha de desembolso</span>
                <span className="font-medium text-zinc-900">{dateTime(loan.disbursedAt)}</span>
              </div>
              <div>
                <span className="block text-[12px] text-zinc-400">Medio / Banco</span>
                <span className="font-medium text-zinc-900">
                  {loan.disbursementMethod ? PAYMENT_METHODS[loan.disbursementMethod] ?? loan.disbursementMethod : "—"}{" "}
                  {loan.disbursementBank ? `· ${loan.disbursementBank}` : ""}
                </span>
              </div>
              <div>
                <span className="block text-[12px] text-zinc-400">Cuenta / Celular</span>
                <span className="num font-medium text-zinc-900">{loan.disbursementAccount ?? "—"}</span>
              </div>
              <div>
                <span className="block text-[12px] text-zinc-400">N.º de operación</span>
                <span className="num font-medium text-zinc-900">{loan.disbursementReference ?? "—"}</span>
              </div>
            </div>
          )}

          {/* Cronograma */}
          <div className="pt-5">
            <h2 className="mb-3 text-[14px] font-semibold text-zinc-900">Cronograma de pagos</h2>
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-zinc-100 text-[12px] text-zinc-500">
                  <th className="py-2 font-normal">#</th>
                  <th className="py-2 font-normal">Vencimiento</th>
                  <th className="py-2 font-normal">Capital</th>
                  <th className="py-2 font-normal">Interés</th>
                  <th className="py-2 font-normal">Gastos + IGV</th>
                  <th className="py-2 font-normal">Cuota</th>
                  <th className="py-2 font-normal">Pagado</th>
                  <th className="py-2 font-normal">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {loan.schedule.map((r) => (
                  <tr key={r.id}>
                    <td className="num py-2.5 text-zinc-500">{r.number}</td>
                    <td className="py-2.5 text-zinc-700">{date(r.dueDate)}</td>
                    <td className="num py-2.5">{money(r.principal)}</td>
                    <td className="num py-2.5">{money(r.interest)}</td>
                    <td className="num py-2.5 text-zinc-500">{money(Math.max(0, r.amount - r.principal - r.interest))}</td>
                    <td className="num py-2.5 font-medium text-zinc-900">{money(r.amount + r.lateFee)}</td>
                    <td className="num py-2.5">{money(r.paidAmount)}</td>
                    <td className="py-2.5 text-zinc-600">{INSTALLMENT_STATUS[r.status]?.label ?? r.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-6 text-[11.5px] text-zinc-400">
            Documento informativo emitido por {companyName}. Puedes realizar pagos anticipados totales o parciales sin penalidad (Ley N.º 29571).
          </p>
        </div>
      </div>
    </div>
  );
}
