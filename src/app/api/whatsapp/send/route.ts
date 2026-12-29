import { NextRequest } from "next/server";
import { z } from "zod";
import { apiPermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { metaConfig } from "@/lib/meta";
import { getChannelMeta } from "@/lib/channels";
import { isWindowOpen, sendTemplate, sendText } from "@/lib/messaging";
import { logActivity } from "@/lib/records";
import { getWahaConfig } from "@/lib/waha";

const sendSchema = z.object({
  conversationId: z.string().min(1),
  type: z.enum(["text", "template"]),
  body: z.string().optional(),
  templateName: z.string().optional(),
  params: z.array(z.string()).optional(),
});

export async function POST(req: NextRequest) {
  const user = await apiPermission("inbox:use");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, sendSchema);
  if ("error" in parsed) return parsed.error;

  const { conversationId, type, body, templateName, params } = parsed.data;
  const conv = await db.conversation.findUnique({ where: { id: conversationId } });
  if (!conv) return fail("Conversación no encontrada", 404);

  const [cfg, waha] = await Promise.all([Promise.resolve(metaConfig()), getWahaConfig()]);

  if (type === "text") {
    const clean = (body ?? "").trim();
    if (!clean) return fail("El mensaje no puede estar vacío", 400);
    // WAHA no tiene restricción de ventana de 24 h de Meta Cloud API
    if ((conv.channel || "whatsapp") === "whatsapp" && !waha.enabled && !isWindowOpen(conv.lastInboundAt) && !cfg.mock) {
      return fail("Fuera de la ventana de 24 h. Envía una plantilla aprobada o activa WAHA.", 400);
    }
    const res = await sendText(conv.phone, clean, {
      userId: user.id,
      leadId: conv.leadId ?? undefined,
      clientId: conv.clientId ?? undefined,
    });
    if (conv.leadId) {
      await db.lead.updateMany({
        where: { id: conv.leadId, firstContactAt: null },
        data: { firstContactAt: new Date() },
      });
    }
    if (conv.leadId || conv.clientId) {
      const channelLabel = getChannelMeta(conv.channel).label;
      await logActivity({
        type: "mensaje",
        description: `${channelLabel} enviado: ${clean.slice(0, 120)}`,
        leadId: conv.leadId,
        clientId: conv.clientId,
        userId: user.id,
      });
    }
    const messageWithUser = await db.message.findUnique({
      where: { id: res.message.id },
      include: { user: { select: { id: true, name: true } } },
    });
    return ok({ ok: res.ok, message: messageWithUser ?? res.message, error: res.error });
  }

  if (!templateName) return fail("Selecciona una plantilla", 400);
  const res = await sendTemplate(conv.phone, templateName, params ?? [], {
    userId: user.id,
    leadId: conv.leadId ?? undefined,
    clientId: conv.clientId ?? undefined,
  });
  if (conv.leadId) {
    await db.lead.updateMany({
      where: { id: conv.leadId, firstContactAt: null },
      data: { firstContactAt: new Date() },
    });
  }
  if (conv.leadId || conv.clientId) {
    await logActivity({
      type: "mensaje",
      description: `Plantilla WhatsApp "${templateName}" enviada`,
      leadId: conv.leadId,
      clientId: conv.clientId,
      userId: user.id,
    });
  }
  const messageWithUser = await db.message.findUnique({
    where: { id: res.message.id },
    include: { user: { select: { id: true, name: true } } },
  });
  return ok({ ok: res.ok, message: messageWithUser ?? res.message, error: res.error });
}
