import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getClientSession } from "@/lib/client-auth";
import { FREQUENCIES, INSTALLMENT_STATUS, LOAN_STATUS, PAYMENT_METHODS } from "@/lib/constants";
import { date, dateTime, daysBetween, fullName, money, percent, phone, startOfDay } from "@/lib/format";
import { refreshLoanStatus } from "@/lib/lending";
import { getSettings } from "@/lib/records";
import { PrintButton } from "@/components/loans/print-button";

export const dynamic = "force-dynamic";

export default async function LoanPaymentRecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [staff, clientSession] = await Promise.all([getSession(), getClientSession()]);
  if (!staff && !clientSession) redirect("/cuenta/login");

  const exists = await db.loan.findUnique({ where: { id }, select: { id: true } });
  if (!exists) notFound();

  await refreshLoanStatus(id);

  const loan = await db.loan.findUniqueOrThrow({
    where: { id },
    include: {
      client: true,
      schedule: { orderBy: { number: "asc" } },
      payments: {
        where: { status: "verificado" },
        orderBy: { paidAt: "asc" },
      },
    },
  });

  if (!staff && clientSession && loan.client.dni !== clientSession.dni) {
    notFound();
  }

  const settings = await getSettings();
  const companyName = settings.company_name || "Fintech";
  const companyRuc = settings.company_ruc || "";

  const now = startOfDay(new Date());
  const paidInstallments = loan.schedule.filter((i) => i.status === "pagada");
  const evaluable = loan.schedule.filter((i) => i.status === "pagada" || startOfDay(i.dueDate) < now);
  const onTimeCount = paidInstallments.filter(
    (i) => !i.paidAt || startOfDay(i.paidAt) <= startOfDay(i.dueDate),
  ).length;
  const latePaidCount = paidInstallments.length - onTimeCount;
  const overdueUnpaidCount = loan.schedule.filter(
    (i) => i.status !== "pagada" && startOfDay(i.dueDate) < now,
  ).length;
  const punctuality = evaluable.length > 0 ? onTimeCount / evaluable.length : null;

  const totalPaid = loan.payments.reduce((s, p) => s + p.amount, 0);
  const totalLateFee = loan.schedule.reduce((s, i) => s + i.lateFee, 0);
  const totalPending = loan.schedule.reduce(
    (s, i) => s + Math.max(0, i.amount + i.lateFee - i.paidAmount),
    0,
  );

  const rating =
    punctuality === null
      ? "Sin historial evaluable"
      : punctuality >= 0.9
        ? "Excelente"
        : punctuality >= 0.75
          ? "Bueno"
          : punctuality >= 0.5
            ? "Regular"
            : "Con atrasos frecuentes";

  return (
    <div className="min-h-screen bg-zinc-50 py-8 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl space-y-6 px-5">
        <div className="flex items-center justify-between print:hidden">
          <p className="text-[13px] text-zinc-500">Vista previa de reporte récord de pago</p>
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
              <h1 className="text-[18px] font-semibold text-zinc-900">Récord de pago</h1>
              <p className="num mt-0.5 text-[13.5px] font-medium text-zinc-700">{loan.code}</p>
              <p className="text-[12px] text-zinc-400">
                Emitido: {dateTime(new Date())} · {LOAN_STATUS[loan.status]?.label ?? loan.status}
              </p>
            </div>
          </div>

          {/* Titular */}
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

          {/* Resumen de récord */}
          <div className="grid gap-4 border-b border-zinc-100 py-5 text-[13.5px] sm:grid-cols-4">
            <div>
              <span className="block text-[12px] text-zinc-400">Calificación</span>
              <span className="font-semibold text-zinc-900">{rating}</span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Puntualidad</span>
              <span className="num font-semibold text-zinc-900">
                {punctuality !== null ? percent(punctuality, 0) : "—"}
              </span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Cuotas pagadas</span>
              <span className="num font-medium text-zinc-900">
                {paidInstallments.length} / {loan.installments} ({FREQUENCIES[loan.frequency]?.label ?? loan.frequency})
              </span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">A tiempo / Con atraso</span>
              <span className="num font-medium text-zinc-900">
                {onTimeCount} / {latePaidCount + overdueUnpaidCount}
              </span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Capital prestado</span>
              <span className="num font-medium text-zinc-900">{money(loan.principal)}</span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Total abonado</span>
              <span className="num font-semibold text-emerald-700">{money(totalPaid)}</span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Mora acumulada</span>
              <span className="num font-medium text-zinc-900">{money(totalLateFee)}</span>
            </div>
            <div>
              <span className="block text-[12px] text-zinc-400">Saldo pendiente</span>
              <span className="num font-semibold text-zinc-900">{money(totalPending)}</span>
            </div>
          </div>

          {/* Detalle por cuota */}
          <div className="pt-5">
            <h2 className="mb-3 text-[13.5px] font-semibold text-zinc-900">Comportamiento por cuota</h2>
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 font-normal">#</th>
                  <th className="py-2 font-normal">Vencimiento</th>
                  <th className="py-2 font-normal">Fecha pago</th>
                  <th className="py-2 font-normal">Cumplimiento</th>
                  <th className="py-2 text-right font-normal">Cuota</th>
                  <th className="py-2 text-right font-normal">Mora</th>
                  <th className="py-2 text-right font-normal">Pagado</th>
                  <th className="py-2 text-right font-normal">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {loan.schedule.map((inst) => {
                  const diff = inst.paidAt
                    ? daysBetween(inst.dueDate, inst.paidAt)
                    : startOfDay(inst.dueDate) < now
                      ? daysBetween(inst.dueDate, now)
                      : null;
                  const compliance =
                    inst.status === "pagada"
                      ? diff !== null && diff > 0
                        ? `+${diff} d atraso`
                        : "A tiempo"
                      : diff !== null && diff > 0
                        ? `${diff} d vencida`
                        : "Por vencer";
                  return (
                    <tr key={inst.id}>
                      <td className="num py-2 text-zinc-500">{inst.number}</td>
                      <td className="py-2">{date(inst.dueDate)}</td>
                      <td className="py-2 text-zinc-500">{inst.paidAt ? date(inst.paidAt) : "—"}</td>
                      <td className="py-2">{compliance}</td>
                      <td className="num py-2 text-right">{money(inst.amount)}</td>
                      <td className="num py-2 text-right">{inst.lateFee > 0 ? money(inst.lateFee) : "—"}</td>
                      <td className="num py-2 text-right font-medium text-emerald-700">
                        {inst.paidAmount > 0 ? money(inst.paidAmount) : "—"}
                      </td>
                      <td className="py-2 text-right">{INSTALLMENT_STATUS[inst.status]?.label ?? inst.status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Historial de abonos */}
          {loan.payments.length > 0 && (
            <div className="mt-6 border-t border-zinc-100 pt-5">
              <h2 className="mb-3 text-[13.5px] font-semibold text-zinc-900">Detalle de abonos verificados</h2>
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500">
                    <th className="py-2 font-normal">Fecha</th>
                    <th className="py-2 font-normal">Método</th>
                    <th className="py-2 font-normal">Referencia</th>
                    <th className="py-2 text-right font-normal">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loan.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2">{dateTime(p.paidAt)}</td>
                      <td className="py-2">{PAYMENT_METHODS[p.method] ?? p.method}</td>
                      <td className="num py-2 text-zinc-500">{p.reference ?? "—"}</td>
                      <td className="num py-2 text-right font-medium text-emerald-700">{money(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
