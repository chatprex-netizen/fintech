"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCircle2, Eye, Search, XCircle } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { PAYMENT_METHODS, PAYMENT_STATUS, type Tone } from "@/lib/constants";
import { dateTime, money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

export type PaymentRow = {
  id: string;
  loanId: string;
  loanCode: string;
  clientId: string;
  clientName: string;
  clientDni: string;
  amount: number;
  method: string;
  bank: string | null;
  reference: string | null;
  note: string | null;
  status: string;
  voucherDocumentId: string | null;
  aiData: string | null;
  rejectionReason: string | null;
  paidAt: string;
  createdAt: string;
  userName: string | null;
};

export function PaymentsView({
  payments,
  total,
  page,
  pageSize,
  counts,
  kpis,
  filters,
  canVerify,
}: {
  payments: PaymentRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<string, number>;
  kpis: {
    pendingCount: number;
    pendingAmount: number;
    verifiedTodayAmount: number;
    verifiedMonthAmount: number;
    rejectedCount: number;
  };
  filters: { status: string; q: string };
  canVerify: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);

  const [voucherModal, setVoucherModal] = useState<PaymentRow | null>(null);
  const [confirmVerifyModal, setConfirmVerifyModal] = useState<PaymentRow | null>(null);
  const [rejectModal, setRejectModal] = useState<PaymentRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") params.delete(k);
      else params.set(k, v);
    }
    if (patch.page === undefined) params.delete("page");
    startTransition(() => {
      router.push(`/app/pagos?${params.toString()}`);
    });
  }

  async function verifyPayment(p: PaymentRow) {
    setBusyId(p.id);
    try {
      await api(`/api/payments/${p.id}/verify`, { method: "POST" });
      toast(`Pago de ${money(p.amount)} confirmado y aplicado a ${p.loanCode}`);
      setConfirmVerifyModal(null);
      setVoucherModal(null);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al verificar", "error");
    } finally {
      setBusyId(null);
    }
  }

  async function rejectPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectModal) return;
    setBusyId(rejectModal.id);
    try {
      await api(`/api/payments/${rejectModal.id}/reject`, {
        method: "POST",
        json: { reason: rejectReason.trim() },
      });
      toast("Pago rechazado");
      setRejectModal(null);
      setVoucherModal(null);
      setRejectReason("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al rechazar", "error");
    } finally {
      setBusyId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const allCount = (counts.pendiente_verificacion ?? 0) + (counts.verificado ?? 0) + (counts.rechazado ?? 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pagos"
        description="Control de abonos de cuotas, préstamos y verificación de vouchers."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Por verificar"
          value={money(kpis.pendingAmount)}
          hint={`${kpis.pendingCount} voucher(s) pendientes`}
        />
        <Stat label="Verificados hoy" value={money(kpis.verifiedTodayAmount)} />
        <Stat label="Verificados este mes" value={money(kpis.verifiedMonthAmount)} />
        <Stat label="Rechazados" value={kpis.rejectedCount} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={filters.status || "todos"}
          onChange={(v) => updateParams({ status: v === "todos" ? null : v })}
          items={[
            { id: "pendiente_verificacion", label: "Por verificar", count: counts.pendiente_verificacion ?? 0 },
            { id: "verificado", label: "Verificados", count: counts.verificado ?? 0 },
            { id: "rechazado", label: "Rechazados", count: counts.rechazado ?? 0 },
            { id: "todos", label: "Todos", count: allCount },
          ]}
        />

        <form
          className="relative w-full sm:w-[290px]"
          onSubmit={(e) => {
            e.preventDefault();
            updateParams({ q: q.trim() || null });
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" strokeWidth={1.75} />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar préstamo, cliente, DNI o N.º op..."
            className="h-9 bg-white pl-9 text-[13.5px]"
          />
        </form>
      </div>

      <Card padded={false} className={cn(isPending && "opacity-70")}>
        {payments.length === 0 ? (
          <EmptyState
            title="No hay pagos en esta vista"
            description="Los pagos reportados desde el portal o registrados en cartera aparecerán aquí."
          />
        ) : (
          <Table>
            <THead>
              <Th>Fecha</Th>
              <Th>Préstamo</Th>
              <Th>Cliente</Th>
              <Th>Monto</Th>
              <Th>Medio / Banco</Th>
              <Th>N.º operación</Th>
              <Th>Voucher</Th>
              <Th>Estado</Th>
              <Th className="text-right">Acciones</Th>
            </THead>
            <TBody>
              {payments.map((p) => {
                const st = PAYMENT_STATUS[p.status] ?? { label: p.status, tone: "neutral" as Tone };
                return (
                  <Tr key={p.id}>
                    <Td className="text-zinc-500">{dateTime(p.createdAt)}</Td>
                    <Td>
                      <Link href={`/app/prestamos/${p.loanId}`} className="num font-medium text-zinc-900 hover:text-accent-700">
                        {p.loanCode}
                      </Link>
                    </Td>
                    <Td>
                      <Link href={`/app/clientes/${p.clientId}`} className="font-medium text-zinc-900 hover:text-accent-700">
                        {p.clientName}
                      </Link>
                      <div className="num text-[12px] text-zinc-400">{p.clientDni}</div>
                    </Td>
                    <Td className="num font-medium text-zinc-900">{money(p.amount)}</Td>
                    <Td>
                      <div>{PAYMENT_METHODS[p.method] ?? p.method}</div>
                      {p.bank && <div className="text-[12px] text-zinc-400">{p.bank}</div>}
                    </Td>
                    <Td className="num text-zinc-600">{p.reference ?? "—"}</Td>
                    <Td>
                      {p.voucherDocumentId ? (
                        <div className="flex flex-col items-start gap-1">
                          <Button size="sm" variant="secondary" onClick={() => setVoucherModal(p)}>
                            <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Ver
                          </Button>
                          {p.aiData && (() => {
                            try {
                              const ai = JSON.parse(p.aiData) as { duplicateReference?: boolean; amountMismatch?: boolean; mode?: string };
                              if (ai.duplicateReference || ai.amountMismatch) {
                                return <Badge tone="danger">IA: Revisar</Badge>;
                              }
                              if (ai.mode === "gemini") {
                                return <Badge tone="accent">IA: Coincide</Badge>;
                              }
                            } catch {
                              return null;
                            }
                            return null;
                          })()}
                        </div>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={st.tone} dot>
                        {st.label}
                      </Badge>
                      {p.rejectionReason && (
                        <div className="mt-1 max-w-[160px] truncate text-[11.5px] text-red-600" title={p.rejectionReason}>
                          {p.rejectionReason}
                        </div>
                      )}
                    </Td>
                    <Td className="text-right">
                      {p.status === "pendiente_verificacion" && canVerify ? (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            loading={busyId === p.id}
                            onClick={() => setConfirmVerifyModal(p)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Confirmar
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busyId === p.id}
                            onClick={() => {
                              setRejectModal(p);
                              setRejectReason("");
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                            Rechazar
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[12.5px] text-zinc-400">{p.userName ?? "—"}</span>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-[13px] text-zinc-500">
          <span className="num">
            Página {page} de {totalPages} · {total} pagos
          </span>
          <div className="flex gap-1.5">
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => updateParams({ page: String(page - 1) })}>
              Anterior
            </Button>
            <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}>
              Siguiente
            </Button>
          </div>
        </div>
      )}

      {/* Modal visor de voucher */}
      <Modal
        open={Boolean(voucherModal)}
        onClose={() => setVoucherModal(null)}
        title={voucherModal ? `Voucher · ${voucherModal.loanCode}` : ""}
        description={
          voucherModal
            ? `${voucherModal.clientName} · ${money(voucherModal.amount)} · ${voucherModal.bank ?? PAYMENT_METHODS[voucherModal.method] ?? voucherModal.method} · Op. ${voucherModal.reference ?? "—"}`
            : undefined
        }
        size="lg"
        footer={
          voucherModal && voucherModal.status === "pendiente_verificacion" && canVerify ? (
            <>
              <Button
                variant="danger"
                onClick={() => {
                  setRejectModal(voucherModal);
                  setRejectReason("");
                }}
              >
                Rechazar
              </Button>
              <Button loading={busyId === voucherModal.id} onClick={() => setConfirmVerifyModal(voucherModal)}>
                Confirmar y aplicar a cuotas
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setVoucherModal(null)}>
              Cerrar
            </Button>
          )
        }
      >
        {voucherModal?.voucherDocumentId && (
          <div className="space-y-3">
            {voucherModal.aiData && (() => {
              try {
                const ai = JSON.parse(voucherModal.aiData) as {
                  amount: number | null;
                  bank: string | null;
                  reference: string | null;
                  summary: string;
                  mode: string;
                  duplicateReference?: boolean;
                  amountMismatch?: boolean;
                };
                const hasAlert = ai.duplicateReference || ai.amountMismatch;
                return (
                  <div className={cn("rounded-xl p-3.5 text-[13px]", hasAlert ? "bg-amber-50 text-amber-900" : "bg-zinc-50 text-zinc-700")}>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-medium">
                      <span>Análisis IA ({ai.mode === "gemini" ? "Visión Gemini" : "Local"})</span>
                      {ai.duplicateReference && <Badge tone="danger">N.º de operación duplicado</Badge>}
                      {ai.amountMismatch && <Badge tone="warning">Monto distinto al voucher</Badge>}
                    </div>
                    <p className="mt-1 text-[12.5px] opacity-90">{ai.summary}</p>
                    {ai.mode === "gemini" && (
                      <p className="mt-1 text-[12px] opacity-80">
                        Detectado: {ai.amount !== null ? money(ai.amount) : "—"} · {ai.bank ?? "—"} · Op. {ai.reference ?? "—"}
                      </p>
                    )}
                  </div>
                );
              } catch {
                return null;
              }
            })()}
            <div className="flex justify-center rounded-xl bg-zinc-50 p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/files/${voucherModal.voucherDocumentId}`}
                alt="Voucher de pago"
                className="max-h-[60vh] rounded-lg object-contain"
              />
            </div>
            {voucherModal.note && (
              <p className="text-[13px] text-zinc-600">
                <span className="font-medium text-zinc-800">Nota del titular:</span> {voucherModal.note}
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Modal rechazo */}
      <Modal
        open={Boolean(rejectModal)}
        onClose={() => setRejectModal(null)}
        title="Rechazar pago reportado"
        description={rejectModal ? `${rejectModal.loanCode} · ${money(rejectModal.amount)}` : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejectModal(null)}>
              Cancelar
            </Button>
            <Button type="submit" form="reject-payment-form" variant="danger" loading={busyId === rejectModal?.id}>
              Rechazar pago
            </Button>
          </>
        }
      >
        <form id="reject-payment-form" onSubmit={rejectPayment}>
          <Field label="Motivo del rechazo">
            <Textarea
              required
              rows={3}
              placeholder="Ej. El número de operación no figura en la cuenta o el voucher es ilegible…"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </Field>
        </form>
      </Modal>

      {/* Modal confirmación de verificación */}
      <Modal
        open={Boolean(confirmVerifyModal)}
        onClose={() => setConfirmVerifyModal(null)}
        title="Confirmar verificación de pago"
        description="Esta acción aplicará el abono a las cuotas del préstamo y registrará el ingreso en Tesorería."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmVerifyModal(null)}>
              Cancelar
            </Button>
            <Button
              loading={busyId === confirmVerifyModal?.id}
              onClick={() => confirmVerifyModal && verifyPayment(confirmVerifyModal)}
            >
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
              Sí, confirmar pago
            </Button>
          </>
        }
      >
        {confirmVerifyModal && (
          <div className="space-y-2 rounded-xl bg-zinc-50 p-4 text-[13.5px]">
            <div className="flex justify-between">
              <span className="text-zinc-500">Cliente</span>
              <span className="font-medium text-zinc-900">{confirmVerifyModal.clientName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Préstamo</span>
              <span className="num font-medium text-zinc-900">{confirmVerifyModal.loanCode}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Plataforma / Banco</span>
              <span className="font-medium text-zinc-900">
                {confirmVerifyModal.bank ?? PAYMENT_METHODS[confirmVerifyModal.method] ?? confirmVerifyModal.method}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">N° operación</span>
              <span className="num font-medium text-zinc-900">{confirmVerifyModal.reference ?? "—"}</span>
            </div>
            <div className="flex justify-between border-t border-zinc-200 pt-2">
              <span className="font-medium text-zinc-700">Monto a confirmar</span>
              <span className="num text-[16px] font-semibold text-zinc-900">{money(confirmVerifyModal.amount)}</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
