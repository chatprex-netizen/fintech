import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { sendMedia } from "@/lib/messaging";
import { saveFile } from "@/lib/storage";

/**
 * Envía un archivo multimedia (imagen, PDF, documento, audio) desde el Inbox vía WAHA.
 * Respeta la guardia de contactos guardados y anti-masivos.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await params;
  const conv = await db.conversation.findUnique({ where: { id } });
  if (!conv) return fail("Conversación no encontrada", 404);

  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return fail("Formato inválido (multipart/form-data requerido)", 400);
  }

  const file = fd.get("file");
  const caption = String(fd.get("caption") || "").trim();

  if (!(file instanceof File) || file.size === 0) {
    return fail("Adjunta un archivo o imagen válida", 422);
  }
  if (file.size > 8 * 1024 * 1024) {
    return fail("El archivo supera el máximo de 8 MB", 422);
  }

  const saved = await saveFile(file, `waha-out/${conv.phone}`);
  const doc = await db.document.create({
    data: {
      type: "adjunto_whatsapp",
      path: saved.path,
      mimeType: saved.mimeType,
      size: saved.size,
      clientId: conv.clientId ?? null,
      leadId: conv.leadId ?? null,
    },
  });

  const buf = Buffer.from(await file.arrayBuffer());
  const result = await sendMedia(
    conv.phone,
    {
      base64: buf.toString("base64"),
      mimeType: saved.mimeType,
      filename: file.name || "archivo",
      caption,
      mediaUrl: `/api/files/${doc.id}`,
    },
    { userId: user.id, clientId: conv.clientId ?? undefined, leadId: conv.leadId ?? undefined },
  );

  if (!result.ok) {
    return fail(result.error || "No se pudo enviar el archivo", 422);
  }

  return ok({ message: result.message }, { status: 201 });
}
