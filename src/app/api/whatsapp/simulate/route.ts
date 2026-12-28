import { NextRequest } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { metaConfig } from "@/lib/meta";
import { recordInbound } from "@/lib/messaging";
import { fireAutomation } from "@/lib/automations";
import { runAiAutoReply } from "@/lib/whatsapp-ai";
import type { OmniChannel } from "@/lib/channels";

const simulateSchema = z.object({
  conversationId: z.string().optional(),
  channel: z.enum(["whatsapp", "messenger", "instagram", "chatweb", "telegram", "tiktok"]).optional(),
  contactName: z.string().trim().optional(),
  externalId: z.string().trim().optional(),
  text: z.string().trim().min(1, "Escribe un mensaje para simular"),
});

export async function POST(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  if (!metaConfig().mock) {
    return fail("El simulador solo está disponible en modo prueba", 403);
  }

  const parsed = await parseBody(req, simulateSchema);
  if ("error" in parsed) return parsed.error;

  const { conversationId, channel, contactName, externalId, text } = parsed.data;

  let targetPhone: string;
  let targetChannel: OmniChannel = channel ?? "whatsapp";
  let targetName: string | undefined = contactName || undefined;
  let targetExternalId: string | undefined = externalId || undefined;

  if (conversationId && !channel) {
    const conv = await db.conversation.findUnique({ where: { id: conversationId } });
    if (!conv) return fail("Conversación no encontrada", 404);
    targetPhone = conv.phone;
    targetChannel = (conv.channel || "whatsapp") as OmniChannel;
    targetName = conv.name ?? undefined;
    targetExternalId = conv.externalId ?? undefined;
  } else {
    const cleanHandle = (externalId || `${Date.now().toString().slice(-6)}`).replace(/[^a-zA-Z0-9_.-]/g, "");
    targetPhone =
      targetChannel === "whatsapp"
        ? `519${cleanHandle.replace(/\D/g, "").padEnd(8, "0").slice(0, 8)}`
        : `${targetChannel}:${cleanHandle}`;
    targetExternalId = targetChannel === "whatsapp" ? undefined : externalId || cleanHandle;
    targetName = contactName || `Cliente ${targetChannel.toUpperCase()} ${cleanHandle.slice(-4)}`;
  }

  const inbound = await recordInbound({
    phone: targetPhone,
    channel: targetChannel,
    externalId: targetExternalId,
    name: targetName,
    body: text,
    type: "text",
  });

  await fireAutomation("mensaje_entrante", {
    conversationId: inbound.conversation.id,
    text,
  });

  await runAiAutoReply(inbound.conversation.id);

  return ok({ message: inbound.message, conversation: inbound.conversation });
}
