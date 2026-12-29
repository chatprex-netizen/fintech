import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { sendMedia } from "@/lib/messaging";
import { saveFile } from "@/lib/storage";

/**
 * Envía un archivo multimedia (imagen, PDF, documento) desde el Inbox vía WAHA.
 * Respeta la guardia de contactos guardados y anti-masivos.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("inbox:use");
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
  if (file.size > 6 * 1024 * 1024) {
    return fail("El archivo supera el máximo de 6 MB", 422);
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const fileCopy = new File([new Uint8Array(buf)], file.name || "archivo", { type: file.type });

  let saved: Awaited<ReturnType<typeof saveFile>>;
  try {
    saved = await saveFile(fileCopy, `waha-out/${conv.phone}`);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Formato de archivo no permitido (usa JPG, PNG, WEBP o PDF).", 422);
  }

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

  const messageWithUser = await db.message.findUnique({
    where: { id: result.message.id },
    include: { user: { select: { id: true, name: true } } },
  });

  return ok(
    {
      ok: result.ok,
      message: messageWithUser ?? result.message,
      error: result.error,
    },
    { status: result.ok ? 201 : 200 },
  );
}
