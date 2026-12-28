import { NextRequest } from "next/server";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { getOrCreateConversation } from "@/lib/messaging";
import { normalizePhone } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const sp = req.nextUrl.searchParams;
  const tab = sp.get("tab") ?? "abiertas";
  const channel = sp.get("channel") ?? "todos";
  const agentId = sp.get("agentId") ?? "";
  const q = (sp.get("q") ?? "").trim();
  const phoneParam = sp.get("phone");

  if (phoneParam) {
    const normalized = normalizePhone(phoneParam);
    if (!normalized) return fail("Número de teléfono inválido", 400);
    await getOrCreateConversation(normalized);
  }

  const where: Record<string, unknown> = {};
  if (tab === "abiertas") where.status = "abierta";
  else if (tab === "mias") {
    where.assigneeId = user.id;
    where.status = { not: "cerrada" };
  } else if (tab === "sin_asignar") {
    where.assigneeId = null;
    where.status = { not: "cerrada" };
  } else if (tab === "pendientes") where.status = "pendiente";
  else if (tab === "cerradas") where.status = "cerrada";

  if (channel && channel !== "todos") {
    where.channel = channel;
  }
  if (agentId) {
    where.assigneeId = agentId;
  }

  if (q) {
    where.OR = [
      { name: { contains: q } },
      { phone: { contains: q } },
      { externalId: { contains: q } },
      { lastPreview: { contains: q } },
    ];
  }

  const [conversations, abiertas, mias, sinAsignar, pendientes, cerradas, channelGroups] = await Promise.all([
    db.conversation.findMany({
      where,
      orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
      include: {
        assignee: { select: { id: true, name: true } },
        lead: { select: { id: true, code: true, firstName: true, lastName: true, stage: true } },
        client: { select: { id: true, code: true, firstName: true, lastName: true } },
      },
    }),
    db.conversation.count({ where: { status: "abierta" } }),
    db.conversation.count({ where: { assigneeId: user.id, status: { not: "cerrada" } } }),
    db.conversation.count({ where: { assigneeId: null, status: { not: "cerrada" } } }),
    db.conversation.count({ where: { status: "pendiente" } }),
    db.conversation.count({ where: { status: "cerrada" } }),
    db.conversation.groupBy({
      by: ["channel"],
      where: { status: { not: "cerrada" } },
      _count: { _all: true },
    }),
  ]);

  const channelCounts: Record<string, number> = {};
  for (const g of channelGroups) {
    channelCounts[g.channel] = g._count._all;
  }

  return ok({
    conversations,
    counts: {
      abiertas,
      mias,
      sin_asignar: sinAsignar,
      pendientes,
      cerradas,
    },
    channelCounts,
  });
}
