"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { PortalLogo } from "@/components/portal/portal-chrome";
import { OtpStep } from "@/components/portal/otp-step";
import { normalizePhone } from "@/lib/validation";

function ClientLoginContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "activate">("login");

  const [dni, setDni] = useState(() => params.get("dni")?.replace(/\D/g, "").slice(0, 8) ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [needsEmailConfirm, setNeedsEmailConfirm] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendOk, setResendOk] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Activación para cuentas sin contraseña
  const [phone, setPhone] = useState("");
  const [verifiedPhone, setVerifiedPhone] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [newPassword, setNewPassword] = useState("");

  async function submitLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNeedsEmailConfirm(false);
    setResendOk(null);
    setLoading(true);
    try {
      await api("/api/client-auth/login", { method: "POST", json: { dni, password } });
      router.push("/cuenta");
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No se pudo iniciar sesión";
      setError(msg);
      if (msg.toLowerCase().includes("confirmar tu correo")) {
        setNeedsEmailConfirm(true);
      }
      setLoading(false);
    }
  }

  async function handleResendEmail() {
    if (!dni || dni.length !== 8) return;
    setResendingEmail(true);
    setResendOk(null);
    try {
      await api("/api/client-auth/resend-confirmation", { method: "POST", json: { dni } });
      setResendOk("Te reenviamos el enlace de confirmación a tu correo y te avisamos por WhatsApp.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo reenviar el correo");
    } finally {
      setResendingEmail(false);
    }
  }

  async function submitActivate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!verificationToken) {
      setError("Verifica tu celular con el código OTP primero.");
      return;
    }
    if (newPassword.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres.");
      return;
    }
    setLoading(true);
    try {
      await api("/api/client-auth/reset-password", {
        method: "POST",
        json: {
          dni,
          phone: verifiedPhone || phone,
          verificationToken,
          password: newPassword,
        },
      });
      router.push("/cuenta");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo activar tu acceso");
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <Tabs
        value={mode}
        onChange={(v) => {
          setMode(v);
          setError(null);
        }}
        items={[
          { id: "login", label: "Ingresar" },
          { id: "activate", label: "Recuperar / activar" },
        ]}
      />

      {mode === "login" ? (
        <form onSubmit={submitLogin} className="space-y-4">
          <Field label="DNI">
            <Input
              inputMode="numeric"
              maxLength={8}
              placeholder="8 dígitos"
              value={dni}
              onChange={(e) => setDni(e.target.value.replace(/\D/g, "").slice(0, 8))}
              required
            />
          </Field>
          <Field label="Contraseña" error={error}>
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          {needsEmailConfirm && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-[12.5px] text-amber-900">
              <p>Confirma tu correo electrónico para habilitar el acceso.</p>
              <button
                type="button"
                disabled={resendingEmail}
                onClick={handleResendEmail}
                className="mt-1.5 font-semibold text-[#833AB4] hover:underline disabled:opacity-50"
              >
                {resendingEmail ? "Reenviando..." : "Reenviar enlace de confirmación al correo"}
              </button>
              {resendOk && <p className="mt-1 text-emerald-700">{resendOk}</p>}
            </div>
          )}
          <div className="text-right">
            <button
              type="button"
              onClick={() => {
                setMode("activate");
                setError(null);
              }}
              className="text-[12.5px] text-zinc-500 hover:text-zinc-900 hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </button>
          </div>
          <Button type="submit" size="lg" className="w-full justify-center" loading={loading}>
            Ingresar a Mi cuenta
          </Button>
        </form>
      ) : (
        <form onSubmit={submitActivate} className="space-y-4">
          <p className="text-[13px] text-zinc-500">
            Ingresa tu DNI y verifica tu celular registrado por WhatsApp para crear o restablecer tu contraseña.
          </p>
          <Field label="DNI registrado">
            <Input
              inputMode="numeric"
              maxLength={8}
              placeholder="8 dígitos"
              value={dni}
              onChange={(e) => setDni(e.target.value.replace(/\D/g, "").slice(0, 8))}
              required
            />
          </Field>
          <OtpStep
            phone={phone}
            verificationToken={verificationToken}
            verifiedPhone={verifiedPhone}
            onPhoneChange={(p) => {
              setPhone(p);
              if (normalizePhone(p) !== verifiedPhone) {
                setVerificationToken("");
                setVerifiedPhone("");
              }
            }}
            onVerified={(norm, token) => {
              setVerifiedPhone(norm);
              setVerificationToken(token);
            }}
          />
          <Field label="Nueva contraseña" hint="Mínimo 6 caracteres" error={error}>
            <Input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" size="lg" className="w-full justify-center" loading={loading}>
            Crear contraseña y entrar
          </Button>
        </form>
      )}
    </div>
  );
}

export default function ClientLoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <PortalLogo />
        </div>
        <div className="surface p-7">
          <h1 className="text-[18px] font-semibold tracking-tight text-zinc-900">Mi cuenta</h1>
          <p className="mb-5 mt-1 text-[13.5px] text-zinc-500">
            Consulta tu préstamo, actualiza tus datos o solicita una renovación.
          </p>
          <Suspense>
            <ClientLoginContent />
          </Suspense>
        </div>
        <p className="mt-6 text-center text-[13px] text-zinc-500">
          ¿Aún no estás registrado?{" "}
          <Link href="/solicitar" className="font-medium text-zinc-900 underline underline-offset-4">
            Solicitar préstamo
          </Link>
        </p>
      </div>
    </div>
  );
}
