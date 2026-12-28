import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { analyzeIdentityDocs } from "@/lib/ai";
import { readStoredFile } from "@/lib/storage";
import { logActivity } from "@/lib/records";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await params;
  const lead = await db.lead.findUnique({
    where: { id },
    include: { documents: true },
  });
  if (!lead) return fail("Lead no encontrado", 404);

  const dniFront = lead.documents.find((d) => d.type === "dni_anverso");
  if (!dniFront) {
    return fail("Este lead no tiene imagen del anverso del DNI para analizar.", 422);
  }
  const selfie = lead.documents.find((d) => d.type === "selfie");

  let dniFrontBuf: Buffer;
  let selfieBuf: Buffer | null = null;
  try {
    dniFrontBuf = await readStoredFile(dniFront.path);
    if (selfie) selfieBuf = await readStoredFile(selfie.path);
  } catch {
    return fail("No se pudieron leer los archivos almacenados.", 404);
  }

  const result = await analyzeIdentityDocs({
    dniFrontBuf,
    dniFrontMime: dniFront.mimeType,
    selfieBuf,
    selfieMime: selfie?.mimeType ?? null,
    declared: {
      dni: lead.dni,
      fullName: `${lead.firstName} ${lead.lastName}`,
      ocrMatch: lead.ocrMatch,
    },
  });

  await db.lead.update({
    where: { id: lead.id },
    data: { aiDocCheck: JSON.stringify(result) },
  });

  await logActivity({
    type: "documento",
    description: `Validación documental IA (${result.mode}): puntaje ${result.score}/100 · rostro ${result.faceMatch}`,
    leadId: lead.id,
    userId: user.id,
  });

  return ok({ aiDocCheck: result });
}
