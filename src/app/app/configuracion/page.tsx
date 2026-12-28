import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getAiProvidersStatus } from "@/lib/ai";
import { getSmtpStatus } from "@/lib/mailer";
import { metaConfig } from "@/lib/meta";
import { getSocialIntegrationsStatus } from "@/lib/social-config";
import { getSettings } from "@/lib/records";
import { SettingsView } from "@/components/settings/settings-view";

export const dynamic = "force-dynamic";

function maskSecret(val: string) {
  if (!val) return "No configurado";
  if (val.length <= 8) return "••••••••";
  return `${val.slice(0, 4)}••••${val.slice(-4)}`;
}

export default async function SettingsPage() {
  const user = await requireUser();
  const [settings, users, auditRows, aiStatus, socialStatus, smtpStatus] = await Promise.all([
    getSettings(),
    db.user.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        supervisorId: true,
        active: true,
        createdAt: true,
      },
    }),
    user.role === "admin"
      ? db.activity.findMany({
          take: 100,
          orderBy: { createdAt: "desc" },
          include: {
            user: { select: { name: true, role: true } },
            client: { select: { id: true, code: true, firstName: true, lastName: true } },
            lead: { select: { id: true, code: true, firstName: true, lastName: true } },
          },
        })
      : Promise.resolve([]),
    getAiProvidersStatus(),
    getSocialIntegrationsStatus(),
    getSmtpStatus(),
  ]);

  const meta = metaConfig();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

  return (
    <SettingsView
      settings={settings}
      team={users.map((u) => ({ ...u, createdAt: u.createdAt.toISOString() }))}
      auditLogs={auditRows.map((a) => ({
        id: a.id,
        type: a.type,
        description: a.description,
        userName: a.user?.name ?? "Sistema",
        userRole: a.user?.role ?? null,
        targetLabel: a.client
          ? `${a.client.code} · ${a.client.firstName} ${a.client.lastName}`
          : a.lead
            ? `${a.lead.code} · ${a.lead.firstName} ${a.lead.lastName}`
            : "—",
        createdAt: a.createdAt.toISOString(),
      }))}
      canEdit={user.role === "admin"}
      currentUserId={user.id}
      integrations={{
        appUrl,
        meta: {
          mock: meta.mock,
          configured: meta.configured,
          version: meta.version,
          phoneNumberId: maskSecret(meta.phoneNumberId),
          wabaId: maskSecret(meta.wabaId),
          tokenMasked: maskSecret(meta.token),
          appSecretMasked: maskSecret(meta.appSecret),
          verifyTokenMasked: maskSecret(meta.verifyToken),
          otpTemplate: meta.otpTemplate,
        },
        cronConfigured: Boolean(process.env.CRON_SECRET),
        ai: aiStatus,
        social: socialStatus,
        smtp: smtpStatus,
      }}
    />
  );
}
