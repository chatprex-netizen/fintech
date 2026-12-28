import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { metaConfig } from "@/lib/meta";
import { AutomationsClient } from "@/components/automations/automations-client";

function maskId(val: string) {
  if (!val) return "No configurado";
  if (val.length <= 4) return "••••";
  return `••••${val.slice(-4)}`;
}

export default async function AutomatizacionesPage() {
  const user = await requirePermission("automations:manage");

  const [automations, logs, templates] = await Promise.all([
    db.automation.findMany({ orderBy: { createdAt: "asc" } }),
    db.automationLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { automation: { select: { id: true, name: true, trigger: true } } },
    }),
    db.template.findMany({ orderBy: { name: "asc" } }),
  ]);

  const cfg = metaConfig();
  const appUrl = process.env.APP_URL || "http://localhost:3000";

  return (
    <AutomationsClient
      initialAutomations={automations.map((a) => ({
        ...a,
        lastRunAt: a.lastRunAt ? a.lastRunAt.toISOString() : null,
      }))}
      initialLogs={logs.map((l) => ({
        ...l,
        createdAt: l.createdAt.toISOString(),
      }))}
      initialTemplates={templates.map((t) => ({
        id: t.id,
        name: t.name,
        language: t.language,
        category: t.category,
        body: t.body,
        variables: t.variables,
        status: t.status,
      }))}
      metaStatus={{
        mock: cfg.mock,
        configured: cfg.configured,
        phoneNumberIdMasked: maskId(cfg.phoneNumberId),
        wabaIdMasked: maskId(cfg.wabaId),
        verifyToken: cfg.verifyToken,
        webhookUrl: `${appUrl.replace(/\/$/, "")}/api/whatsapp/webhook`,
      }}
      isAdmin={user.role === "admin"}
    />
  );
}
