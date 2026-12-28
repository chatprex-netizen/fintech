"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Pestañas tipo segmento (fondo gris suave, activa en blanco). */
export function Tabs<T extends string>({
  value,
  onChange,
  items,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { id: T; label: ReactNode; count?: number }[];
  className?: string;
}) {
  return (
    <div className={cn("inline-flex flex-wrap gap-0.5 rounded-lg bg-accent-50/60 p-0.5", className)}>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => onChange(it.id)}
          className={cn(
            "focus-ring inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-[13px] transition-colors",
            value === it.id ? "bg-white font-medium text-accent-700 shadow-xs" : "text-zinc-600 hover:text-accent-700",
          )}
        >
          {it.label}
          {it.count !== undefined && (
            <span className={cn("num text-[12px]", value === it.id ? "text-accent-600" : "text-zinc-400")}>{it.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Pestañas tipo subrayado, para secciones de una ficha. */
export function UnderlineTabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { id: T; label: ReactNode; count?: number }[];
}) {
  return (
    <div className="scrollbar-thin flex gap-5 overflow-x-auto">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => onChange(it.id)}
          className={cn(
            "relative whitespace-nowrap pb-2.5 text-[13.5px] transition-colors",
            value === it.id ? "font-medium text-accent-700" : "text-zinc-500 hover:text-accent-700",
          )}
        >
          {it.label}
          {it.count !== undefined && (
            <span className={cn("num ml-1.5 text-[12px]", value === it.id ? "text-accent-600" : "text-zinc-400")}>{it.count}</span>
          )}
          {value === it.id && <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-accent-600" />}
        </button>
      ))}
    </div>
  );
}
