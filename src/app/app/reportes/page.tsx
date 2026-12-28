import { requireUser } from "@/lib/auth";
import { getBusinessMetrics, resolveDateRange, toIsoDateInput } from "@/lib/metrics";
import { ReportsView } from "@/components/reports/reports-view";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; desde?: string; hasta?: string; tab?: string }>;
}) {
  await requireUser();
  const sp = await searchParams;
  const range = resolveDateRange(sp.period, sp.desde, sp.hasta);
  const metrics = await getBusinessMetrics(range);

  const validTabs = ["comercial", "cartera", "resultados", "morosidad", "cobranza", "mensajeria"] as const;
  const initialTab = validTabs.includes((sp.tab ?? "") as (typeof validTabs)[number])
    ? (sp.tab as (typeof validTabs)[number])
    : "comercial";

  return (
    <ReportsView
      metrics={metrics}
      period={range.period}
      from={toIsoDateInput(range.from)}
      to={toIsoDateInput(range.to)}
      initialTab={initialTab}
    />
  );
}
