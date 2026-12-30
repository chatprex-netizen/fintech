import type { Metadata } from "next";
import { PortalFooter, PortalHeader } from "@/components/portal/portal-chrome";
import { PaymentReportForm } from "@/components/portal/payment-report-form";

export const metadata: Metadata = {
  title: "Reportar pago",
  description: "Sube tu voucher de Yape, Plin o transferencia para registrar el pago de tu cuota o préstamo.",
};

export default async function PagarPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; codigo?: string; monto?: string }>;
}) {
  const sp = await searchParams;
  const initialQuery = sp.codigo ?? sp.q ?? "";
  return (
    <div className="bg-brand-soft min-h-screen text-zinc-900">
      <PortalHeader />
      <main className="mx-auto max-w-lg px-5 py-8 sm:py-12">
        <div className="mb-6">
          <h1 className="text-[24px] font-semibold tracking-tight text-zinc-900">
            Reportar pago de <span className="text-fintech-gradient">cuota o préstamo</span>
          </h1>
          <p className="mt-1.5 text-[14px] text-zinc-600">
            Busca tu préstamo por DNI o código y sube la captura de tu Yape, Plin o transferencia bancaria.
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-200/70 bg-white p-5 shadow-sm sm:p-6">
          <PaymentReportForm initialQuery={initialQuery} initialAmount={sp.monto ?? ""} />
        </div>
      </main>
      <PortalFooter />
    </div>
  );
}
