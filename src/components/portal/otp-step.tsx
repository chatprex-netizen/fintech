"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, MessageCircle } from "lucide-react";
import { normalizePhone } from "@/lib/validation";
import { phone as formatPhone } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";

type OtpStepProps = {
  phone: string;
  verificationToken: string;
  verifiedPhone: string;
  onPhoneChange: (phone: string) => void;
  onVerified: (phone: string, token: string) => void;
};

export function OtpStep({
  phone,
  verificationToken,
  verifiedPhone,
  onPhoneChange,
  onVerified,
}: OtpStepProps) {
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [codeSent, setCodeSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const normalized = normalizePhone(phone);
  const isAlreadyVerified = Boolean(verificationToken && normalized && verifiedPhone === normalized);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => {
      setCountdown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [countdown]);

  const sendOtp = async () => {
    setError(null);
    if (!normalized) {
      setError("Ingresa un número de celular peruano válido (9 dígitos, empieza en 9).");
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/public/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: normalized }),
      });
      const json = (await res.json()) as { sent?: boolean; devCode?: string; error?: string };
      if (!res.ok) {
        setError(json.error ?? "No se pudo enviar el código.");
        return;
      }
      setCodeSent(true);
      setCountdown(60);
      setDevCode(json.devCode ?? null);
      setDigits(["", "", "", "", "", ""]);
      setTimeout(() => inputRefs.current[0]?.focus(), 50);
    } catch {
      setError("Error de conexión al enviar el código.");
    } finally {
      setSending(false);
    }
  };

  const verifyOtp = async (codeStr: string) => {
    if (!normalized || codeStr.length !== 6) return;
    setError(null);
    setVerifying(true);
    try {
      const res = await fetch("/api/public/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: normalized, code: codeStr }),
      });
      const json = (await res.json()) as { verificationToken?: string; error?: string };
      if (!res.ok || !json.verificationToken) {
        setError(json.error ?? "Código incorrecto.");
        return;
      }
      onVerified(normalized, json.verificationToken);
    } catch {
      setError("Error de conexión al verificar el código.");
    } finally {
      setVerifying(false);
    }
  };

  const handleDigitChange = (index: number, rawVal: string) => {
    const clean = rawVal.replace(/\D/g, "");
    if (!clean) {
      const next = [...digits];
      next[index] = "";
      setDigits(next);
      return;
    }

    // Si pegó varios dígitos
    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split("");
      const next = ["", "", "", "", "", ""];
      chars.forEach((ch, i) => {
        next[i] = ch;
      });
      setDigits(next);
      const focusIdx = Math.min(5, chars.length);
      inputRefs.current[focusIdx]?.focus();
      if (chars.length === 6) {
        void verifyOtp(next.join(""));
      }
      return;
    }

    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
    const full = next.join("");
    if (full.length === 6) {
      void verifyOtp(full);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    pasted.split("").forEach((ch, i) => {
      next[i] = ch;
    });
    setDigits(next);
    inputRefs.current[Math.min(5, pasted.length)]?.focus();
    if (pasted.length === 6) {
      void verifyOtp(pasted);
    }
  };

  return (
    <div className="space-y-5">
      <Field
        label="Número de celular (WhatsApp)"
        hint="Te enviaremos un código de 6 dígitos por WhatsApp."
      >
        <div className="flex gap-2">
          <div className="flex h-10 shrink-0 items-center rounded-lg bg-zinc-100/70 px-3 text-[13.5px] font-medium text-zinc-600">
            +51
          </div>
          <Input
            type="tel"
            inputMode="numeric"
            placeholder="987 654 321"
            value={phone}
            onChange={(e) => {
              onPhoneChange(e.target.value);
              setError(null);
            }}
            aria-label="Número de celular peruano"
          />
        </div>
      </Field>

      {isAlreadyVerified ? (
        <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4 text-[13.5px] text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" strokeWidth={1.75} />
          <div>
            <p className="font-medium">Celular verificado</p>
            <p className="text-[12.5px] text-emerald-700">
              {formatPhone(verifiedPhone)} validado correctamente. Puedes continuar.
            </p>
          </div>
        </div>
      ) : (
        <>
          {!codeSent ? (
            <Button onClick={sendOtp} loading={sending} className="w-full justify-center" size="lg">
              <MessageCircle className="h-4 w-4" strokeWidth={1.75} />
              Enviar código por WhatsApp
            </Button>
          ) : (
            <div className="space-y-4 rounded-xl bg-zinc-50 p-5">
              <div>
                <p className="text-[13.5px] font-medium text-zinc-900">
                  Ingresa el código de 6 dígitos
                </p>
                <p className="mt-0.5 text-[12.5px] text-zinc-500">
                  Enviado a {normalized ? formatPhone(normalized) : phone}
                </p>
              </div>

              {devCode && (
                <p className="rounded-lg bg-accent-50 px-3 py-2 text-[12.5px] text-accent-700">
                  Modo prueba: tu código es <span className="num font-semibold">{devCode}</span>
                </p>
              )}

              <div className="flex justify-between gap-2">
                {digits.map((d, i) => (
                  <input
                    key={i}
                    ref={(el) => {
                      inputRefs.current[i] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={d}
                    onChange={(e) => handleDigitChange(i, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(i, e)}
                    onPaste={handlePaste}
                    aria-label={`Dígito ${i + 1} del código`}
                    className="num focus-ring h-12 w-full max-w-[48px] rounded-lg bg-white text-center text-[18px] font-semibold text-zinc-900 focus:ring-2 focus:ring-accent-500/30"
                  />
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={sendOtp}
                  disabled={countdown > 0 || sending}
                  className="text-[13px] font-medium text-zinc-600 transition-colors hover:text-zinc-900 disabled:cursor-not-allowed disabled:text-zinc-400"
                >
                  {countdown > 0 ? `Reenviar en ${countdown} s` : "Reenviar código"}
                </button>

                <Button
                  size="sm"
                  loading={verifying}
                  disabled={digits.join("").length !== 6}
                  onClick={() => void verifyOtp(digits.join(""))}
                >
                  Verificar código
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {error && <p className="text-[13px] text-red-600">{error}</p>}
    </div>
  );
}
