"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Banknote, CreditCard, RefreshCw, ShieldCheck, Smartphone, Wallet } from "lucide-react";
import { cn } from "@/lib/cn";
import type { PaymentPlatformConfig, PaymentPlatformId } from "@/lib/payment-config";

type ActionTab = "solicitar" | "pagar" | "extender";

const DEFAULT_PLATFORMS: PaymentPlatformConfig[] = [
  { id: "yape", name: "Yape", subtitle: "Pago inmediato sin comisiones", enabled: true, accountLabel: "Yape", accountValue: "" },
  { id: "plin", name: "Plin", subtitle: "Transferencia al instante", enabled: true, accountLabel: "Plin", accountValue: "" },
  { id: "transferencia", name: "Transferencia bancaria", subtitle: "BCP, Interbank, BBVA, Scotiabank", enabled: true, accountLabel: "Cuenta", accountValue: "" },
  { id: "ligo", name: "Ligo", subtitle: "Tarjeta o cuenta digital vía CCI", enabled: true, accountLabel: "Ligo", accountValue: "" },
  { id: "pagoefectivo", name: "PagoEfectivo", subtitle: "Código CIP en agentes y banca", enabled: true, accountLabel: "PagoEfectivo", accountValue: "" },
  { id: "deposito", name: "Depósito en agente", subtitle: "Ventanilla o agente autorizado", enabled: true, accountLabel: "Depósito", accountValue: "" },
];

export function PlatformActionsSection({
  mode = "public",
  hasActiveLoan = false,
  platforms,
  onSolicitar,
  onPagar,
  onSelectPlatform,
  onExtender,
}: {
  mode?: "public" | "portal";
  hasActiveLoan?: boolean;
  platforms?: PaymentPlatformConfig[];
  onSolicitar?: () => void;
  onPagar?: () => void;
  onSelectPlatform?: (platform: PaymentPlatformId) => void;
  onExtender?: () => void;
}) {
  const [active, setActive] = useState<ActionTab>("solicitar");
  const visiblePlatforms = (platforms ?? DEFAULT_PLATFORMS).filter((p) => p.enabled);

  return (
    <section className={mode === "public" ? "py-12 sm:py-16" : "rounded-xl bg-white p-5 sm:p-6"}>
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="text-[22px] font-semibold tracking-tight text-zinc-900 sm:text-[26px]">
          ¿Cómo prefieres gestionar tu préstamo y pago?
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed text-zinc-500">
          Ofrecemos múltiples plataformas para que realices tus pagos cómodamente desde donde estés. Tu seguridad es nuestra prioridad
        </p>

        <div className="mx-auto mt-6 grid max-w-xl grid-cols-3 rounded-full bg-zinc-100 p-1">
          {(
            [
              { id: "solicitar", label: "Solicitar" },
              { id: "pagar", label: "Pagar" },
              { id: "extender", label: "Extender" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActive(item.id)}
              className={cn(
                "h-10 rounded-full text-[13.5px] font-medium transition-colors",
                active === item.id
                  ? "bg-brand-gradient-pill text-white"
                  : "text-zinc-700 hover:text-zinc-900",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-brand-soft mt-6 rounded-xl p-5 sm:p-6">
        {active === "solicitar" && (
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-700">
                <Smartphone className="h-4 w-4" strokeWidth={1.75} />
                Evaluación 100 % digital y depósito directo
              </div>
              <h3 className="text-[16px] font-semibold text-zinc-900">
                {mode === "portal" && hasActiveLoan
                  ? "Tienes un préstamo vigente activo"
                  : "Solicita o renueva tu préstamo en minutos"}
              </h3>
              <p className="max-w-xl text-[13.5px] leading-relaxed text-zinc-600">
                {mode === "portal" && hasActiveLoan
                  ? "Solo se permite un préstamo vigente a la vez. Puedes pagar tu saldo, renovarlo o extender el plazo pagando únicamente los gastos e intereses."
                  : "Elige entre S/ 100 y S/ 1,000 hasta 30 días (o en cuotas próximamente). Recibe tu desembolso en BCP, Interbank, BBVA, Yape, Plin o Ligo."}
              </p>
            </div>
            {mode === "portal" && onSolicitar ? (
              <button
                type="button"
                onClick={onSolicitar}
                className="bg-brand-gradient-pill inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-[13.5px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95"
              >
                {hasActiveLoan ? "Renovar préstamo" : "Solicitar ahora"}
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <Link
                href="/solicitar"
                className="bg-brand-gradient-pill inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-[13.5px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95"
              >
                Solicitar préstamo
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        )}

        {active === "pagar" && (
          <div className="space-y-4">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-700">
                  <Wallet className="h-4 w-4" strokeWidth={1.75} />
                  Múltiples plataformas habilitadas
                </div>
                <h3 className="mt-1 text-[16px] font-semibold text-zinc-900">
                  Paga tus cuotas o cancela tu préstamo desde cualquier canal
                </h3>
              </div>
              {mode === "portal" && onPagar ? (
                <button
                  type="button"
                  onClick={onPagar}
                  disabled={!hasActiveLoan}
                  className="bg-brand-gradient-pill inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-[13.5px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95 disabled:opacity-40"
                >
                  <CreditCard className="h-4 w-4" />
                  Pagar y subir voucher
                </button>
              ) : (
                <Link
                  href="/pagar"
                  className="bg-brand-gradient-pill inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-[13.5px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95"
                >
                  Reportar pago
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-3">
              {visiblePlatforms.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    if (mode === "portal" && hasActiveLoan && onSelectPlatform) {
                      onSelectPlatform(p.id);
                    }
                  }}
                  className={cn(
                    "rounded-lg bg-white px-3.5 py-2.5 text-left transition-colors",
                    mode === "portal" && hasActiveLoan && onSelectPlatform
                      ? "cursor-pointer hover:bg-zinc-100"
                      : "cursor-default",
                  )}
                >
                  <div className="text-[13.5px] font-medium text-zinc-900">{p.name}</div>
                  <div className="text-[12px] text-zinc-500">{p.subtitle}</div>
                  {p.accountValue && (
                    <div className="mt-1 truncate text-[11.5px] font-medium text-zinc-700">
                      {p.accountValue}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {active === "extender" && (
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-700">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                Extiende tu plazo sin perder tus condiciones
              </div>
              <h3 className="text-[16px] font-semibold text-zinc-900">
                Extiende tu préstamo bajo las mismas condiciones
              </h3>
              <p className="max-w-xl text-[13.5px] leading-relaxed text-zinc-600">
                Si necesitas más tiempo, puedes extender tu préstamo manteniendo el mismo capital, tasa y cuotas, previo pago únicamente de los intereses y costos generados a través de Yape, Plin, transferencia, Ligo o PagoEfectivo.
              </p>
            </div>
            {mode === "portal" && onExtender ? (
              <button
                type="button"
                onClick={onExtender}
                disabled={!hasActiveLoan}
                className="bg-brand-gradient-pill inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-[13.5px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95 disabled:opacity-40"
              >
                <RefreshCw className="h-4 w-4" />
                Extender ahora
              </button>
            ) : (
              <Link
                href="/cuenta/login"
                className="bg-brand-gradient-pill inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-[13.5px] font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95"
              >
                <Banknote className="h-4 w-4" />
                Ingresar a Mi cuenta
              </Link>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
