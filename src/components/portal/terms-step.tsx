"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Checkbox } from "@/components/ui/input";
import { TermsContent } from "./terms-content";

type TermsStepProps = {
  termsAccepted: boolean;
  dataPrivacyAccepted: boolean;
  whatsappAccepted: boolean;
  marketingAccepted: boolean;
  onChange: (patch: {
    termsAccepted?: boolean;
    dataPrivacyAccepted?: boolean;
    whatsappAccepted?: boolean;
    marketingAccepted?: boolean;
  }) => void;
};

export function TermsStep({
  termsAccepted,
  dataPrivacyAccepted,
  whatsappAccepted,
  marketingAccepted,
  onChange,
}: TermsStepProps) {
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [hasScrolledToEnd, setHasScrolledToEnd] = useState(termsAccepted);

  useEffect(() => {
    if (hasScrolledToEnd) return;
    const sentinel = sentinelRef.current;
    const root = scrollBoxRef.current;
    if (!sentinel || !root) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setHasScrolledToEnd(true);
        }
      },
      { root, threshold: 0.5 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasScrolledToEnd]);

  const handleScroll = () => {
    if (hasScrolledToEnd) return;
    const el = scrollBoxRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 20) {
      setHasScrolledToEnd(true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[12.5px] text-zinc-500">
          <span>Lee el documento completo para continuar</span>
          {!hasScrolledToEnd && (
            <span className="text-amber-700">Desplázate hasta el final</span>
          )}
        </div>

        <div
          ref={scrollBoxRef}
          onScroll={handleScroll}
          tabIndex={0}
          aria-label="Texto completo de términos y condiciones"
          className="scrollbar-thin max-h-60 overflow-y-auto rounded-xl bg-zinc-50 p-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-500/30"
        >
          <TermsContent />
          <div ref={sentinelRef} className="h-2 w-full" aria-hidden="true" />
        </div>
      </div>

      <div className="space-y-3.5 rounded-xl bg-zinc-50 p-4">
        <Checkbox
          checked={termsAccepted}
          disabled={!hasScrolledToEnd}
          onChange={(v) => onChange({ termsAccepted: v })}
          label={
            <span>
              He leído y acepto los{" "}
              <Link
                href="/terminos"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-700 underline underline-offset-2"
              >
                términos y condiciones
              </Link>{" "}
              (obligatorio).
            </span>
          }
        />

        <Checkbox
          checked={dataPrivacyAccepted}
          onChange={(v) => onChange({ dataPrivacyAccepted: v })}
          label={
            <span>
              Autorizo el tratamiento de mis datos personales conforme a la Ley N.º 29733 y la{" "}
              <Link
                href="/privacidad"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-700 underline underline-offset-2"
              >
                política de privacidad
              </Link>{" "}
              (obligatorio).
            </span>
          }
        />

        <Checkbox
          checked={whatsappAccepted}
          onChange={(v) => onChange({ whatsappAccepted: v })}
          label="Acepto recibir comunicaciones operativas sobre mi solicitud y préstamo por WhatsApp (obligatorio)."
        />

        <Checkbox
          checked={marketingAccepted}
          onChange={(v) => onChange({ marketingAccepted: v })}
          label="Deseo recibir promociones y novedades de Fintech (opcional)."
        />
      </div>
    </div>
  );
}
