import { apiPermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";

/** Elimina un mensaje específico de una conversación y actualiza la vista previa del chat. */
export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string; messageId: string }> },
) {
  const user = await apiPermission("inbox:use");
  if (user instanceof Response) return user;

  const { id: conversationId, messageId } = await context.params;

  const msg = await db.message.findFirst({
    where: { id: messageId, conversationId },
    select: { id: true },
  });
  if (!msg) return fail("Mensaje no encontrado", 404);

  await db.message.delete({ where: { id: msg.id } });

  // Recalcular vista previa y fecha del último mensaje restante
  const latest = await db.message.findFirst({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    select: { body: true, createdAt: true },
  });

  await db.conversation.update({
    where: { id: conversationId },
    data: {
      lastPreview: latest ? latest.body.slice(0, 120) : null,
      lastMessageAt: latest ? latest.createdAt : null,
    },
  });

  return ok({
    ok: true,
    deletedId: msg.id,
    lastPreview: latest ? latest.body.slice(0, 120) : null,
    lastMessageAt: latest ? latest.createdAt.toISOString() : null,
  });
}
