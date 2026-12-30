import { db } from "./db";
import { date } from "./format";
import { daysPastDue, outstanding, renewalRequirements } from "./lending";
import { getSettings } from "./records";
import { suggestWhatsappReply } from "./ai";
import { sendText } from "./messaging";
import { simulateHumanTypingDelay } from "./waha";

const activeAutoReplies = new Set<string>();

export async function buildConversationSuggestion(conversationId: string) {
  const conv = await db.conversation.findUniqueOrThrow({
    where: { id: conversationId },
    include: {
      messages: { orderBy: { createdAt: "desc" }, take: 12 },
      lead: { select: { code: true, stage: true, amount: true } },
      client: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          loans: {
            where: { status: { in: ["vigente", "en_mora"] } },
            include: { schedule: { orderBy: { number: "asc" } } },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
    },
  });

  const activeLoan = conv.client?.loans[0];
  const nextInst = activeLoan?.schedule.find((s) => s.status !== "pagada");
  const reqs = activeLoan ? renewalRequirements(activeLoan) : null;
  const settings = await getSettings();

  return suggestWhatsappReply({
    contactName: conv.name || (conv.client ? `${conv.client.firstName} ${conv.client.lastName}` : conv.phone),
    history: [...conv.messages].reverse().map((m) => ({ direction: m.direction, body: m.body })),
    clientContext: activeLoan
      ? {
          loanCode: activeLoan.code,
          balance: outstanding(activeLoan.schedule),
          nextDueAmount: nextInst ? Math.max(0, nextInst.amount + nextInst.lateFee - nextInst.paidAmount) : 0,
          nextDueDate: nextInst ? date(nextInst.dueDate) : null,
          daysPastDue: daysPastDue(activeLoan.schedule),
          renewalMissing: reqs?.missingForRenewal ?? 0,
        }
      : null,
    leadContext: conv.lead
      ? {
          code: conv.lead.code,
          stage: conv.lead.stage,
          amount: conv.lead.amount,
        }
      : null,
    paymentAccounts: {
      yape: settings.payment_yape || "",
      plin: settings.payment_plin || "",
      bank: settings.payment_bank || "",
      cci: settings.payment_cci || "",
    },
    appUrl: process.env.APP_URL || "http://localhost:3000",
  });
}

/** Responde automáticamente con IA con retardo humano (10–30 s) + indicador "escribiendo..." en WAHA. */
export async function runAiAutoReply(
  conversationId: string,
  opts: { skipDelay?: boolean; minDelaySec?: number; maxDelaySec?: number } = {},
) {
  if (activeAutoReplies.has(conversationId)) return;
  activeAutoReplies.add(conversationId);

  try {
    const startedAt = new Date();
    const conv = await db.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true, phone: true, name: true, botPaused: true, leadId: true, clientId: true },
    });
    if (!conv || conv.botPaused) return;

    // Evitar responder si una automatización estática ya envió un mensaje en los últimos 5 segundos
    const recentAuto = await db.message.findFirst({
      where: {
        conversationId: conv.id,
        direction: "out",
        automationId: { not: null },
        createdAt: { gte: new Date(Date.now() - 5000) },
      },
      select: { id: true },
    });
    if (recentAuto) return;

    // Generar respuesta primero para que el tiempo de IA no sume latencia extra sobre el delay
    const suggestion = await buildConversationSuggestion(conv.id);
    if (!suggestion.reply) return;

    // Simular lectura + "escribiendo..." aleatorio entre 10 y 30 segundos (anti-detección bot)
    if (!opts.skipDelay) {
      await simulateHumanTypingDelay(conv.phone, {
        minSec: opts.minDelaySec ?? 10,
        maxSec: opts.maxDelaySec ?? 30,
      });

      // Re-verificar si un agente humano intervino o pausó el bot durante la espera
      const [freshConv, agentReplied] = await Promise.all([
        db.conversation.findUnique({ where: { id: conv.id }, select: { botPaused: true } }),
        db.message.findFirst({
          where: {
            conversationId: conv.id,
            direction: "out",
            createdAt: { gte: startedAt },
          },
          select: { id: true },
        }),
      ]);
      if (!freshConv || freshConv.botPaused || agentReplied) return;
    }

    await sendText(conv.phone, suggestion.reply, {
      leadId: conv.leadId ?? undefined,
      clientId: conv.clientId ?? undefined,
      name: conv.name ?? undefined,
    });

    if (suggestion.escalateToHuman) {
      await db.conversation.update({
        where: { id: conv.id },
        data: { botPaused: true },
      });
    }
  } catch (e) {
    console.error("[whatsapp-ai] error", e);
  } finally {
    activeAutoReplies.delete(conversationId);
  }
}
