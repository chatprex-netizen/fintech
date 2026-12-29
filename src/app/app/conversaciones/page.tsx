import { requirePermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { metaConfig } from "@/lib/meta";
import { getOrCreateConversation } from "@/lib/messaging";
import { getWahaConfig } from "@/lib/waha";
import { normalizePhone } from "@/lib/validation";
import { InboxClient } from "@/components/inbox/inbox-client";
import type { ConversationListItem } from "@/components/inbox/types";

export default async function ConversacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ phone?: string; id?: string }>;
}) {
  const user = await requirePermission("inbox:use");
  const sp = await searchParams;

  let initialSelectedId: string | null = sp.id ?? null;
  if (sp.phone) {
    const normalized = normalizePhone(sp.phone);
    if (normalized) {
      const conv = await getOrCreateConversation(normalized);
      initialSelectedId = conv.id;
    }
  }

  const [conversationsRaw, abiertas, mias, sinAsignar, pendientes, cerradas, channelGroups, users, templates, wahaCfg] =
    await Promise.all([
      db.conversation.findMany({
        where: { status: "abierta" },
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
      db.user.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, role: true },
      }),
      db.template.findMany({
        orderBy: { name: "asc" },
      }),
      getWahaConfig(),
    ]);

  const initialChannelCounts: Record<string, number> = {};
  for (const g of channelGroups) {
    initialChannelCounts[g.channel] = g._count._all;
  }

  const initialConversations: ConversationListItem[] = conversationsRaw.map((c) => ({
    ...c,
    lastMessageAt: c.lastMessageAt ? c.lastMessageAt.toISOString() : null,
    lastInboundAt: c.lastInboundAt ? c.lastInboundAt.toISOString() : null,
  }));

  if (!initialSelectedId && initialConversations[0]) {
    initialSelectedId = initialConversations[0].id;
  }

  return (
    <InboxClient
      initialConversations={initialConversations}
      initialCounts={{
        abiertas,
        mias,
        sin_asignar: sinAsignar,
        pendientes,
        cerradas,
      }}
      initialChannelCounts={initialChannelCounts}
      currentUserId={user.id}
      initialSelectedId={initialSelectedId}
      users={users}
      templates={templates.map((t) => ({
        id: t.id,
        name: t.name,
        language: t.language,
        category: t.category,
        body: t.body,
        variables: t.variables,
        status: t.status,
      }))}
      mockMode={metaConfig().mock}
      wahaEnabled={wahaCfg.enabled}
    />
  );
}
