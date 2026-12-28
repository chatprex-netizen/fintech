import type { Metadata } from "next";
import { SolicitarWizard } from "@/components/portal/solicitar-wizard";
import { getCommercialLimits } from "@/lib/loan";
import { getSettings } from "@/lib/records";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Solicitar préstamo",
  description: "Completa tu solicitud de préstamo personal en pocos pasos.",
};

type SearchParams = Promise<{
  monto?: string;
  cuotas?: string;
  modalidad?: string;
  utm_source?: string;
  utm_campaign?: string;
}>;

export default async function SolicitarPage({ searchParams }: { searchParams: SearchParams }) {
  const [params, settings] = await Promise.all([searchParams, getSettings()]);
  const limits = getCommercialLimits(settings);
  const monto = params.monto ? Number(params.monto) : undefined;
  const cuotas = params.cuotas ? Number(params.cuotas) : undefined;

  return (
    <SolicitarWizard
      initialAmount={monto && !Number.isNaN(monto) ? monto : undefined}
      initialInstallments={cuotas && !Number.isNaN(cuotas) ? cuotas : undefined}
      initialFrequency={params.modalidad}
      limits={limits}
      utmSource={params.utm_source}
      utmCampaign={params.utm_campaign}
    />
  );
}
