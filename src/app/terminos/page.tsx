import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PortalFooter, PortalHeader } from "@/components/portal/portal-chrome";
import { TermsContent } from "@/components/portal/terms-content";

export const metadata: Metadata = {
  title: "Términos y condiciones",
  description: "Términos y condiciones del servicio de préstamos personales de Prestia.",
};

export default function TerminosPage() {
  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <PortalHeader />

      <main className="mx-auto max-w-[680px] px-5 py-10 sm:py-14">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-zinc-500 transition-colors hover:text-zinc-900"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          Volver al inicio
        </Link>

        <h1 className="text-[26px] font-semibold tracking-tight text-zinc-900">
          Términos y condiciones
        </h1>
        <p className="mt-2 text-[14px] text-zinc-500">
          Información clara sobre nuestras condiciones de préstamo, tasas referenciales y derechos del consumidor.
        </p>

        <div className="my-8 h-px bg-zinc-100" />

        <TermsContent />
      </main>

      <PortalFooter />
    </div>
  );
}
