"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Loader2, Search, Sparkles, Upload } from "lucide-react";
import { DISBURSEMENT_BANKS, PAYMENT_METHODS } from "@/lib/constants";
import type { PaymentPlatformConfig } from "@/lib/payment-config";
import { date, daysBetween, money, startOfDay } from "@/lib/format";
import { compressImageToJpeg } from "./image-utils";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/primitives";

type FoundLoan = {
  id: string;
  code: string;
  holder: string;
  status: string;
  balance: number;
  suggestedAmount: number;
  nextDueDate: string | null;
  nextInstallmentNumber?: number | null;
  installments?: number;
};

type PaymentAccounts = {
  yape: string;
  plin: string;
  bank: string;
  cci: string;
};

export function PaymentReportForm({
  initialQuery = "",
  initialAmount = "",
}: {
  initialQuery?: string;
  initialAmount?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [loans, setLoans] = useState<FoundLoan[]>([]);
  const [accounts, setAccounts] = useState<PaymentAccounts | null>(null);
  const [platforms, setPlatforms] = useState<PaymentPlatformConfig[]>([]);
  const [selectedLoanId, setSelectedLoanId] = useState("");

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("yape");
  const [bank, setBank] = useState("Yape");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [voucherFile, setVoucherFile] = useState<File | null>(null);
  const [voucherPreview, setVoucherPreview] = useState<string | null>(null);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [aiDataRaw, setAiDataRaw] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [doneCode, setDoneCode] = useState<string | null>(null);

  async function runLookup(qValue: string) {
    const q = qValue.trim();
    if (!q) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/public/payments?q=${encodeURIComponent(q)}`);
      const json = (await res.json()) as {
        loans?: FoundLoan[];
        paymentAccounts?: PaymentAccounts;
        platforms?: PaymentPlatformConfig[];
        error?: string;
      };
      if (!res.ok || !json.loans?.length) {
        setLoans([]);
        setSelectedLoanId("");
        setSearchError(json.error ?? "No encontramos préstamos vigentes con ese dato.");
        return;
      }
      setLoans(json.loans);
      setAccounts(json.paymentAccounts ?? null);
      const enabledPlatforms = (json.platforms ?? []).filter((p) => p.enabled);
      setPlatforms(enabledPlatforms);
      if (enabledPlatforms.length > 0) {
        const firstMethod = enabledPlatforms[0]!.id;
        setMethod(firstMethod);
        if (firstMethod === "yape") setBank("Yape");
        else if (firstMethod === "plin") setBank("Plin");
        else if (firstMethod === "ligo") setBank("Ligo");
        else if (firstMethod === "pagoefectivo") setBank("PagoEfectivo");
        else setBank("BCP");
      }
      const first = json.loans[0]!;
      setSelectedLoanId(first.id);
      const parsedInitial = Number(initialAmount);
      setAmount(
        Number.isFinite(parsedInitial) && parsedInitial > 0
          ? parsedInitial.toFixed(2)
          : first.suggestedAmount > 0
            ? first.suggestedAmount.toFixed(2)
            : first.balance.toFixed(2),
      );
    } catch {
      setSearchError("Error de red al buscar tu préstamo.");
    } finally {
      setSearching(false);
    }
  }

  async function lookup(e?: React.FormEvent) {
    if (e) e.preventDefault();
    await runLookup(query);
  }

  useEffect(() => {
    if (initialQuery.trim()) {
      void runLookup(initialQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSubmitError(null);
    try {
      const { file: compressed, previewUrl } = await compressImageToJpeg(file);
      if (voucherPreview) URL.revokeObjectURL(voucherPreview);
      setVoucherFile(compressed);
      setVoucherPreview(previewUrl);

      setAnalyzingAi(true);
      setAiNote(null);
      try {
        const fd = new FormData();
        fd.set("voucher", compressed);
        const res = await fetch("/api/public/payments/analyze-voucher", { method: "POST", body: fd });
        if (res.ok) {
          const ai = (await res.json()) as {
            amount: number | null;
            method: string | null;
            bank: string | null;
            reference: string | null;
            summary: string;
            mode: "gemini" | "local";
          };
          setAiDataRaw(JSON.stringify(ai));
          if (ai.mode === "gemini") {
            if (ai.amount) setAmount(ai.amount.toFixed(2));
            if (ai.method && ai.method in PAYMENT_METHODS) setMethod(ai.method);
            if (ai.bank) setBank(ai.bank);
            if (ai.reference) setReference(ai.reference);
            setAiNote(`Datos detectados automáticamente: ${ai.summary}`);
          }
        }
      } catch {
        // No bloquear si falla el análisis
      } finally {
        setAnalyzingAi(false);
      }
    } catch {
      setSubmitError("No se pudo procesar la imagen. Intenta con JPG o PNG.");
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLoanId) return;
    if (!voucherFile) {
      setSubmitError("Adjunta la imagen del voucher o constancia de pago.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const fd = new FormData();
      fd.set("loanId", selectedLoanId);
      fd.set("amount", amount);
      fd.set("method", method);
      fd.set("bank", bank);
      fd.set("reference", reference.trim());
      if (note.trim()) fd.set("note", note.trim());
      if (aiDataRaw) fd.set("aiData", aiDataRaw);
      fd.set("voucher", voucherFile);

      const res = await fetch("/api/public/payments", { method: "POST", body: fd });
      const json = (await res.json()) as { ok?: boolean; loanCode?: string; error?: string };
      if (!res.ok || !json.ok) {
        setSubmitError(json.error ?? "No se pudo registrar el reporte.");
        return;
      }
      setDoneCode(json.loanCode ?? "");
    } catch {
      setSubmitError("Error de red al enviar el voucher.");
    } finally {
      setSubmitting(false);
    }
  }

  if (doneCode !== null) {
    return (
      <div className="rounded-xl bg-zinc-50 p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} />
        </div>
        <h2 className="mt-4 text-[20px] font-semibold text-zinc-900">Pago reportado</h2>
        <p className="mt-2 text-[14px] text-zinc-600">
          Recibimos tu voucher para el préstamo <span className="num font-semibold text-zinc-900">{doneCode}</span>.
          Nuestro equipo lo verificará en breve para aplicarlo a tus cuotas.
        </p>
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            href="/cuenta"
            className="inline-flex items-center justify-center rounded-lg bg-zinc-900 px-5 py-2.5 text-[14px] font-medium text-white hover:bg-zinc-800"
          >
            Ir a Mi cuenta
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-lg bg-zinc-100 px-5 py-2.5 text-[14px] font-medium text-zinc-700 hover:bg-zinc-200/70"
          >
            Volver al inicio
          </Link>
        </div>
      </div>
    );
  }

  const selectedLoan = loans.find((l) => l.id === selectedLoanId);

  return (
    <div className="space-y-6">
      {/* Buscador de préstamo */}
      <form onSubmit={lookup} className="rounded-xl bg-zinc-50 p-5">
        <Field label="Ingresa tu DNI o código de préstamo" error={searchError}>
          <div className="flex gap-2">
            <Input
              placeholder="Ej. 45891234 o P-000012"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="bg-white"
              required
            />
            <Button type="submit" loading={searching}>
              <Search className="h-4 w-4" strokeWidth={1.75} />
              Buscar
            </Button>
          </div>
        </Field>
      </form>

      {selectedLoan && (
        <form onSubmit={submitReport} className="space-y-5">
          {/* Resumen del préstamo encontrado */}
          <div className="rounded-xl bg-zinc-50 p-5 text-[13.5px]">
            {loans.length > 1 && (
              <Field label="Selecciona el préstamo" className="mb-4">
                <Select
                  value={selectedLoanId}
                  onChange={(e) => {
                    const next = loans.find((l) => l.id === e.target.value);
                    setSelectedLoanId(e.target.value);
                    if (next) {
                      setAmount(next.suggestedAmount > 0 ? next.suggestedAmount.toFixed(2) : next.balance.toFixed(2));
                    }
                  }}
                >
                  {loans.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code} · Saldo {money(l.balance)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-[12.5px] text-zinc-500">Titular: {selectedLoan.holder}</span>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="num text-[17px] font-semibold text-zinc-900">{selectedLoan.code}</span>
                  <Badge tone={selectedLoan.status === "en_mora" ? "danger" : "info"} dot>
                    {selectedLoan.status === "en_mora" ? "En mora" : "Vigente"}
                  </Badge>
                </div>
              </div>
              <div className="text-right">
                <span className="block text-[12px] text-zinc-400">Saldo pendiente</span>
                <span className="num text-[18px] font-semibold text-zinc-900">{money(selectedLoan.balance)}</span>
              </div>
            </div>

            {selectedLoan.nextDueDate && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3.5 py-2.5 text-[12.5px]">
                <div>
                  <span className="text-zinc-500">
                    {selectedLoan.nextInstallmentNumber
                      ? `Cuota #${selectedLoan.nextInstallmentNumber}${selectedLoan.installments ? ` de ${selectedLoan.installments}` : ""} · `
                      : "Próxima cuota · "}
                    Vence:
                  </span>{" "}
                  <strong className="text-zinc-900">{date(selectedLoan.nextDueDate)}</strong>
                  <span className="text-zinc-400"> · Sugerido: </span>
                  <strong className="num text-zinc-900">{money(selectedLoan.suggestedAmount)}</strong>
                </div>
                {(() => {
                  const lateDays = daysBetween(startOfDay(new Date(selectedLoan.nextDueDate)), startOfDay(new Date()));
                  return lateDays > 0 ? (
                    <Badge tone="danger">{lateDays} día(s) de atraso</Badge>
                  ) : (
                    <Badge tone="success">Al día</Badge>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Cuentas de recaudación configuradas */}
          {platforms.length > 0 ? (
            <div className="rounded-xl bg-accent-50/70 p-4 text-[13px] text-zinc-700">
              <p className="font-medium text-zinc-900">Plataformas habilitadas para pagar</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {platforms.map((p) => (
                  <div key={p.id} className="rounded-lg bg-white/80 px-3 py-2">
                    <span className="block text-[12px] font-medium text-zinc-900">{p.name}</span>
                    <span className="block text-[12px] text-zinc-600">{p.accountValue}</span>
                    {p.secondaryValue && (
                      <span className="block text-[11.5px] text-zinc-500">CCI: {p.secondaryValue}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            accounts &&
            (accounts.yape || accounts.plin || accounts.bank) && (
              <div className="rounded-xl bg-accent-50/70 p-4 text-[13px] text-zinc-700">
                <p className="font-medium text-zinc-900">Cuentas habilitadas para pagar</p>
                <div className="mt-1.5 space-y-0.5">
                  {accounts.yape && <p>Yape: <span className="num font-medium">{accounts.yape}</span></p>}
                  {accounts.plin && <p>Plin: <span className="num font-medium">{accounts.plin}</span></p>}
                  {accounts.bank && <p>Banco: <span className="num font-medium">{accounts.bank}</span></p>}
                  {accounts.cci && <p>CCI: <span className="num font-medium">{accounts.cci}</span></p>}
                </div>
              </div>
            )
          )}

          {/* Datos del pago */}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Monto pagado (S/)">
              <Input
                type="number"
                step="0.01"
                min="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </Field>
            <Field label="Número de operación / CIP">
              <Input
                placeholder="Ej. 482910"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                required
              />
            </Field>
            <Field label="Plataforma / Medio de pago">
              <Select
                value={method}
                onChange={(e) => {
                  const m = e.target.value;
                  setMethod(m);
                  if (m === "yape") setBank("Yape");
                  else if (m === "plin") setBank("Plin");
                  else if (m === "ligo") setBank("Ligo");
                  else if (m === "pagoefectivo") setBank("PagoEfectivo");
                  else if (m === "transferencia" || m === "deposito") setBank("BCP");
                }}
              >
                {(platforms.length > 0
                  ? platforms.map((p) => [p.id, p.name] as const)
                  : Object.entries(PAYMENT_METHODS)
                ).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Banco o billetera">
              <Select value={bank} onChange={(e) => setBank(e.target.value)}>
                {DISBURSEMENT_BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {/* Carga de voucher */}
          <Field label="Imagen del voucher o captura de pago" hint="Formatos JPG, PNG o WEBP (máx. 6 MB)">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl bg-zinc-50 px-4 py-6 text-center transition-colors hover:bg-zinc-100">
              {voucherPreview ? (
                <div className="space-y-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={voucherPreview}
                    alt="Vista previa del voucher"
                    className="mx-auto max-h-56 rounded-lg object-contain"
                  />
                  <span className="block text-[12.5px] font-medium text-accent-700">
                    Cambiar imagen
                  </span>
                </div>
              ) : (
                <>
                  <Upload className="h-6 w-6 text-zinc-400" strokeWidth={1.75} />
                  <span className="mt-2 text-[13.5px] font-medium text-zinc-700">
                    Toca para subir la foto del voucher
                  </span>
                  <span className="mt-0.5 text-[12px] text-zinc-400">
                    Yape, Plin o constancia de transferencia bancaria
                  </span>
                </>
              )}
              <input type="file" accept="image/*" className="sr-only" onChange={handleFileChange} />
            </label>
          </Field>

          {analyzingAi && (
            <div className="flex items-center gap-2 rounded-xl bg-zinc-50 px-4 py-2.5 text-[13px] text-zinc-600">
              <Loader2 className="h-4 w-4 animate-spin text-accent-600" />
              <span>Leyendo datos del voucher con IA…</span>
            </div>
          )}

          {!analyzingAi && aiNote && (
            <div className="flex items-start gap-2 rounded-xl bg-accent-50 px-4 py-2.5 text-[13px] text-accent-700">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>{aiNote}</span>
            </div>
          )}

          <Field label="Nota adicional (opcional)">
            <Textarea
              rows={2}
              placeholder="Ej. Pago de la cuota 2…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>

          {submitError && (
            <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-[13px] text-red-700">
              {submitError}
            </p>
          )}

          <Button type="submit" size="lg" className="w-full justify-center" loading={submitting}>
            Enviar constancia de pago
          </Button>
        </form>
      )}
    </div>
  );
}
