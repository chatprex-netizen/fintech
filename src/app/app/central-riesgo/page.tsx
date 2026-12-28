import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { RiskBureauView } from "@/components/risk/risk-bureau-view";

export const dynamic = "force-dynamic";

export default async function CentralRiesgoPage() {
  const user = await requirePermission("leads:read");
  const alerts = await db.riskAlert.findMany({
    include: { reportedBy: { select: { name: true } } },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    take: 200,
  });

  return (
    <RiskBureauView
      alerts={alerts.map((a) => ({
        id: a.id,
        dni: a.dni,
        phone: a.phone,
        fullName: a.fullName,
        severity: a.severity,
        reason: a.reason,
        notes: a.notes,
        active: a.active,
        createdAt: a.createdAt.toISOString(),
        reportedByName: a.reportedBy?.name ?? null,
      }))}
      userRole={user.role}
    />
  );
}
