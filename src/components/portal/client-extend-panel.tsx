"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  Zap,
} from "lucide-react";
import { money } from "@/lib/format";
import type { PaymentPlatformConfig } from "@/lib/payment-config";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

type Props = {
  loanId: string;
  loanCode: string;
  principal: number;
  totalCharges: number;
  missingForExtension: number;
  clientPhone: string;
  companyName: string;
  culqiMode: "sandbox" | "live";
  yapeQrUrl?: string;
  plinQrUrl?: string;
  platforms: PaymentPlatformConfig[];
  onExtended: (whatsappConfirmUrl?: string | null) => void;
};

export function ClientExtendPanel({
  loanId,
  loanCode,
  principal,
  totalCharges,
  missingForExtension,
  clientPhone,
  companyName,
  culqiMode,
  yapeQrUrl,
  plinQrUrl,
  platforms,
  onExtended,
}: Props) {
  const toast = useToast();
  const needsPayment = missingForExtension > 0.01;
  const [payMode, setPayMode] = useState<"instant" | "direct">("instant");

  // Yape instantáneo (Culqi)
  const [yapePhone, setYapePhone] = useState(() => clientPhone.replace(/\D/g, "").slice(-9));
  const [yapeOtp, setYapeOtp] = useState("");

  // Pago directo (sin comisión)
  const enabledPlatforms = platforms.filter((p) => p.enabled);
  const [extPlatform, setExtPlatform] = useState(enabledPlatforms[0]?.id ?? "yape");
  const [extRef, setExtRef] = useState("");
  const [extVoucher, setExtVoucher] = useState<File | null>(null);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [aiNote, setAiNote] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const activePlatform =
    enabledPlatforms.find((p) => p.id === extPlatform) ?? enabledPlatforms[0];
  const qrImageUrl =
    extPlatform === "yape" ? yapeQrUrl : extPlatform === "plin" ? plinQrUrl : undefined;

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast("Copiado al portapapeles");
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast("No se pudo copiar", "error");
    }
  }

  async function handleVoucherSelect(file: File | null) {
    setExtVoucher(file);
    setAiNote(null);
    if (!file) return;
    setAnalyzingAi(true);
    try {
      const fd = new FormData();
      fd.set("voucher", file);
      const res = await fetch("/api/public/payments/analyze-voucher", { method: "POST", body: fd });
      const data = await res.json();
      if (res.ok && data?.reference) {
        setExtRef(String(data.reference));
        setAiNote(`IA detectó N° de operación ${data.reference}. Verifica y confirma.`);
      }
    } catch {
      // silencioso
    } finally {
      setAnalyzingAi(false);
    }
  }

  async function submitInstantExtend(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    const waWin = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;
    try {
      const res = await fetch("/api/cuenta/extend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          loanId,
          instantYape: true,
          yapePhone,
          yapeOtp,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "No se pudo completar la extensión");
      toast(
        json.activatedInstantly
          ? `¡Extensión ${json.loan?.code || ""} activada al instante!`
          : "Extensión registrada correctamente",
      );
      if (json.whatsappConfirmUrl) {
        if (waWin && !waWin.closed) {
          waWin.location.href = json.whatsappConfirmUrl;
        } else {
          window.open(json.whatsappConfirmUrl, "_blank", "noopener,noreferrer");
        }
      } else {
        waWin?.close();
      }
      setYapeOtp("");
      onExtended(json.whatsappConfirmUrl ?? null);
    } catch (err) {
      waWin?.close();
      toast(err instanceof Error ? err.message : "Error procesando extensión", "error");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitDirectExtend(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    const waWin = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;
    try {
      const fd = new FormData();
      fd.set("loanId", loanId);
      if (needsPayment) {
        fd.set("paymentAmount", missingForExtension.toFixed(2));
        fd.set("paymentMethod", extPlatform);
        fd.set("paymentReference", extRef);
        if (activePlatform) fd.set("bankName", activePlatform.name);
        if (extVoucher) fd.set("voucher", extVoucher);
      }
      const res = await fetch("/api/cuenta/extend", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "No se pudo solicitar la extensión");
      toast(
        json.activatedInstantly
          ? "¡Extensión activada bajo las mismas condiciones!"
          : "Comprobante enviado. Tu extensión quedará activa tras verificación.",
      );
      if (json.whatsappConfirmUrl) {
        if (waWin && !waWin.closed) {
          waWin.location.href = json.whatsappConfirmUrl;
        } else {
          window.open(json.whatsappConfirmUrl, "_blank", "noopener,noreferrer");
        }
      } else {
        waWin?.close();
      }
      onExtended(json.whatsappConfirmUrl ?? null);
    } catch (err) {
      waWin?.close();
      toast(err instanceof Error ? err.message : "Error al extender el préstamo", "error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Resumen de condiciones de extensión */}
      <div className="grid grid-cols-2 gap-3 rounded-xl bg-zinc-50 p-4 text-[13px] sm:grid-cols-3">
        <div>
          <span className="block text-zinc-400">Préstamo actual</span>
          <span className="num font-semibold text-zinc-900">{loanCode}</span>
        </div>
        <div>
          <span className="block text-zinc-400">Capital que se mantiene</span>
          <span className="num font-semibold text-zinc-900">{money(principal)}</span>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <span className="block text-zinc-400">Gastos e intereses a pagar hoy</span>
          <span className="num text-[16px] font-bold text-[#833AB4]">
            {money(needsPayment ? missingForExtension : 0)}
          </span>
        </div>
      </div>

      {/* Si ya cubrió gastos e intereses */}
      {!needsPayment ? (
        <form onSubmit={submitDirectExtend} className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50 p-4 text-[13px] text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              Ya cubriste el 100 % de los intereses y gastos ({money(totalCharges)}). Puedes activar tu
              extensión ahora mismo bajo las mismas condiciones.
            </span>
          </div>
          <div className="flex justify-end">
            <Button type="submit" loading={submitting} className="bg-brand-gradient-pill text-white">
              <RefreshCw className="h-4 w-4" />
              Activar extensión ahora
            </Button>
          </div>
        </form>
      ) : (
        /* Activación automática del pago de gastos e intereses */
        <div className="space-y-4">
          <div className="rounded-xl border border-[#833AB4]/20 bg-[#833AB4]/5 px-4 py-3 text-[13px] text-zinc-800">
            <strong className="text-[#833AB4]">Pago de gastos e intereses activado:</strong> Para extender tu
            plazo sin cambiar tus condiciones, abona ahora exactamente{" "}
            <strong className="num text-zinc-950">{money(missingForExtension)}</strong>.
          </div>

          {/* Selector de modalidad de pago */}
          <div className="grid grid-cols-1 gap-2 rounded-2xl bg-zinc-100 p-1.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setPayMode("instant")}
              className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-all ${
                payMode === "instant" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#742284] text-white">
                  <Zap className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[13px] font-semibold">Yape al instante</div>
                  <div className="text-[11px] text-zinc-500">Paga y extiende en el acto</div>
                </div>
              </div>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                Inmediato
              </span>
            </button>

            <button
              type="button"
              onClick={() => setPayMode("direct")}
              className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left transition-all ${
                payMode === "direct" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white">
                  <QrCode className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-[13px] font-semibold">Yape / Plin directo</div>
                  <div className="text-[11px] text-zinc-500">Sin comisión · Con captura</div>
                </div>
              </div>
              <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-semibold text-accent-700">
                0 % com.
              </span>
            </button>
          </div>

          {payMode === "instant" ? (
            <form
              onSubmit={submitInstantExtend}
              className="space-y-4 rounded-2xl border border-zinc-200/80 bg-white p-4"
            >
              <div className="rounded-xl bg-[#742284]/5 p-3 text-[12px] text-zinc-700">
                <div className="mb-1 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#742284]">
                    <Smartphone className="h-4 w-4" />
                    Abre Yape → “Aprobar compras” → ingresa el código de 6 dígitos
                  </span>
                  {culqiMode === "sandbox" && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                      Sandbox
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field label="Gastos e intereses (S/)">
                  <Input
                    value={money(missingForExtension)}
                    disabled
                    className="num font-semibold text-zinc-900"
                  />
                </Field>
                <Field label="Tu celular Yape">
                  <Input
                    type="tel"
                    maxLength={9}
                    required
                    value={yapePhone}
                    onChange={(e) => setYapePhone(e.target.value.replace(/\D/g, "").slice(0, 9))}
                    placeholder="987654321"
                  />
                </Field>
                <Field label="Código aprobación (6 dígitos)">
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

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] text-zinc-500">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Cierra {loanCode} y activa tu extensión al instante
                </span>
                <Button
                  type="submit"
                  loading={submitting}
                  className="bg-brand-gradient-pill text-white hover:opacity-95"
                >
                  <Zap className="h-4 w-4" />
                  Pagar {money(missingForExtension)} y extender ahora
                </Button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={submitDirectExtend}
              className="space-y-4 rounded-2xl border border-zinc-200/80 bg-white p-4"
            >
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {enabledPlatforms.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setExtPlatform(p.id)}
                    className={`rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors ${
                      extPlatform === p.id
                        ? p.id === "yape"
                          ? "bg-[#742284] text-white"
                          : p.id === "plin"
                            ? "bg-[#00A896] text-white"
                            : "bg-zinc-900 text-white"
                        : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200/70"
                    }`}
                  >
                    {p.name}
                  </button>
                ))}
              </div>

              {activePlatform && (
                <div className="flex flex-col gap-3 rounded-xl bg-zinc-50 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5 text-[13px]">
                    <div className="text-[11px] font-semibold uppercase text-zinc-400">
                      {activePlatform.accountLabel} · {companyName}
                    </div>
                    <div className="num text-[17px] font-bold text-zinc-900">
                      {activePlatform.accountValue}
                    </div>
                    <div className="flex flex-wrap gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => copyText(activePlatform.accountValue.replace(/\s+/g, ""), "ext-acc")}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-medium text-zinc-800 ring-1 ring-zinc-200"
                      >
                        {copiedKey === "ext-acc" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 text-zinc-500" />}
                        Copiar número
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(missingForExtension.toFixed(2), "ext-amt")}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11.5px] font-medium text-zinc-800 ring-1 ring-zinc-200"
                      >
                        {copiedKey === "ext-amt" ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 text-zinc-500" />}
                        Copiar monto ({money(missingForExtension)})
                      </button>
                    </div>
                  </div>
                  {qrImageUrl && (
                    <div className="shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={qrImageUrl} alt="QR de pago" className="h-24 w-24 rounded-lg border bg-white p-1.5 object-contain" />
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Captura del pago (lectura IA)">
                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-zinc-300 bg-zinc-50 px-3 py-2 text-[12.5px] text-zinc-700 hover:border-accent-500">
                    <span className="inline-flex items-center gap-2 truncate">
                      {analyzingAi ? (
                        <Loader2 className="h-4 w-4 animate-spin text-accent-600" />
                      ) : (
                        <Upload className="h-4 w-4 text-accent-600" />
                      )}
                      <span className="truncate">
                        {analyzingAi ? "Leyendo..." : extVoucher ? extVoucher.name : "Subir comprobante"}
                      </span>
                    </span>
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent-600" />
                    <input
                      type="file"
                      accept="image/*"
                      required
                      onChange={(e) => handleVoucherSelect(e.target.files?.[0] ?? null)}
                      className="sr-only"
                    />
                  </label>
                </Field>
                <Field label="N° de operación">
                  <Input
                    required
                    value={extRef}
                    onChange={(e) => setExtRef(e.target.value)}
                    placeholder="Ej. 00482910"
                  />
                </Field>
              </div>

              {aiNote && (
                <div className="rounded-lg bg-violet-50 px-3 py-1.5 text-[11.5px] font-medium text-accent-800">
                  {aiNote}
                </div>
              )}

              <div className="flex justify-end">
                <Button type="submit" loading={submitting}>
                  <RefreshCw className="h-4 w-4" />
                  Enviar pago ({money(missingForExtension)}) y extender
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
