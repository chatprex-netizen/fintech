import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { analyzeLeadWithAi } from "@/lib/ai";
import { scoreLead } from "@/lib/scoring";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await params;
  const lead = await db.lead.findUnique({
    where: { id },
    include: {
      documents: { select: { type: true } },
      activities: { orderBy: { createdAt: "desc" }, take: 8, select: { description: true } },
    },
  });
  if (!lead) return fail("Lead no encontrado", 404);

  const computed = scoreLead({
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

  const brief = await analyzeLeadWithAi({
    fullName: `${lead.firstName} ${lead.lastName}`,
    amount: lead.amount,
    installments: lead.installments,
    monthlyIncome: lead.monthlyIncome,
    employment: lead.employment,
    score: lead.score ?? computed.score,
    phoneVerified: lead.phoneVerified,
    ocrMatch: lead.ocrMatch,
    stage: lead.stage,
    activities: lead.activities.map((a) => a.description),
  });

  return ok({ brief });
}
