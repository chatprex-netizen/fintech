import { NextRequest } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { daysPastDue, outstanding } from "@/lib/lending";

const patchSchema = z.object({
  status: z.enum(["abierta", "pendiente", "cerrada"]).optional(),
  assigneeId: z.string().nullable().optional(),
  botPaused: z.boolean().optional(),
  leadId: z.string().nullable().optional(),
  clientId: z.string().nullable().optional(),
  unread: z.number().int().min(0).optional(),
  name: z.string().nullable().optional(),
});

async function loadConversation(id: string) {
  const conv = await db.conversation.findUnique({
    where: { id },
    include: {
      assignee: { select: { id: true, name: true, role: true } },
      lead: {
        select: {
          id: true,
          code: true,
          firstName: true,
          lastName: true,
          dni: true,
          phone: true,
          stage: true,
          score: true,
          amount: true,
          installments: true,
        },
      },
      client: {
        select: {
          id: true,
          code: true,
          firstName: true,
          lastName: true,
          dni: true,
          phone: true,
          riskLevel: true,
          status: true,
          loans: {
            where: { status: { in: ["vigente", "en_mora", "pendiente"] } },
            orderBy: { createdAt: "desc" },
            include: {
              schedule: { orderBy: { number: "asc" } },
            },
          },
        },
      },
    },
  });

  if (!conv) return null;

  let clientSummary: {
    outstandingBalance: number;
    daysPastDue: number;
    nextDueDate: string | null;
    activeLoanId: string | null;
    activeLoanCode: string | null;
    activeLoanStatus: string | null;
  } | null = null;

  if (conv.client) {
    let totalBalance = 0;
    let maxDpd = 0;
    let nextDue: Date | null = null;
    for (const loan of conv.client.loans) {
      totalBalance += outstanding(loan.schedule);
      const dpd = daysPastDue(loan.schedule);
      if (dpd > maxDpd) maxDpd = dpd;
      const nextInst = loan.schedule.find((i) => i.status !== "pagada");
      if (nextInst && (!nextDue || nextInst.dueDate < nextDue)) {
        nextDue = nextInst.dueDate;
      }
    }
    const primaryLoan = conv.client.loans[0] ?? null;
    clientSummary = {
      outstandingBalance: Math.round(totalBalance * 100) / 100,
      daysPastDue: maxDpd,
      nextDueDate: nextDue ? nextDue.toISOString() : null,
      activeLoanId: primaryLoan?.id ?? null,
      activeLoanCode: primaryLoan?.code ?? null,
      activeLoanStatus: primaryLoan?.status ?? null,
    };
  }

  return { ...conv, clientSummary };
}

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const markRead = req.nextUrl.searchParams.get("markRead") !== "false";

  if (markRead) {
    await db.conversation.updateMany({
      where: { id, unread: { gt: 0 } },
      data: { unread: 0 },
    });
  }

  const conversation = await loadConversation(id);
  if (!conversation) return fail("Conversación no encontrada", 404);

  const messages = await db.message.findMany({
    where: { conversationId: id },
    orderBy: { createdAt: "asc" },
    include: { user: { select: { id: true, name: true } } },
  });

  return ok({ conversation, messages });
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const parsed = await parseBody(req, patchSchema);
  if ("error" in parsed) return parsed.error;

  const existing = await db.conversation.findUnique({ where: { id } });
  if (!existing) return fail("Conversación no encontrada", 404);

  const data: Record<string, unknown> = { ...parsed.data };

  // Si se vincula a un cliente o lead y la conversación no tiene nombre, completarlo
  if (parsed.data.clientId && !existing.name) {
    const c = await db.client.findUnique({ where: { id: parsed.data.clientId } });
    if (c) data.name = `${c.firstName} ${c.lastName}`;
  } else if (parsed.data.leadId && !existing.name) {
    const l = await db.lead.findUnique({ where: { id: parsed.data.leadId } });
    if (l) data.name = `${l.firstName} ${l.lastName}`;
  }

  await db.conversation.update({
    where: { id },
    data,
  });

  const conversation = await loadConversation(id);
  return ok({ conversation });
}
