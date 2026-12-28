import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { ok } from "@/lib/http";

export async function GET(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() || "";
  const risk = searchParams.get("risk") || "";
  const status = searchParams.get("status") || "";
  const ownerId = searchParams.get("ownerId") || "";
  const overdue = searchParams.get("overdue") === "1";
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") || 25)));

  const where: Record<string, unknown> = {};
  if (risk) where.riskLevel = risk;
  if (status) where.status = status;
  if (ownerId) where.ownerId = ownerId === "unassigned" ? null : ownerId;
  if (overdue) {
    where.loans = { some: { status: "en_mora" } };
  }
  if (q) {
    where.OR = [
      { firstName: { contains: q } },
      { lastName: { contains: q } },
      { dni: { contains: q } },
      { phone: { contains: q } },
      { code: { contains: q } },
    ];
  }

  const [clients, total] = await Promise.all([
    db.client.findMany({
      where,
      include: {
        owner: { select: { id: true, name: true } },
        loans: {
          where: { status: { in: ["vigente", "en_mora", "pendiente"] } },
          include: { schedule: { select: { dueDate: true, status: true, amount: true, lateFee: true, paidAmount: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.client.count({ where }),
  ]);

  return ok({ clients, total, page, pageSize });
}
