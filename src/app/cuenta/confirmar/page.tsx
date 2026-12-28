"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { PortalLogo } from "@/components/portal/portal-chrome";

function ConfirmEmailContent() {
  const params = useSearchParams();
  const token = params.get("token") || "";
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("Validando tu correo electrónico...");
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Falta el token de confirmación en el enlace.");
      return;
    }
    let cancelled = false;
    fetch(`/api/client-auth/confirm-email?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = (await res.json()) as { confirmed?: boolean; name?: string; error?: string };
        if (cancelled) return;
        if (res.ok && data.confirmed) {
          setStatus("ok");
          setName(data.name ?? null);
          setMessage("Tu correo fue confirmado y tu acceso a Fintech ya está habilitado.");
        } else {
          setStatus("error");
          setMessage(data.error || "No se pudo confirmar tu correo.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
          setMessage("Error de red al confirmar tu correo.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="bg-brand-soft flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200/80 bg-white p-7 text-center shadow-sm">
        <div className="mb-5 flex justify-center">
          <PortalLogo />
        </div>

        {status === "loading" && (
          <div className="space-y-3 py-4">
            <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#833AB4]" />
            <h1 className="text-[18px] font-semibold text-zinc-900">Confirmando tu correo...</h1>
            <p className="text-[13.5px] text-zinc-500">{message}</p>
          </div>
        )}

        {status === "ok" && (
          <div className="space-y-4 py-2">
            <CheckCircle2 className="mx-auto h-11 w-11 text-emerald-600" />
            <h1 className="text-[20px] font-semibold text-zinc-900">
              {name ? `¡Bienvenido, ${name.split(" ")[0]}!` : "¡Correo confirmado!"}
            </h1>
            <p className="text-[13.5px] leading-relaxed text-zinc-600">{message}</p>
            <div className="pt-2">
              <Link
                href="/cuenta"
                className="bg-brand-gradient-pill inline-flex h-11 w-full items-center justify-center rounded-xl px-5 text-[14px] font-medium text-white transition-all hover:opacity-95"
              >
                Ingresar a Mi cuenta
              </Link>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-4 py-2">
            <XCircle className="mx-auto h-11 w-11 text-red-500" />
            <h1 className="text-[19px] font-semibold text-zinc-900">No pudimos confirmar el enlace</h1>
            <p className="text-[13.5px] leading-relaxed text-zinc-600">{message}</p>
            <div className="pt-2">
              <Link
                href="/cuenta/login"
                className="bg-brand-gradient-pill inline-flex h-11 w-full items-center justify-center rounded-xl px-5 text-[14px] font-medium text-white transition-all hover:opacity-95"
              >
                Ir a iniciar sesión
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ConfirmarCorreoPage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-[13px] text-zinc-500">Cargando...</div>}>
      <ConfirmEmailContent />
    </Suspense>
  );
}
