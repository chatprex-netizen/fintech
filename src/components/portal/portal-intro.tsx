"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Animación breve de bienvenida al cargar el portal público de Fintech (~650 ms).
 * Se desvanece automáticamente y no bloquea la interacción tras finalizar.
 */
export function PortalIntro() {
  const [phase, setPhase] = useState<"show" | "fade" | "gone">("show");

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase("gone");
      return;
    }
    const t1 = setTimeout(() => setPhase("fade"), 450);
    const t2 = setTimeout(() => setPhase("gone"), 800);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-white/95 backdrop-blur-sm transition-opacity duration-350",
        phase === "fade" ? "opacity-0" : "opacity-100",
      )}
    >
      <div className="flex flex-col items-center gap-3">
        <div className="bg-fintech-hero-gradient flex h-14 w-14 animate-bounce items-center justify-center rounded-2xl text-[24px] font-bold text-white shadow-lg">
          F
        </div>
        <div className="text-fintech-gradient text-[15px] font-semibold tracking-tight">
          Fintech
        </div>
      </div>
    </div>
  );
}
