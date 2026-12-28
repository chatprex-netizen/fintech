"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, Award, Ban, Calculator, CheckCircle2, Coins, FileText, Pencil, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { DISBURSEMENT_BANKS, FREQUENCIES, INSTALLMENT_STATUS, LOAN_STATUS, PAYMENT_METHODS, PAYMENT_STATUS, RISK_SEVERITIES, type Tone } from "@/lib/constants";
import type { InternalRiskSummary } from "@/lib/risk";
import { can } from "@/lib/permissions";
import { date, dateTime, daysBetween, money, percent, startOfDay } from "@/lib/format";
import { isSinglePayment } from "@/lib/loan";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, DescriptionList, EmptyState, Progress, Stat } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { PaymentModal } from "./payment-modal";
import { SettleModal } from "./settle-modal";

export type LoanDetailData = {
  id: string;
  code: string;
  status: string;
  principal: number;
  monthlyRate: number;
  tea: number;
  installments: number;
  frequency: string;
  fee: number;
  igvRate: number;
  totalAmount: number;
  startDate: string;
  disbursedAt: string | null;
  disbursementMethod: string | null;
  disbursementBank: string | null;
  disbursementAccount: string | null;
  disbursementReference: string | null;
  disbursementNote: string | null;
  requiresSupervisorApproval: boolean;
  supervisorApprovedAt: string | null;
  supervisorApprovedByName: string | null;
  closedAt: string | null;
  client: {
    id: string;
    code: string;
    name: string;
    dni: string;
    disbursementBank: string | null;
    disbursementAccount: string | null;
  };
};

type InstallmentRow = {
  id: string;
  number: number;
  dueDate: string;
  principal: number;
  interest: number;
  amount: number;
  lateFee: number;
  paidAmount: number;
  status: string;
  paidAt: string | null;
};

type PaymentRow = {
  id: string;
  amount: number;
  method: string;
  bank: string | null;
  reference: string | null;
  note: string | null;
  status: string;
  voucherDocumentId: string | null;
  paidAt: string;
  userName: string | null;
};

export function LoanDetail({
  loan,
  summary,
  schedule,
  payments,
  suggestedPayment,
  userRole,
  riskSummary,
}: {
  loan: LoanDetailData;
  summary: {
    totalInterest: number;
    balance: number;
    totalLateFee: number;
    daysPastDue: number;
  };
  schedule: InstallmentRow[];
  payments: PaymentRow[];
  suggestedPayment: number;
  userRole: string;
  riskSummary: InternalRiskSummary;
}) {
  const router = useRouter();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [disburseOpen, setDisburseOpen] = useState(false);
  const [confirmDisburseStep, setConfirmDisburseStep] = useState(false);
  const [authorizeOpen, setAuthorizeOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editPrincipal, setEditPrincipal] = useState(String(loan.principal));
  const [editFrequency, setEditFrequency] = useState(loan.frequency);
  const [editInstallments, setEditInstallments] = useState(String(loan.installments));
  const [editMonthlyRate, setEditMonthlyRate] = useState((loan.monthlyRate * 100).toFixed(2));
  const [editFee, setEditFee] = useState(String(loan.fee));
  const [editIgvPct, setEditIgvPct] = useState(String(Math.round(loan.igvRate * 100)));
  const [editStartDate, setEditStartDate] = useState(loan.startDate.slice(0, 10));
  const [disbMethod, setDisbMethod] = useState(
    loan.client.disbursementBank === "Yape"
      ? "yape"
      : loan.client.disbursementBank === "Plin"
        ? "plin"
        : "transferencia",
  );
  const [disbBank, setDisbBank] = useState<string>(loan.client.disbursementBank || "BCP");
  const [disbAccount, setDisbAccount] = useState(loan.client.disbursementAccount || "");
  const [disbRef, setDisbRef] = useState("");
  const [disbNote, setDisbNote] = useState("");

  const st = LOAN_STATUS[loan.status] ?? { label: loan.status, tone: "neutral" as Tone };
  const canDisburse = can(userRole, "loans:disburse");
  const canCancel = can(userRole, "loans:cancel");
  const canEditLoan = ["admin", "supervisor", "analista"].includes(userRole) && loan.status === "pendiente";
  const isAdmin = userRole === "admin";
  const isSupervisorOrAdmin = userRole === "admin" || userRole === "supervisor";
  const blockedByRisk = loan.requiresSupervisorApproval && !loan.supervisorApprovedAt;
  const canPay = can(userRole, "payments:register") && ["vigente", "en_mora"].includes(loan.status);
  const isInstallmentLoan = !isSinglePayment(loan.frequency) && loan.installments > 1;
  const nextInst = schedule.find((i) => i.status !== "pagada") ?? null;

  // Cálculo del reporte récord de pago
  const todayDay = startOfDay(new Date());
  const paidInstallments = schedule.filter((i) => i.status === "pagada");
  const evaluableInstallments = schedule.filter((i) => i.status === "pagada" || startOfDay(new Date(i.dueDate)) < todayDay);
  const onTimeCount = paidInstallments.filter(
    (i) => !i.paidAt || startOfDay(new Date(i.paidAt)) <= startOfDay(new Date(i.dueDate)),
  ).length;
  const latePaidCount = paidInstallments.length - onTimeCount;
  const overdueUnpaidCount = schedule.filter(
    (i) => i.status !== "pagada" && startOfDay(new Date(i.dueDate)) < todayDay,
  ).length;
  const punctuality = evaluableInstallments.length > 0 ? onTimeCount / evaluableInstallments.length : null;
  const totalPaid = payments
    .filter((p) => p.status === "verificado")
    .reduce((s, p) => s + p.amount, 0);
  const progressPct = loan.installments > 0 ? Math.round((paidInstallments.length / loan.installments) * 100) : 0;
  const recordRating =
    punctuality === null
      ? { label: "Sin historial evaluable", tone: "neutral" as Tone }
      : punctuality >= 0.9
        ? { label: "Excelente", tone: "success" as Tone }
        : punctuality >= 0.75
          ? { label: "Bueno", tone: "info" as Tone }
          : punctuality >= 0.5
            ? { label: "Regular", tone: "warning" as Tone }
            : { label: "Con atrasos frecuentes", tone: "danger" as Tone };

  async function authorizeDisbursement() {
    setLoading(true);
    try {
      await api(`/api/loans/${loan.id}/authorize`, { method: "POST" });
      toast("Desembolso autorizado por supervisor");
      setAuthorizeOpen(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo autorizar", "error");
    } finally {
      setLoading(false);
    }
  }

  async function disburse(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmDisburseStep) {
      setConfirmDisburseStep(true);
      return;
    }
    setLoading(true);
    try {
      await api(`/api/loans/${loan.id}/disburse`, {
        method: "POST",
        json: {
          method: disbMethod,
          bank: disbBank,
          account: disbAccount,
          reference: disbRef,
          note: disbNote || undefined,
        },
      });
      toast("Préstamo desembolsado");
      setDisburseOpen(false);
      setConfirmDisburseStep(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al desembolsar", "error");
    } finally {
      setLoading(false);
    }
  }

  async function cancelLoan() {
    setLoading(true);
    try {
      await api(`/api/loans/${loan.id}/cancel`, { method: "POST" });
      toast("Préstamo anulado");
      setCancelOpen(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al anular", "error");
    } finally {
      setLoading(false);
    }
  }

  async function saveLoanEdit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      await api(`/api/loans/${loan.id}`, {
        method: "PATCH",
        json: {
          principal: Number(editPrincipal),
          frequency: editFrequency,
          installments: Number(editInstallments),
          monthlyRate: (Number(editMonthlyRate) || 0) / 100,
          fee: Math.max(0, Number(editFee) || 0),
          igvRate: Math.max(0, (Number(editIgvPct) || 0) / 100),
          startDate: editStartDate || undefined,
        },
      });
      toast("Préstamo actualizado y cronograma recalculado");
      setEditOpen(false);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al editar préstamo", "error");
    } finally {
      setLoading(false);
    }
  }

  async function deleteLoan() {
    setLoading(true);
    try {
      await api(`/api/loans/${loan.id}`, { method: "DELETE" });
      toast("Préstamo eliminado");
      setDeleteOpen(false);
      router.push("/app/prestamos");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al eliminar préstamo", "error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {(riskSummary.hasRisk || loan.requiresSupervisorApproval) && (
        <div className="rounded-xl bg-rose-50 p-4 text-[13.5px] text-rose-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Alerta de Central de Riesgos Interna
              {riskSummary.highestSeverity && (
                <Badge tone={RISK_SEVERITIES[riskSummary.highestSeverity]?.tone ?? "danger"}>
                  {RISK_SEVERITIES[riskSummary.highestSeverity]?.label ?? riskSummary.highestSeverity}
                </Badge>
              )}
            </div>
            {loan.supervisorApprovedAt ? (
              <Badge tone="success">
                Autorizado por {loan.supervisorApprovedByName ?? "Supervisor"} ({dateTime(loan.supervisorApprovedAt)})
              </Badge>
            ) : (
              <Badge tone="danger">Requiere autorización de supervisor para desembolsar</Badge>
            )}
          </div>
          {riskSummary.alerts.length > 0 && (
            <ul className="mt-2 space-y-1 text-[12.5px] text-rose-800">
              {riskSummary.alerts.map((a) => (
                <li key={a.id}>
                  • <strong>{a.reason}</strong>
                  {a.notes ? ` — ${a.notes}` : ""} ({dateTime(a.createdAt)})
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="space-y-4">
        <Link href="/app/prestamos" className="inline-flex items-center gap-1.5 text-[13px] text-zinc-500 hover:text-zinc-900">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          Volver a préstamos
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="num text-[22px] font-semibold tracking-tight text-zinc-900">{loan.code}</h1>
              <Badge tone={st.tone} dot>
                {st.label}
              </Badge>
            </div>
            <p className="mt-1 text-[13.5px] text-zinc-500">
              Cliente:{" "}
              <Link href={`/app/clientes/${loan.client.id}`} className="font-medium text-zinc-800 hover:text-accent-700">
                {loan.client.name}
              </Link>{" "}
              · DNI <span className="num">{loan.client.dni}</span> ({loan.client.code})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/prestamos/${loan.id}/resumen`} target="_blank">
              <Button variant="secondary">
                <FileText className="h-4 w-4" strokeWidth={1.75} />
                Hoja resumen / PDF
              </Button>
            </Link>
            <Link href={`/prestamos/${loan.id}/record`} target="_blank">
              <Button variant="secondary">
                <Award className="h-4 w-4" strokeWidth={1.75} />
                Récord de pago / PDF
              </Button>
            </Link>
            {loan.status === "pendiente" && (canEditLoan || canCancel || canDisburse || isSupervisorOrAdmin) && (
              <>
                {canEditLoan && (
                  <Button variant="secondary" loading={loading} onClick={() => setEditOpen(true)}>
                    <Pencil className="h-4 w-4" strokeWidth={1.75} />
                    Editar
                  </Button>
                )}
                {canCancel && (
                  <Button variant="danger" loading={loading} onClick={() => setCancelOpen(true)}>
                    <Ban className="h-4 w-4" strokeWidth={1.75} />
                    Anular
                  </Button>
                )}
                {blockedByRisk && isSupervisorOrAdmin && (
                  <Button variant="secondary" loading={loading} onClick={() => setAuthorizeOpen(true)}>
                    <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                    Autorizar desembolso (Supervisor)
                  </Button>
                )}
                {canDisburse && (
                  <Button
                    loading={loading}
                    disabled={blockedByRisk}
                    onClick={() => {
                      setConfirmDisburseStep(false);
                      setDisburseOpen(true);
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                    Desembolsar
                  </Button>
                )}
              </>
            )}

            {canPay && (
              <>
                {isInstallmentLoan && (
                  <Button variant="secondary" onClick={() => setSettleOpen(true)}>
                    <Calculator className="h-4 w-4" strokeWidth={1.75} />
                    Cancelación total
                  </Button>
                )}
                <Button onClick={() => setPayOpen(true)}>
                  <Coins className="h-4 w-4" strokeWidth={1.75} />
                  Registrar pago
                </Button>
              </>
            )}

            {isAdmin && (
              <Button variant="danger" loading={loading} onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                Eliminar
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Capital" value={money(loan.principal)} />
        <Stat label="Interés total" value={money(summary.totalInterest)} />
        <Stat label="Saldo pendiente" value={money(summary.balance)} />
        <Stat label="Mora acumulada" value={money(summary.totalLateFee)} />
        <Stat
          label="Días de atraso"
          value={summary.daysPastDue > 0 ? `${summary.daysPastDue} días` : "Al día"}
          hint={summary.daysPastDue > 0 ? "Respecto a cuota vencida" : undefined}
        />
      </div>

      {/* Condiciones */}
      <Card>
        <CardHeader title="Condiciones del crédito" />
        <DescriptionList
          cols={3}
          items={[
            { label: "Frecuencia", value: FREQUENCIES[loan.frequency]?.label ?? loan.frequency },
            { label: "TEM / TEA", value: <span className="num">{percent(loan.monthlyRate, 2)} / {percent(loan.tea, 2)}</span> },
            { label: "Gastos administrativos / IGV", value: <span className="num">{money(loan.fee)} · {percent(loan.igvRate, 0)}</span> },
            { label: "Fecha de inicio", value: date(loan.startDate) },
            { label: "Desembolsado", value: dateTime(loan.disbursedAt) },
            { label: "Total cronograma", value: <span className="num font-medium">{money(loan.totalAmount)}</span> },
          ]}
        />
        {loan.disbursedAt && (loan.disbursementBank || loan.disbursementMethod || loan.disbursementReference) && (
          <div className="mt-5 border-t border-zinc-100 pt-5">
            <h4 className="mb-3 text-[13px] font-medium text-zinc-700">Datos del desembolso</h4>
            <DescriptionList
              cols={3}
              items={[
                {
                  label: "Medio",
                  value: loan.disbursementMethod ? (PAYMENT_METHODS[loan.disbursementMethod] ?? loan.disbursementMethod) : "—",
                },
                { label: "Banco / Billetera", value: loan.disbursementBank ?? "—" },
                { label: "Cuenta / CCI / Celular", value: <span className="num">{loan.disbursementAccount ?? "—"}</span> },
                { label: "N.º de operación", value: <span className="num font-medium">{loan.disbursementReference ?? "—"}</span> },
                { label: "Nota", value: loan.disbursementNote ?? "—" },
              ]}
            />
          </div>
        )}
      </Card>

      {/* Cronograma */}
      <Card padded={false}>
        <div className="px-5 pt-5">
          <CardHeader title="Cronograma de pagos" description={`${loan.installments} cuotas`} />
        </div>
        <Table>
          <THead>
            <Th>#</Th>
            <Th>Vencimiento</Th>
            <Th>Capital</Th>
            <Th>Interés</Th>
            <Th>Cuota</Th>
            <Th>Mora</Th>
            <Th>Pagado</Th>
            <Th>Estado</Th>
          </THead>
          <TBody>
            {schedule.map((inst) => {
              const ist = INSTALLMENT_STATUS[inst.status] ?? { label: inst.status, tone: "neutral" as Tone };
              return (
                <Tr key={inst.id}>
                  <Td className="num text-zinc-500">{inst.number}</Td>
                  <Td className="text-zinc-700">{date(inst.dueDate)}</Td>
                  <Td className="num">{money(inst.principal)}</Td>
                  <Td className="num">{money(inst.interest)}</Td>
                  <Td className="num font-medium">{money(inst.amount)}</Td>
                  <Td className="num text-red-600">{inst.lateFee > 0 ? money(inst.lateFee) : "—"}</Td>
                  <Td className="num text-emerald-700">{inst.paidAmount > 0 ? money(inst.paidAmount) : "—"}</Td>
                  <Td>
                    <Badge tone={ist.tone} dot>
                      {ist.label}
                    </Badge>
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      </Card>

      {/* Pagos */}
      <Card padded={false}>
        <div className="px-5 pt-5">
          <CardHeader title="Pagos registrados" />
        </div>
        {payments.length === 0 ? (
          <EmptyState title="Sin pagos registrados" description="Los abonos aplicados a este préstamo aparecerán aquí." />
        ) : (
          <Table>
            <THead>
              <Th>Fecha</Th>
              <Th>Monto</Th>
              <Th>Método</Th>
              <Th>Referencia</Th>
              <Th>Estado</Th>
              <Th>Nota</Th>
              <Th>Registrado por</Th>
            </THead>
            <TBody>
              {payments.map((p) => {
                const pst = PAYMENT_STATUS[p.status] ?? { label: p.status, tone: "neutral" as Tone };
                return (
                  <Tr key={p.id}>
                    <Td className="text-zinc-500">{dateTime(p.paidAt)}</Td>
                    <Td className="num font-medium text-emerald-700">{money(p.amount)}</Td>
                    <Td>
                      {PAYMENT_METHODS[p.method] ?? p.method}
                      {p.bank ? ` · ${p.bank}` : ""}
                    </Td>
                    <Td className="num text-zinc-500">{p.reference ?? "—"}</Td>
                    <Td>
                      <div className="flex items-center gap-2">
                        <Badge tone={pst.tone} dot>
                          {pst.label}
                        </Badge>
                        {p.voucherDocumentId && (
                          <a
                            href={`/api/files/${p.voucherDocumentId}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[12px] text-accent-700 hover:underline"
                          >
                            Voucher
                          </a>
                        )}
                      </div>
                    </Td>
                    <Td className="text-zinc-600">{p.note ?? "—"}</Td>
                    <Td className="text-zinc-500">{p.userName ?? (p.status === "pendiente_verificacion" ? "Titular" : "Sistema")}</Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      {/* Récord de pago */}
      <Card>
        <CardHeader
          title="Récord de pago"
          description="Comportamiento de cumplimiento y puntualidad de cuotas en este préstamo."
          action={
            <div className="flex items-center gap-2">
              <Badge tone={recordRating.tone} dot>
                {recordRating.label}
              </Badge>
              <Link href={`/prestamos/${loan.id}/record`} target="_blank">
                <Button size="sm" variant="secondary">
                  Imprimir / PDF
                </Button>
              </Link>
            </div>
          }
        />
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-xl bg-zinc-50 p-3.5">
            <div className="text-[12px] text-zinc-500">Avance de cuotas</div>
            <div className="num mt-1 text-[17px] font-semibold text-zinc-900">
              {paidInstallments.length} / {loan.installments}
            </div>
            <div className="mt-2">
              <Progress value={progressPct} tone={overdueUnpaidCount > 0 ? "danger" : "accent"} />
            </div>
          </div>
          <div className="rounded-xl bg-zinc-50 p-3.5">
            <div className="text-[12px] text-zinc-500">Puntualidad</div>
            <div className="num mt-1 text-[17px] font-semibold text-zinc-900">
              {punctuality !== null ? percent(punctuality, 0) : "—"}
            </div>
            <div className="mt-1 text-[12px] text-zinc-500">
              {onTimeCount} a tiempo · {latePaidCount + overdueUnpaidCount} con atraso
            </div>
          </div>
          <div className="rounded-xl bg-zinc-50 p-3.5">
            <div className="text-[12px] text-zinc-500">Total abonado</div>
            <div className="num mt-1 text-[17px] font-semibold text-emerald-700">{money(totalPaid)}</div>
            <div className="mt-1 text-[12px] text-zinc-500">
              {payments.filter((p) => p.status === "verificado").length} abono(s) verificado(s)
            </div>
          </div>
          <div className="rounded-xl bg-zinc-50 p-3.5">
            <div className="text-[12px] text-zinc-500">Próximo vencimiento</div>
            <div className="mt-1 text-[15px] font-semibold text-zinc-900">
              {nextInst ? date(nextInst.dueDate) : "Liquidado"}
            </div>
            <div className="mt-1 text-[12px] text-zinc-500">
              {nextInst ? `Cuota #${nextInst.number} · ${money(Math.max(0, nextInst.amount + nextInst.lateFee - nextInst.paidAmount))}` : "Sin cuotas pendientes"}
            </div>
          </div>
        </div>
        {schedule.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {schedule.map((inst) => {
              const diff = inst.paidAt
                ? daysBetween(new Date(inst.dueDate), new Date(inst.paidAt))
                : startOfDay(new Date(inst.dueDate)) < todayDay
                  ? daysBetween(new Date(inst.dueDate), todayDay)
                  : null;
              const pillTone =
                inst.status === "pagada"
                  ? diff !== null && diff > 0
                    ? "bg-amber-50 text-amber-800"
                    : "bg-emerald-50 text-emerald-700"
                  : diff !== null && diff > 0
                    ? "bg-red-50 text-red-700"
                    : "bg-zinc-100 text-zinc-600";
              const label =
                inst.status === "pagada"
                  ? diff !== null && diff > 0
                    ? `#${inst.number} +${diff}d`
                    : `#${inst.number} OK`
                  : diff !== null && diff > 0
                    ? `#${inst.number} -${diff}d`
                    : `#${inst.number}`;
              return (
                <span
                  key={inst.id}
                  title={`Cuota #${inst.number} · Vence ${date(inst.dueDate)}${inst.paidAt ? ` · Pagada ${date(inst.paidAt)}` : ""}`}
                  className={`num rounded-md px-2 py-1 text-[11.5px] font-medium ${pillTone}`}
                >
                  {label}
                </span>
              );
            })}
          </div>
        )}
      </Card>

      <PaymentModal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        loanId={loan.id}
        loanCode={loan.code}
        suggestedAmount={suggestedPayment}
        nextDueDate={nextInst?.dueDate ?? null}
        nextInstallmentNumber={nextInst?.number ?? null}
      />

      {isInstallmentLoan && (
        <SettleModal
          open={settleOpen}
          onClose={() => setSettleOpen(false)}
          loan={{
            id: loan.id,
            code: loan.code,
            startDate: loan.startDate,
            disbursedAt: loan.disbursedAt,
            igvRate: loan.igvRate,
            clientName: loan.client.name,
          }}
          schedule={schedule}
        />
      )}

      <Modal
        open={disburseOpen}
        onClose={() => {
          setDisburseOpen(false);
          setConfirmDisburseStep(false);
        }}
        title={confirmDisburseStep ? `Confirmar desembolso · ${loan.code}` : `Desembolsar ${loan.code}`}
        description={
          confirmDisburseStep
            ? "Verifica los datos antes de confirmar. Esta operación descontará el monto de Tesorería."
            : `Registra los datos del desembolso por ${money(loan.principal)} a ${loan.client.name}.`
        }
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                if (confirmDisburseStep) setConfirmDisburseStep(false);
                else setDisburseOpen(false);
              }}
            >
              {confirmDisburseStep ? "Volver a editar" : "Cancelar"}
            </Button>
            <Button type="submit" form="disburse-form" loading={loading}>
              {confirmDisburseStep ? "Sí, confirmar desembolso" : "Revisar y confirmar"}
            </Button>
          </>
        }
      >
        <form id="disburse-form" onSubmit={disburse} className="space-y-4">
          {confirmDisburseStep ? (
            <div className="space-y-2 rounded-xl bg-amber-50 p-4 text-[13.5px] text-amber-950">
              <p className="font-semibold">Confirma que deseas ejecutar este desembolso:</p>
              <div className="flex justify-between">
                <span className="text-amber-800">Cliente</span>
                <span className="font-medium">{loan.client.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-amber-800">Medio / Banco</span>
                <span className="font-medium">{PAYMENT_METHODS[disbMethod] ?? disbMethod} · {disbBank}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-amber-800">Cuenta / Celular</span>
                <span className="num font-medium">{disbAccount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-amber-800">N° Operación</span>
                <span className="num font-medium">{disbRef}</span>
              </div>
              <div className="flex justify-between border-t border-amber-200 pt-2">
                <span className="font-medium">Monto a desembolsar</span>
                <span className="num text-[16px] font-semibold">{money(loan.principal)}</span>
              </div>
            </div>
          ) : (
            <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Medio de desembolso">
              <Select
                value={disbMethod}
                onChange={(e) => {
                  const m = e.target.value;
                  setDisbMethod(m);
                  if (m === "yape") setDisbBank("Yape");
                  else if (m === "plin") setDisbBank("Plin");
                }}
              >
                {Object.entries(PAYMENT_METHODS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Banco o billetera">
              <Select value={disbBank} onChange={(e) => setDisbBank(e.target.value)}>
                {DISBURSEMENT_BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Número de cuenta / CCI / Celular">
              <Input
                required
                placeholder="Ej. 191-2345678-0-12 o 987654321"
                value={disbAccount}
                onChange={(e) => setDisbAccount(e.target.value)}
              />
            </Field>
            <Field label="Número de operación">
              <Input
                required
                placeholder="Ej. OP-482910"
                value={disbRef}
                onChange={(e) => setDisbRef(e.target.value)}
              />
            </Field>
          </div>
          <Field label="Nota (opcional)">
            <Textarea
              rows={2}
              placeholder="Observación adicional del desembolso…"
              value={disbNote}
              onChange={(e) => setDisbNote(e.target.value)}
            />
          </Field>
            </>
          )}
        </form>
      </Modal>

      <Modal
        open={authorizeOpen}
        onClose={() => setAuthorizeOpen(false)}
        title="Autorizar desembolso con alerta de riesgo"
        description={`El cliente ${loan.client.name} tiene alertas en la Central de Riesgos Interna.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAuthorizeOpen(false)}>
              Cancelar
            </Button>
            <Button loading={loading} onClick={authorizeDisbursement}>
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
              Confirmar autorización de supervisor
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-zinc-600">
          Al autorizar, quedará registrada tu aprobación como supervisor/administrador y Caja podrá proceder con el desembolso de {money(loan.principal)}.
        </p>
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={`Anular préstamo ${loan.code}`}
        description="Esta acción cancelará el préstamo pendiente de desembolso."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>
              Volver
            </Button>
            <Button variant="danger" loading={loading} onClick={cancelLoan}>
              Sí, anular préstamo
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-zinc-600">
          ¿Confirmas que deseas anular el préstamo {loan.code} de {loan.client.name}?
        </p>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Editar préstamo ${loan.code}`}
        description="Al guardar, se recalculará automáticamente el cronograma de cuotas."
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="edit-loan-form" loading={loading}>
              Guardar cambios
            </Button>
          </>
        }
      >
        <form id="edit-loan-form" onSubmit={saveLoanEdit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Capital (PEN)">
            <Input
              type="number"
              min={50}
              step="10"
              required
              value={editPrincipal}
              onChange={(e) => setEditPrincipal(e.target.value)}
            />
          </Field>
          <Field label="Frecuencia">
            <Select value={editFrequency} onChange={(e) => setEditFrequency(e.target.value)}>
              {Object.entries(FREQUENCIES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="N.º de cuotas">
            <Input
              type="number"
              min={1}
              max={36}
              required
              value={editInstallments}
              onChange={(e) => setEditInstallments(e.target.value)}
            />
          </Field>
          <Field label="Tasa mensual (% TEM)">
            <Input
              type="number"
              min={0}
              max={100}
              step="0.01"
              required
              value={editMonthlyRate}
              onChange={(e) => setEditMonthlyRate(e.target.value)}
            />
          </Field>
          <Field label="Gastos adm. (PEN)">
            <Input
              type="number"
              min={0}
              step="1"
              value={editFee}
              onChange={(e) => setEditFee(e.target.value)}
            />
          </Field>
          <Field label="IGV (%)">
            <Input
              type="number"
              min={0}
              max={100}
              step="1"
              value={editIgvPct}
              onChange={(e) => setEditIgvPct(e.target.value)}
            />
          </Field>
          <Field label="Fecha de inicio" className="sm:col-span-2">
            <Input
              type="date"
              value={editStartDate}
              onChange={(e) => setEditStartDate(e.target.value)}
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Eliminar préstamo ${loan.code}`}
        description="Esta acción es irreversible y eliminará el préstamo, sus cuotas, pagos y movimientos asociados."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={loading} onClick={deleteLoan}>
              Sí, eliminar préstamo
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-zinc-600">
          ¿Confirmas que deseas eliminar permanentemente el préstamo <strong>{loan.code}</strong> de{" "}
          <strong>{loan.client.name}</strong> ({money(loan.principal)})?
        </p>
      </Modal>
    </div>
  );
}
