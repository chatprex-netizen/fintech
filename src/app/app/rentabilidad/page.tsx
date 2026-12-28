import { requirePermission } from "@/lib/auth";
import { getPerformanceReport } from "@/lib/performance";
import { PerformanceView } from "@/components/performance/performance-view";

export const dynamic = "force-dynamic";

function resolveRange(period: string): { from: Date | null; to: Date | null } {
  const now = new Date();
  if (period === "month") {
    return {
      from: new Date(now.getFullYear(), now.getMonth(), 1),
      to: now,
    };
  }
  if (period === "30d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 30);
    return { from: d, to: now };
  }
  if (period === "90d") {
    const d = new Date(now);
    d.setDate(d.getDate() - 90);
    return { from: d, to: now };
  }
  return { from: null, to: null };
}

export default async function RentabilidadPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; supervisorId?: string }>;
}) {
  await requirePermission("reports:read");
  const sp = await searchParams;
  const period = sp.period ?? "all";
  const supervisorId = sp.supervisorId ?? "";
  const { from, to } = resolveRange(period);

  const report = await getPerformanceReport({
    from,
    to,
    supervisorId: supervisorId || null,
  });

  return (
    <PerformanceView
      report={report}
      period={period}
      selectedSupervisorId={supervisorId}
    />
  );
}
