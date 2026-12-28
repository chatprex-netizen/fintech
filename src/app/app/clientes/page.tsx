import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysPastDue, outstanding } from "@/lib/lending";
import { ClientsList, type ClientRow } from "@/components/crm/clients-list";

export const dynamic = "force-dynamic";

export default async function ClientesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireUser();
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");

  const q = str("q").trim();
  const risk = str("risk");
  const status = str("status");
  const ownerId = str("ownerId");
  const overdue = str("overdue") === "1";
  const page = Math.max(1, Number(str("page") || 1));
  const pageSize = 25;

  const where: Record<string, unknown> = {};
  if (risk) where.riskLevel = risk;
  if (status) where.status = status;
  if (ownerId) where.ownerId = ownerId;
  if (overdue) where.loans = { some: { status: "en_mora" } };
  if (q) {
    where.OR = [
      { firstName: { contains: q } },
      { lastName: { contains: q } },
      { dni: { contains: q } },
      { phone: { contains: q } },
      { code: { contains: q } },
    ];
  }

  const [users, rawClients, total] = await Promise.all([
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
    db.client.findMany({
      where,
      include: {
        loans: {
          where: { status: { in: ["vigente", "en_mora", "pendiente"] } },
          include: {
            schedule: { select: { dueDate: true, status: true, amount: true, lateFee: true, paidAmount: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.client.count({ where }),
  ]);

  const clients: ClientRow[] = rawClients.map((c) => {
    const balance = c.loans.reduce((s, l) => s + outstanding(l.schedule), 0);
    const maxDaysPastDue = c.loans.reduce((m, l) => Math.max(m, daysPastDue(l.schedule)), 0);
    return {
      id: c.id,
      code: c.code,
      firstName: c.firstName,
      lastName: c.lastName,
      dni: c.dni,
      phone: c.phone,
      riskLevel: c.riskLevel,
      status: c.status,
      activeLoans: c.loans.length,
      balance,
      maxDaysPastDue,
    };
  });

  return (
    <ClientsList
      clients={clients}
      total={total}
      page={page}
      pageSize={pageSize}
      filters={{ q, risk, status, ownerId, overdue }}
      users={users}
    />
  );
}
