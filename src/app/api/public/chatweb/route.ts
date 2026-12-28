import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { recordInbound } from "@/lib/messaging";
import { fireAutomation } from "@/lib/automations";
import { runAiAutoReply } from "@/lib/whatsapp-ai";
import { checkRateLimit, getClientIp } from "../_lib/rate-limit";

const postSchema = z.object({
  sessionId: z.string().trim().min(6).max(64),
  name: z.string().trim().max(80).optional(),
  text: z.string().trim().min(1).max(1000),
});

export async function GET(req: NextRequest) {
  const sessionId = (req.nextUrl.searchParams.get("sessionId") || "").trim();
  if (!sessionId || sessionId.length < 6) {
    return ok({ messages: [] });
  }
  const conv = await db.conversation.findUnique({
    where: { phone: `chatweb:${sessionId}` },
    select: {
      id: true,
      name: true,
      assignee: { select: { name: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        take: 60,
        select: {
          id: true,
          direction: true,
          body: true,
          createdAt: true,
          user: { select: { name: true } },
        },
      },
    },
  });

  if (!conv) return ok({ messages: [] });
  return ok({
    assigneeName: conv.assignee?.name ?? null,
    messages: conv.messages.map((m) => ({
      id: m.id,
      direction: m.direction,
      body: m.body,
      senderName: m.direction === "out" ? m.user?.name || "MIMO" : conv.name || "Tú",
      createdAt: m.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`chatweb:${ip}`, 30, 10 * 60 * 1000);
  if (!rl.allowed) {
    return fail("Demasiados mensajes enviados. Intenta en unos minutos.", 429);
  }

  const parsed = await parseBody(req, postSchema);
  if ("error" in parsed) return parsed.error;

  const { sessionId, name, text } = parsed.data;
  const cleanSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (cleanSession.length < 6) return fail("Sesión de chat inválida", 400);

  const inbound = await recordInbound({
    phone: `chatweb:${cleanSession}`,
    channel: "chatweb",
    externalId: `Web · ${cleanSession.slice(-6)}`,
    name: name || `Visitante Web (${cleanSession.slice(-4)})`,
    body: text,
    type: "text",
  });

  await fireAutomation("mensaje_entrante", {
    conversationId: inbound.conversation.id,
    text,
  });

  await runAiAutoReply(inbound.conversation.id);

  const messages = await db.message.findMany({
    where: { conversationId: inbound.conversation.id },
    orderBy: { createdAt: "asc" },
    take: 60,
    select: {
      id: true,
      direction: true,
      body: true,
      createdAt: true,
      user: { select: { name: true } },
    },
  });

  return ok({
    messages: messages.map((m) => ({
      id: m.id,
      direction: m.direction,
      body: m.body,
      senderName: m.direction === "out" ? m.user?.name || "MIMO" : name || "Tú",
      createdAt: m.createdAt.toISOString(),
    })),
  });
}
