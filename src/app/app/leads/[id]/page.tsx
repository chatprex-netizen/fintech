import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { LENDING_DEFAULTS } from "@/lib/loan";
import { getSetting } from "@/lib/records";
import { scoreLead } from "@/lib/scoring";
import { checkInternalRisk } from "@/lib/risk";
import { LeadDetail } from "@/components/crm/lead-detail";

export const dynamic = "force-dynamic";

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const [lead, users, defaultRateStr] = await Promise.all([
    db.lead.findUnique({
      where: { id },
      include: {
        documents: { orderBy: { createdAt: "asc" } },
        activities: {
          include: { user: { select: { id: true, name: true } } },
          orderBy: { createdAt: "desc" },
        },
        tasks: {
          include: { assignee: { select: { id: true, name: true } } },
          orderBy: [{ done: "asc" }, { createdAt: "desc" }],
        },
      },
    }),
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
    getSetting("monthly_rate", String(LENDING_DEFAULTS.monthlyRate)),
  ]);

  if (!lead) notFound();

  const riskSummary = await checkInternalRisk(lead.dni, lead.phone);

  const { score, reasons } = scoreLead({
    amount: lead.amount,
    installments: lead.installments,
    monthlyIncome: lead.monthlyIncome,
    employment: lead.employment,
    birthDate: lead.birthDate,
    phoneVerified: lead.phoneVerified,
    hasDniFront: lead.documents.some((d) => d.type === "dni_anverso"),
    hasDniBack: lead.documents.some((d) => d.type === "dni_reverso"),
    hasSelfie: lead.documents.some((d) => d.type === "selfie"),
    ocrMatch: lead.ocrMatch,
  });

  const defaultMonthlyRate = Number(defaultRateStr);

  return (
    <LeadDetail
      lead={{
        id: lead.id,
        code: lead.code,
        firstName: lead.firstName,
        lastName: lead.lastName,
        dni: lead.dni,
        birthDate: lead.birthDate ? lead.birthDate.toISOString() : null,
        phone: lead.phone,
        phoneVerified: lead.phoneVerified,
        email: lead.email,
        address: lead.address,
        district: lead.district,
        amount: lead.amount,
        installments: lead.installments,
        purpose: lead.purpose,
        monthlyIncome: lead.monthlyIncome,
        employment: lead.employment,
        workplace: lead.workplace,
        workAddress: lead.workAddress,
        workPhone: lead.workPhone,
        stage: lead.stage,
        score: lead.score ?? score,
        source: lead.source,
        utmSource: lead.utmSource,
        utmCampaign: lead.utmCampaign,
        lostReason: lead.lostReason,
        termsVersion: lead.termsVersion,
        termsAcceptedAt: lead.termsAcceptedAt ? lead.termsAcceptedAt.toISOString() : null,
        ipAddress: lead.ipAddress,
        ocrMatch: lead.ocrMatch,
        aiDocCheck: lead.aiDocCheck,
        ownerId: lead.ownerId,
        clientId: lead.clientId,
        createdAt: lead.createdAt.toISOString(),
      }}
      scoreReasons={reasons}
      documents={lead.documents.map((d) => ({
        id: d.id,
        type: d.type,
        mimeType: d.mimeType,
        ocrData: d.ocrData,
        createdAt: d.createdAt.toISOString(),
      }))}
      activities={lead.activities.map((a) => ({
        id: a.id,
        type: a.type,
        description: a.description,
        createdAt: a.createdAt.toISOString(),
        user: a.user,
      }))}
      tasks={lead.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        dueAt: t.dueAt ? t.dueAt.toISOString() : null,
        done: t.done,
        doneAt: t.doneAt ? t.doneAt.toISOString() : null,
        assignee: t.assignee,
      }))}
      users={users}
      userRole={user.role}
      defaultMonthlyRate={Number.isFinite(defaultMonthlyRate) ? defaultMonthlyRate : LENDING_DEFAULTS.monthlyRate}
      riskSummary={riskSummary}
    />
  );
}
