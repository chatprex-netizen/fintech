"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Calculator } from "lucide-react";
import { api } from "@/lib/api-client";
import { PAYMENT_METHODS } from "@/lib/constants";
import { date, money } from "@/lib/format";
import { calculateLoanSettlement, type SettlementInstallmentInput } from "@/lib/loan";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

export function SettleModal({
  open,
  onClose,
  loan,
  schedule,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  loan: {
    id: string;
    code: string;
    startDate: string;
    disbursedAt: string | null;
    igvRate: number;
    clientName: string;
  };
  schedule: SettlementInstallmentInput[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [settlementDate, setSettlementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState("transferencia");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setSettlementDate(new Date().toISOString().slice(0, 10));
      setMethod("transferencia");
      setReference("");
      setNote("");
    }
  }, [open]);

  const settlement = useMemo(() => {
    const d = settlementDate ? new Date(`${settlementDate}T12:00:00`) : new Date();
    return calculateLoanSettlement({ ...loan, schedule }, Number.isNaN(d.getTime()) ? new Date() : d);
  }, [loan, schedule, settlementDate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api(`/api/loans/${loan.id}/settle`, {
        method: "POST",
        json: {
          settlementDate: settlementDate ? `${settlementDate}T12:00:00` : undefined,
          method,
          reference: reference.trim() || undefined,
          note: note.trim() || undefined,
        },
      });
      toast(`Préstamo ${loan.code} cancelado por ${money(settlement.totalSettlement)}`);
      onClose();
      onSuccess?.();
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al cancelar préstamo", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={`Cancelar préstamo · ${loan.code}`}
      description={`Liquidación total anticipada para ${loan.clientName}.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Volver
          </Button>
          <Button type="submit" form="settle-loan-form" loading={saving}>
            Confirmar cancelación ({money(settlement.totalSettlement)})
          </Button>
        </>
      }
    >
      <form id="settle-loan-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha de cancelación">
            <Input
              type="date"
              required
              value={settlementDate}
              onChange={(e) => setSettlementDate(e.target.value)}
            />
          </Field>
          <Field label="Método de pago">
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(PAYMENT_METHODS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {/* Desglose de liquidación */}
        <div className="rounded-xl bg-zinc-50 p-4 text-[13px]">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-900">
              <Calculator className="h-4 w-4 text-accent-600" />
              Liquidación al {date(settlement.settlementDate)}
            </span>
            {settlement.interestSavings > 0 && (
              <Badge tone="success">Ahorro: {money(settlement.interestSavings)}</Badge>
            )}
          </div>

          <div className="space-y-1.5 text-zinc-600">
            <div className="flex justify-between">
              <span>Capital pendiente ({settlement.unpaidInstallmentsCount} cuota(s) impagas)</span>
              <span className="num font-medium text-zinc-900">{money(settlement.pendingPrincipal)}</span>
            </div>

            {settlement.overdueInterest > 0 && (
              <div className="flex justify-between">
                <span>Interés compensatorio de cuotas vencidas ({settlement.overdueInstallmentsCount})</span>
                <span className="num font-medium text-zinc-900">{money(settlement.overdueInterest)}</span>
              </div>
            )}

            <div className="flex justify-between">
              <span>
                Interés compensatorio devengado periodo actual
                {settlement.currentPeriodDays > 0
                  ? ` (${settlement.currentElapsedDays}/${settlement.currentPeriodDays} días)`
                  : ""}
              </span>
              <span className="num font-medium text-zinc-900">{money(settlement.accruedCurrentInterest)}</span>
            </div>

            <div className="flex justify-between">
              <span>
                Interés moratorio al día
                {settlement.lateDays > 0 ? ` (máx. ${settlement.lateDays} días)` : ""}
              </span>
              <span className={settlement.lateFee > 0 ? "num font-medium text-red-600" : "num text-zinc-500"}>
                {money(settlement.lateFee)}
              </span>
            </div>

            {settlement.pendingExtras > 0 && (
              <div className="flex justify-between">
                <span>Gastos administrativos e IGV proporcional</span>
                <span className="num font-medium text-zinc-900">{money(settlement.pendingExtras)}</span>
              </div>
            )}

            {settlement.partialPaid > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Abonos parciales ya aplicados</span>
                <span className="num font-medium">− {money(settlement.partialPaid)}</span>
              </div>
            )}

            {settlement.waivedInterest > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Interés compensatorio futuro condonado</span>
                <span className="num font-medium">− {money(settlement.waivedInterest)}</span>
              </div>
            )}

            <div className="flex items-center justify-between border-t border-zinc-200 pt-2.5 text-[14.5px] font-semibold text-zinc-900">
              <span>Total a liquidar</span>
              <span className="num text-[17px] text-accent-700">{money(settlement.totalSettlement)}</span>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="N° de operación / referencia">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Opcional" />
          </Field>
          <Field label="Nota (opcional)">
            <Textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Cancelación total solicitada por el titular…"
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
