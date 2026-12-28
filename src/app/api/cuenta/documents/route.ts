import { db } from "@/lib/db";
import { apiClientSession } from "@/lib/client-auth";
import { fail, ok } from "@/lib/http";
import { logActivity } from "@/lib/records";
import { saveFile } from "@/lib/storage";

const ALLOWED_DOC_TYPES = new Set([
  "recibo_servicio",
  "boleta_pago",
  "doc_negocio",
  "otro",
]);

const DOC_LABELS: Record<string, string> = {
  recibo_servicio: "Recibo de servicios",
  boleta_pago: "Boleta de pago",
  doc_negocio: "Documento de negocio",
  otro: "Otro sustento",
};

export async function POST(req: Request) {
  const session = await apiClientSession();
  if (session instanceof Response) return session;

  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return fail("Formato inválido", 400);
  }

  const type = String(fd.get("type") ?? "").trim();
  const file = fd.get("file");

  if (!ALLOWED_DOC_TYPES.has(type)) {
    return fail("Tipo de documento inválido", 422);
  }
  if (!(file instanceof File) || file.size === 0) {
    return fail("Selecciona un archivo para subir", 422);
  }

  const [client, lead] = await Promise.all([
    db.client.findUnique({ where: { dni: session.dni }, select: { id: true, code: true } }),
    db.lead.findFirst({ where: { dni: session.dni }, orderBy: { createdAt: "desc" }, select: { id: true, code: true } }),
  ]);
  if (!client && !lead) return fail("Ficha no encontrada", 404);

  const folder = `docs/${client?.code ?? lead?.code ?? session.dni}`;
  let saved: { path: string; mimeType: string; size: number };
  try {
    saved = await saveFile(file, folder);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo guardar el archivo", 422);
  }

  const doc = await db.document.create({
    data: {
      type,
      path: saved.path,
      mimeType: saved.mimeType,
      size: saved.size,
      clientId: client?.id ?? null,
      leadId: lead?.id ?? null,
    },
    select: {
      id: true,
      type: true,
      mimeType: true,
      size: true,
      createdAt: true,
    },
  });

  await logActivity({
    type: "sistema",
    description: `Documento cargado desde Mi cuenta: ${DOC_LABELS[type] ?? type}`,
    clientId: client?.id,
    leadId: lead?.id,
  });

  return ok({ document: { ...doc, createdAt: doc.createdAt.toISOString() } }, { status: 201 });
}
