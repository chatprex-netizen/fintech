"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api-client";
import { PAYMENT_METHODS } from "@/lib/constants";
import { date, daysBetween, money, startOfDay } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

export function PaymentModal({
  open,
  onClose,
  loanId,
  loanCode,
  suggestedAmount,
  nextDueDate,
  nextInstallmentNumber,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  loanId: string;
  loanCode: string;
  suggestedAmount: number;
  nextDueDate?: string | null;
  nextInstallmentNumber?: number | null;
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [amount, setAmount] = useState(String(suggestedAmount.toFixed(2)));
  const [method, setMethod] = useState("transferencia");
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setAmount(suggestedAmount > 0 ? suggestedAmount.toFixed(2) : "");
      setReference("");
      setNote("");
      setPaidAt(new Date().toISOString().slice(0, 10));
    }
  }, [open, suggestedAmount]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api(`/api/loans/${loanId}/payments`, {
        method: "POST",
        json: {
          amount: Number(amount),
          method,
          reference: reference.trim() || undefined,
          note: note.trim() || undefined,
          paidAt: paidAt || undefined,
        },
      });
      toast(`Pago de ${money(Number(amount))} registrado`);
      onClose();
      onSuccess?.();
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al registrar pago", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Registrar pago · ${loanCode}`}
      description="El abono se aplicará automáticamente a la cuota más antigua o vencida."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="register-payment-form" loading={saving}>
            Confirmar pago
          </Button>
        </>
      }
    >
      <form id="register-payment-form" onSubmit={submit} className="space-y-3">
        {nextDueDate && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-50 px-3.5 py-2.5 text-[12.5px]">
            <div>
              <span className="text-zinc-500">
                {nextInstallmentNumber ? `Cuota #${nextInstallmentNumber} · ` : ""}Fecha de vencimiento:
              </span>{" "}
              <span className="font-semibold text-zinc-900">{date(nextDueDate)}</span>
            </div>
            {(() => {
              const payRef = paidAt ? startOfDay(new Date(`${paidAt}T12:00:00`)) : startOfDay(new Date());
              const lateDays = daysBetween(startOfDay(new Date(nextDueDate)), payRef);
              return lateDays > 0 ? (
                <Badge tone="danger">{lateDays} día(s) de atraso</Badge>
              ) : (
                <Badge tone="success">Al día</Badge>
              );
            })()}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Monto (PEN)">
            <Input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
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
          <Field label="Fecha de pago">
            <Input type="date" required value={paidAt} onChange={(e) => setPaidAt(e.target.value)} />
          </Field>
          <Field label="N° de operación / referencia">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Opcional" />
          </Field>
        </div>
        <Field label="Nota">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Observación opcional..." />
        </Field>
      </form>
    </Modal>
  );
}
