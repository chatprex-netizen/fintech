import { NextRequest } from "next/server";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const after = req.nextUrl.searchParams.get("after");
  const markRead = req.nextUrl.searchParams.get("markRead") === "1";

  const conv = await db.conversation.findUnique({
    where: { id },
    select: { id: true, status: true, unread: true, lastInboundAt: true, botPaused: true, assigneeId: true },
  });
  if (!conv) return fail("Conversación no encontrada", 404);

  if (markRead && conv.unread > 0) {
    await db.conversation.update({ where: { id }, data: { unread: 0 } });
    conv.unread = 0;
  }

  const afterDate = after ? new Date(after) : null;
  const validAfter = afterDate && !Number.isNaN(afterDate.getTime()) ? afterDate : null;

  const messages = await db.message.findMany({
    where: {
      conversationId: id,
      ...(validAfter ? { createdAt: { gt: validAfter } } : {}),
    },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true } } },
  });

  return ok({ messages, conversation: conv });
}
