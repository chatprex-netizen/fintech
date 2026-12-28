"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

export function InteractiveRequirements({ items }: { items: string[] }) {
  const [checked, setChecked] = useState<boolean[]>(() => items.map(() => false));
  const readyCount = checked.filter(Boolean).length;
  const allReady = readyCount === items.length && items.length > 0;

  function toggle(idx: number) {
    setChecked((prev) => prev.map((v, i) => (i === idx ? !v : v)));
  }

  return (
    <div className="bg-brand-soft grid items-center gap-8 rounded-2xl p-6 sm:p-10 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-5">
        <div>
          <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-0.5 text-[12px] font-medium text-accent-700">
            <span className="num">{readyCount}/{items.length}</span> verificados
          </div>
          <h2 className="text-[22px] font-semibold tracking-tight text-zinc-900">Requisitos</h2>
          <p className="mt-1.5 text-[14px] text-zinc-600">
            Marca cada punto para confirmar que cumples con todo y comenzar tu solicitud hoy mismo.
          </p>
        </div>
        <Link
          href="/solicitar"
          className="bg-brand-gradient-pill inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-[13.5px] font-medium text-white transition-opacity hover:opacity-95"
        >
          {allReady ? "¡Cumples con todo! Solicitar ahora" : "Comenzar solicitud"}
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </Link>
      </div>

      <ul className="space-y-2.5 lg:col-span-7">
        {items.map((req, idx) => {
          const isChecked = checked[idx] ?? false;
          return (
            <li key={req}>
              <button
                type="button"
                onClick={() => toggle(idx)}
                className={`flex w-full items-start gap-3 rounded-xl px-3.5 py-2.5 text-left text-[14px] transition-colors ${
                  isChecked ? "bg-white text-zinc-900" : "bg-white/60 text-zinc-700 hover:bg-white/90"
                }`}
              >
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors ${
                    isChecked ? "bg-emerald-600 text-white" : "bg-accent-50 text-accent-700"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
                </span>
                <span className="flex-1">{req}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
