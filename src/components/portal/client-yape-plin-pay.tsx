"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  QrCode,
  Receipt,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  Zap,
} from "lucide-react";
import { money } from "@/lib/format";
import type { PaymentPlatformConfig, PaymentPlatformId } from "@/lib/payment-config";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

type Props = {
  loanId: string;
  loanCode: string;
  remainingBalance: number;
  missingForExtension: number;
  clientPhone: string;
  companyName: string;
  culqiMode: "sandbox" | "live";
  yapeQrUrl?: string;
  plinQrUrl?: string;
  platforms: PaymentPlatformConfig[];
  selectedPlatform: string;
  onSelectPlatform: (id: PaymentPlatformId) => void;
  voucherAmount: string;
  setVoucherAmount: (v: string) => void;
  voucherBank: string;
  setVoucherBank: (v: string) => void;
  voucherRef: string;
  setVoucherRef: (v: string) => void;
  voucherFile: File | null;
  setVoucherFile: (f: File | null) => void;
  submittingManual: boolean;
  onSubmitManual: (e: React.FormEvent) => void;
  onInstantSuccess: () => void;
};

export function ClientYapePlinPay({
  loanId,
  loanCode,
  remainingBalance,
  missingForExtension,
  clientPhone,
  companyName,
  culqiMode,
  yapeQrUrl,
  plinQrUrl,
  platforms,
  selectedPlatform,
  onSelectPlatform,
  voucherAmount,
  setVoucherAmount,
  voucherBank,
  setVoucherBank,
  voucherRef,
  setVoucherRef,
  voucherFile,
  setVoucherFile,
  submittingManual,
  onSubmitManual,
  onInstantSuccess,
}: Props) {
  const toast = useToast();
  const [payMode, setPayMode] = useState<"instant" | "direct">("instant");

  // Estado Yape automático (Culqi)
  const [yapeAmount, setYapeAmount] = useState(() => remainingBalance.toFixed(2));
  const [yapePhone, setYapePhone] = useState(() => clientPhone.replace(/\D/g, "").slice(-9));
  const [yapeOtp, setYapeOtp] = useState("");
  const [chargingYape, setChargingYape] = useState(false);
  const [instantReceipt, setInstantReceipt] = useState<{
    reference: string;
    amount: number;
    mode: string;
  } | null>(null);

  // Estado flujo directo (copiar + lectura IA voucher)
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);

  const enabledPlatforms = platforms.filter((p) => p.enabled);
  const activePlatform =
    enabledPlatforms.find((p) => p.id === selectedPlatform) ?? enabledPlatforms[0];

  const qrImageUrl =
    selectedPlatform === "yape"
      ? yapeQrUrl
      : selectedPlatform === "plin"
        ? plinQrUrl
        : undefined;

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast("Copiado al portapapeles");
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast("No se pudo copiar automáticamente", "error");
    }
  }

  async function handleInstantYape(e: React.FormEvent) {
    e.preventDefault();
    setChargingYape(true);
    try {
      const res = await fetch("/api/cuenta/pay-yape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loanId,
          amount: Number(yapeAmount),
          phone: yapePhone,
          otpCode: yapeOtp,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || "No se pudo procesar el pago con Yape");
      }
      setInstantReceipt({
        reference: json.reference,
        amount: Number(yapeAmount),
        mode: json.mode,
      });
      setYapeOtp("");
      toast(json.message || "Pago con Yape conciliado al instante");
      onInstantSuccess();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error procesando pago con Yape", "error");
    } finally {
      setChargingYape(false);
    }
  }

  async function handleVoucherSelect(file: File | null) {
    setVoucherFile(file);
    setAiNote(null);
    if (!file) return;

    setAnalyzingAi(true);
    try {
      const fd = new FormData();
      fd.set("voucher", file);
      const res = await fetch("/api/public/payments/analyze-voucher", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data) {
        if (data.amount && !voucherAmount) setVoucherAmount(String(data.amount));
        if (data.amount) setVoucherAmount(String(data.amount));
        if (data.bank) setVoucherBank(String(data.bank));
        if (data.reference) setVoucherRef(String(data.reference));

        if (data.duplicateReference) {
          setAiNote("Atención: este N° de operación ya fue registrado anteriormente.");
        } else if (data.reference || data.amount) {
          setAiNote(
            `IA completó los datos del voucher${data.reference ? ` (Op. ${data.reference})` : ""}. Verifica y envía.`,
          );
        }
      }
    } catch {
      // Silencioso: el usuario puede completar manualmente
    } finally {
      setAnalyzingAi(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Selector de modalidad: Automático vs Directo sin comisión */}
      <div className="grid grid-cols-1 gap-2 rounded-2xl bg-zinc-100 p-1.5 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setPayMode("instant")}
          className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-all ${
            payMode === "instant"
              ? "bg-white text-zinc-900 shadow-sm"
              : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#742284] text-white">
              <Zap className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[13px] font-semibold">Pagar al instante con Yape</div>
              <div className="text-[11px] text-zinc-500">Sin subir captura · Conciliación inmediata</div>
            </div>
          </div>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            Rápido
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPayMode("direct")}
          className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-all ${
            payMode === "direct"
              ? "bg-white text-zinc-900 shadow-sm"
              : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
              <QrCode className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[13px] font-semibold">Yape / Plin directo (QR)</div>
              <div className="text-[11px] text-zinc-500">Sin comisión · Sube captura con IA</div>
            </div>
          </div>
          <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-accent-700">
            0 % com.
          </span>
        </button>
      </div>

      {/* MODO 1: PAGO INSTANTÁNEO CON YAPE (CULQI) */}
      {payMode === "instant" && (
        <div className="space-y-4 rounded-2xl border border-zinc-200/80 bg-white p-4 sm:p-5">
          {instantReceipt ? (
            <div className="space-y-3 rounded-xl bg-emerald-50 p-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h4 className="text-[16px] font-semibold text-emerald-950">
                ¡Pago de {money(instantReceipt.amount)} confirmado!
              </h4>
              <p className="text-[13px] text-emerald-800">
                Préstamo <strong>{loanCode}</strong> conciliado automáticamente · Operación{" "}
                <strong className="num">{instantReceipt.reference}</strong>.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setInstantReceipt(null)}
              >
                Realizar otro pago
              </Button>
            </div>
          ) : (
            <form onSubmit={handleInstantYape} className="space-y-4">
              {/* Guía visual de 3 micro-pasos */}
              <div className="rounded-xl bg-[#742284]/5 p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#742284]">
                    <Smartphone className="h-4 w-4" />
                    ¿Cómo obtener tu código de aprobación en Yape?
                  </span>
                  {culqiMode === "sandbox" && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      Modo Sandbox
                    </span>
                  )}
                </div>
                <div className="grid gap-2 text-[12px] text-zinc-700 sm:grid-cols-3">
                  <div className="rounded-lg bg-white p-2.5">
                    <strong className="text-[#742284]">1.</strong> Abre tu app <strong>Yape</strong> y entra al menú principal.
                  </div>
                  <div className="rounded-lg bg-white p-2.5">
                    <strong className="text-[#742284]">2.</strong> Toca en <strong>“Aprobar compras”</strong> para generar tu código.
                  </div>
                  <div className="rounded-lg bg-white p-2.5">
                    <strong className="text-[#742284]">3.</strong> Ingresa los <strong>6 dígitos</strong> abajo y confirma.
                  </div>
                </div>
              </div>

              {/* Botones rápidos de monto */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setYapeAmount(remainingBalance.toFixed(2))}
                  className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-[12px] font-medium text-zinc-800 hover:border-[#742284] hover:text-[#742284]"
                >
                  Saldo total: {money(remainingBalance)}
                </button>
                {missingForExtension > 0.01 && missingForExtension < remainingBalance && (
                  <button
                    type="button"
                    onClick={() => setYapeAmount(missingForExtension.toFixed(2))}
                    className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-[12px] font-medium text-zinc-800 hover:border-[#742284] hover:text-[#742284]"
                  >
                    Solo intereses/extensión: {money(missingForExtension)}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Monto a pagar (S/)">
                  <Input
                    type="number"
                    step="0.01"
                    min={1}
                    max={Number((remainingBalance + 0.05).toFixed(2))}
                    required
                    value={yapeAmount}
                    onChange={(e) => setYapeAmount(e.target.value)}
                  />
                </Field>
                <Field label="Tu celular Yape (9 dígitos)">
                  <Input
                    type="tel"
                    maxLength={9}
                    required
                    value={yapePhone}
                    onChange={(e) => setYapePhone(e.target.value.replace(/\D/g, "").slice(0, 9))}
                    placeholder="987654321"
                  />
                </Field>
                <Field label="Código de aprobación (6 dígitos)">
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={yapeOtp}
                    onChange={(e) => setYapeOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="123456"
                    className="num text-center font-semibold tracking-[0.2em]"
                  />
                </Field>
              </div>

              {culqiMode === "sandbox" && (
                <p className="text-[11.5px] text-zinc-500">
                  Entorno de pruebas Culqi activo: cualquier código de 6 dígitos aprueba el pago al instante (usa{" "}
                  <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono">000000</code> para simular rechazo).
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] text-zinc-500">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Procesado vía Culqi · Conciliación automática
                </span>
                <Button
                  type="submit"
                  loading={chargingYape}
                  className="bg-brand-gradient-pill text-white hover:opacity-95"
                >
                  <Zap className="h-4 w-4" />
                  Pagar {money(Number(yapeAmount) || 0)} con Yape
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* MODO 2: YAPE / PLIN DIRECTO EN 3 PASOS (SIN COMISIÓN + LECTURA IA) */}
      {payMode === "direct" && (
        <form onSubmit={onSubmitManual} className="space-y-4">
          {/* Paso 1: Elegir billetera/banco + QR + Botones Copiar */}
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-4">
            <div className="mb-2.5 text-[12.5px] font-semibold text-zinc-900">
              Paso 1 · Elige tu billetera o banco y copia los datos
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {enabledPlatforms.map((p) => {
                const isSelected = selectedPlatform === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPlatform(p.id)}
                    className={`rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors ${
                      isSelected
                        ? p.id === "yape"
                          ? "bg-[#742284] text-white"
                          : p.id === "plin"
                            ? "bg-[#00A896] text-white"
                            : "bg-zinc-900 text-white"
                        : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200/70"
                    }`}
                  >
                    <div>{p.name}</div>
                    <div
                      className={`text-[11px] ${
                        isSelected ? "text-white/80" : "text-zinc-500"
                      }`}
                    >
                      {p.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>

            {activePlatform && (
              <div className="mt-3.5 flex flex-col gap-4 rounded-xl bg-zinc-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-2 text-[13px]">
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-zinc-400">
                    {activePlatform.accountLabel} · {companyName}
                  </div>
                  <div className="num text-[18px] font-bold text-zinc-900">
                    {activePlatform.accountValue}
                  </div>
                  {activePlatform.secondaryValue && (
                    <div className="num text-[12px] text-zinc-600">
                      CCI: {activePlatform.secondaryValue}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => copyText(activePlatform.accountValue.replace(/\s+/g, ""), "account")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[12px] font-medium text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-100"
                    >
                      {copiedKey === "account" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-zinc-500" />
                      )}
                      Copiar número
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(remainingBalance.toFixed(2), "amount")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-[12px] font-medium text-zinc-800 ring-1 ring-zinc-200 hover:bg-zinc-100"
                    >
                      {copiedKey === "amount" ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-zinc-500" />
                      )}
                      Copiar monto ({money(remainingBalance)})
                    </button>
                  </div>
                </div>

                {/* QR Oficial si está configurado para Yape/Plin */}
                {qrImageUrl && (
                  <div className="shrink-0 text-center">
                    <div className="inline-block overflow-hidden rounded-xl border border-zinc-200 bg-white p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={qrImageUrl}
                        alt={`QR ${activePlatform.name}`}
                        className="h-28 w-28 object-contain"
                      />
                    </div>
                    <div className="mt-1 text-[11px] font-medium text-zinc-500">
                      Escanea desde {activePlatform.name}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Paso 2 y 3: Subir captura + Autocompletado IA */}
          <div className="space-y-3 rounded-2xl border border-zinc-200/80 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[12.5px] font-semibold text-zinc-900">
                Paso 2 y 3 · Realiza el pago y sube tu captura
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-medium text-accent-700">
                <Sparkles className="h-3 w-3" />
                Lectura automática con IA
              </span>
            </div>

            <Field label="Captura o comprobante de Yape / Plin">
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-4 py-3 text-[13px] text-zinc-700 hover:border-accent-500 hover:bg-accent-50/40">
                <span className="inline-flex items-center gap-2 truncate">
                  {analyzingAi ? (
                    <Loader2 className="h-4 w-4 animate-spin text-accent-600" />
                  ) : (
                    <Upload className="h-4 w-4 text-accent-600" />
                  )}
                  <span className="truncate">
                    {analyzingAi
                      ? "Leyendo voucher con IA..."
                      : voucherFile
                        ? voucherFile.name
                        : "Selecciona la imagen de tu comprobante"}
                  </span>
                </span>
                <span className="ml-2 shrink-0 rounded-lg bg-zinc-900 px-2.5 py-1 text-[11.5px] font-medium text-white">
                  Subir
                </span>
                <input
                  type="file"
                  accept="image/*"
                  required
                  onChange={(e) => handleVoucherSelect(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
            </Field>

            {aiNote && (
              <div className="rounded-lg bg-violet-50 px-3 py-2 text-[12px] font-medium text-accent-800">
                {aiNote}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field label="Monto abonado (S/)">
                <Input
                  type="number"
                  step="0.01"
                  min={1}
                  required
                  value={voucherAmount}
                  onChange={(e) => setVoucherAmount(e.target.value)}
                  placeholder={remainingBalance.toFixed(2)}
                />
              </Field>
              <Field label="Billetera / Banco">
                <Input
                  required
                  value={voucherBank}
                  onChange={(e) => setVoucherBank(e.target.value)}
                  placeholder="Yape, Plin, BCP..."
                />
              </Field>
              <Field label="N° de operación">
                <Input
                  required
                  value={voucherRef}
                  onChange={(e) => setVoucherRef(e.target.value)}
                  placeholder="Ej. 00482910"
                />
              </Field>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="submit" loading={submittingManual}>
                <Receipt className="h-4 w-4" strokeWidth={1.75} />
                Enviar comprobante para verificación
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
