import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { analyzeClientWithAi } from "@/lib/ai";
import { daysPastDue, outstanding, renewalRequirements } from "@/lib/lending";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await params;
  const client = await db.client.findUnique({
    where: { id },
    include: {
      loans: {
        include: { schedule: { orderBy: { number: "asc" } } },
        orderBy: { createdAt: "desc" },
      },
      activities: { orderBy: { createdAt: "desc" }, take: 8, select: { description: true } },
    },
  });
  if (!client) return fail("Cliente no encontrado", 404);

  const activeLoan = client.loans.find((l) => ["vigente", "en_mora"].includes(l.status));
  const activeBalance = client.loans
    .filter((l) => ["vigente", "en_mora"].includes(l.status))
    .reduce((s, l) => s + outstanding(l.schedule), 0);
  const maxDaysPastDue = client.loans
    .filter((l) => ["vigente", "en_mora"].includes(l.status))
    .reduce((m, l) => Math.max(m, daysPastDue(l.schedule)), 0);

  const allInst = client.loans.flatMap((l) => l.schedule);
  const paidInst = allInst.filter((i) => i.status === "pagada");
  const onTime = paidInst.filter((i) => !i.paidAt || i.paidAt <= i.dueDate);
  const punctualityPct = paidInst.length > 0 ? Math.round((onTime.length / paidInst.length) * 100) : 100;

  const brief = await analyzeClientWithAi({
    fullName: `${client.firstName} ${client.lastName}`,
    creditLimit: client.creditLimit,
    riskLevel: client.riskLevel,
    totalLoans: client.loans.length,
    paidLoans: client.loans.filter((l) => l.status === "pagado").length,
    activeBalance,
    maxDaysPastDue,
    punctualityPct,
    renewalMissing: activeLoan ? renewalRequirements(activeLoan).missingForRenewal : null,
    recentNotes: client.activities.map((a) => a.description),
  });

  return ok({ brief });
}
