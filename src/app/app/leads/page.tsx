import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { LeadsView, type LeadRow } from "@/components/crm/leads-view";

export const dynamic = "force-dynamic";

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requirePermission("leads:read");
  const sp = await searchParams;
  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");

  const vista = str("vista") === "lista" ? "lista" : "pipeline";
  const q = str("q").trim();
  const stage = str("stage");
  const ownerId = str("ownerId");
  const source = str("source");
  const from = str("from");
  const to = str("to");
  const sort = str("sort") || "recent";
  const page = Math.max(1, Number(str("page") || 1));
  const pageSize = 25;

  const baseWhere: Record<string, unknown> = {};
  if (ownerId) baseWhere.ownerId = ownerId === "unassigned" ? null : ownerId;
  if (source) baseWhere.source = source;
  if (from || to) {
    const createdAt: { gte?: Date; lte?: Date } = {};
    if (from) createdAt.gte = new Date(from);
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      createdAt.lte = end;
    }
    baseWhere.createdAt = createdAt;
  }
  if (q) {
    baseWhere.OR = [
      { firstName: { contains: q } },
      { lastName: { contains: q } },
      { dni: { contains: q } },
      { phone: { contains: q } },
      { code: { contains: q } },
    ];
  }

  const listWhere = stage ? { ...baseWhere, stage } : baseWhere;

  const orderBy =
    sort === "oldest"
      ? ({ createdAt: "asc" } as const)
      : sort === "amount_desc"
        ? ({ amount: "desc" } as const)
        : sort === "amount_asc"
          ? ({ amount: "asc" } as const)
          : sort === "score_desc"
            ? ({ score: "desc" } as const)
            : ({ createdAt: "desc" } as const);

  const [users, rawList, total, rawPipeline] = await Promise.all([
    db.user.findMany({ where: { active: true }, select: { id: true, name: true, role: true }, orderBy: { name: "asc" } }),
    vista === "lista"
      ? db.lead.findMany({
          where: listWhere,
          include: { owner: { select: { id: true, name: true } }, _count: { select: { documents: true } } },
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        })
      : Promise.resolve([]),
    vista === "lista" ? db.lead.count({ where: listWhere }) : Promise.resolve(0),
    vista === "pipeline"
      ? db.lead.findMany({
          where: baseWhere,
          include: { owner: { select: { id: true, name: true } }, _count: { select: { documents: true } } },
          orderBy: { createdAt: "desc" },
          take: 200,
        })
      : Promise.resolve([]),
  ]);

  const mapRow = (l: (typeof rawPipeline)[number]): LeadRow => ({
    id: l.id,
    code: l.code,
    firstName: l.firstName,
    lastName: l.lastName,
    dni: l.dni,
    phone: l.phone,
    phoneVerified: l.phoneVerified,
    amount: l.amount,
    installments: l.installments,
    stage: l.stage,
    score: l.score,
    source: l.source,
    createdAt: l.createdAt.toISOString(),
    ownerId: l.ownerId,
    owner: l.owner,
    documentsCount: l._count.documents,
  });

  return (
    <LeadsView
      leads={rawList.map(mapRow)}
      pipelineLeads={rawPipeline.map(mapRow)}
      total={total}
      page={page}
      pageSize={pageSize}
      vista={vista}
      filters={{ q, stage, ownerId, source, from, to, sort }}
      users={users}
      userRole={user.role}
    />
  );
}
