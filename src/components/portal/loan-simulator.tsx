"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CalendarDays } from "lucide-react";
import { buildSchedule, CLIENT_AMOUNT_TIERS, effectiveMonthlyRate, LENDING_DEFAULTS, simulate, type CommercialLimits } from "@/lib/loan";
import { date, money, moneyShort } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";

type SingleTerm = "unico_semanal" | "unico_quincenal" | "unico_mensual";

const SINGLE_OPTIONS: { id: SingleTerm; label: string; days: number }[] = [
  { id: "unico_semanal", label: "7 días", days: 7 },
  { id: "unico_quincenal", label: "15 días", days: 15 },
  { id: "unico_mensual", label: "30 días", days: 30 },
];

export function LoanSimulator({
  limits = {
    minAmount: LENDING_DEFAULTS.minAmount,
    maxAmount: LENDING_DEFAULTS.maxAmount,
    minInstallments: LENDING_DEFAULTS.minInstallments,
    maxInstallments: LENDING_DEFAULTS.maxInstallments,
    monthlyRate: LENDING_DEFAULTS.monthlyRate,
    adminFee: LENDING_DEFAULTS.adminFee,
    igvRate: LENDING_DEFAULTS.igvRate,
  },
}: {
  limits?: CommercialLimits;
}) {
  const router = useRouter();
  const [amount, setAmount] = useState(() => Math.max(limits.minAmount, Math.min(limits.maxAmount, 400)));
  const [singleTerm, setSingleTerm] = useState<SingleTerm>("unico_mensual");

  const frequency = singleTerm;
  const effectiveInstallments = 1;
  const sim = simulate(amount, effectiveInstallments, undefined, frequency, limits.adminFee, limits.igvRate);
  const schedulePreview = useMemo(
    () =>
      buildSchedule({
        principal: amount,
        monthlyRate: effectiveMonthlyRate(frequency, undefined, amount),
        installments: effectiveInstallments,
        frequency,
        fee: limits.adminFee,
        igvRate: limits.igvRate,
        startDate: new Date(),
      }),
    [amount, effectiveInstallments, frequency, limits.adminFee, limits.igvRate],
  );
  const activeTier = CLIENT_AMOUNT_TIERS.find((t) => amount <= t.maxAmount) ?? CLIENT_AMOUNT_TIERS[CLIENT_AMOUNT_TIERS.length - 1]!;

  const handleApply = () => {
    const reqAmount = Math.min(amount, LENDING_DEFAULTS.newClientMaxAmount);
    router.push(`/solicitar?monto=${reqAmount}&cuotas=1&modalidad=${frequency}`);
  };

  return (
    <div className="surface bg-zinc-50 p-4 sm:p-5">
      <div className="space-y-3.5">
        {/* Plazo */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[12.5px] font-medium text-zinc-700">Elige tu plazo</span>
            <span className="rounded-full bg-accent-50 px-2 py-0.5 text-[11px] font-medium text-accent-700">
              Plazo máx. 30 días
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-200/70 p-1">
            {SINGLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSingleTerm(opt.id)}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[12px] transition-colors",
                  singleTerm === opt.id
                    ? "bg-white font-medium text-zinc-900"
                    : "text-zinc-600 hover:text-zinc-900",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Monto */}
        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <label htmlFor="sim-amount" className="text-[13px] font-medium text-zinc-800">
              ¿Cuánto necesitas?
            </label>
            <div className="text-right">
              <span className="num text-[20px] font-semibold tracking-tight text-zinc-900">
                {moneyShort(amount)}
              </span>
            </div>
          </div>
          <input
            id="sim-amount"
            type="range"
            min={limits.minAmount}
            max={limits.maxAmount}
            step={50}
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            className="h-2 w-full cursor-pointer appearance-none rounded-full bg-zinc-200 accent-accent-600"
          />
          <div className="num mt-1.5 flex justify-between text-[12px] text-zinc-400">
            <span>{moneyShort(limits.minAmount)}</span>
            <span>{moneyShort(limits.maxAmount)}</span>
          </div>
          <p className="mt-2 text-[11.5px] text-zinc-500">
            Nivel requerido: <strong className="text-zinc-800">{activeTier.label}</strong>
            {amount > LENDING_DEFAULTS.newClientMaxAmount && " · Nuevos solicitan hasta S/ 400"}
          </p>
        </div>

        {/* Resultado resumido */}
        <div className="rounded-xl bg-white p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-[12.5px] text-zinc-600">Total al vencimiento</span>
            <span className="num text-fintech-gradient text-[24px] font-bold tracking-tight">
              {money(sim.payment)}
            </span>
          </div>
          {schedulePreview.length > 0 && (
            <div className="mt-2.5 border-t border-zinc-100 pt-2.5 text-[11.5px] text-zinc-500">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-accent-600" />
                Vencimiento estimado: <strong className="text-zinc-800">{date(schedulePreview[0]!.dueDate)}</strong>
              </span>
            </div>
          )}
        </div>

        <Button onClick={handleApply} size="md" className="bg-brand-gradient-pill w-full justify-center text-white hover:opacity-95">
          {amount > LENDING_DEFAULTS.newClientMaxAmount
            ? "Solicitar (hasta S/ 400 como nuevo)"
            : "Solicitar ahora"}
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </Button>

        <p className="text-center text-[11.5px] text-zinc-500">
          1er préstamo máx. S/ 400 · 2do S/ 600 · 3ro S/ 800 · Puntuales hasta S/ 1,000
        </p>
      </div>
    </div>
  );
}
