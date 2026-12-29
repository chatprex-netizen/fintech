import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { getClientSession } from "@/lib/client-auth";
import { can } from "@/lib/permissions";
import { readStoredFile } from "@/lib/storage";

/** Sirve documentos privados (DNI, selfie, sustentos) a staff autorizado o al propio titular. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  const isStaff = !(user instanceof Response);
  const clientSession = isStaff ? null : await getClientSession();
  if (!isStaff && !clientSession) return user;

  if (
    isStaff &&
    !can(user.role, "leads:read") &&
    !can(user.role, "clients:read") &&
    !can(user.role, "payments:read")
  ) {
    return new Response("Sin permisos", { status: 403 });
  }

  const { id } = await params;
  const doc = await db.document.findUnique({ where: { id } });
  if (!doc) return new Response("No encontrado", { status: 404 });

  if (!isStaff && clientSession) {
    const ownsByClient = Boolean(clientSession.clientId && doc.clientId === clientSession.clientId);
    const ownsByLead = Boolean(clientSession.leadId && doc.leadId === clientSession.leadId);
    if (!ownsByClient && !ownsByLead) {
      return new Response("Sin permisos", { status: 403 });
    }
  }

  try {
    const buf = await readStoredFile(doc.path);
    const safeExt = doc.mimeType === "application/pdf" ? "pdf" : doc.mimeType.split("/")[1] || "bin";
    return new Response(new Uint8Array(buf), {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `inline; filename="${doc.type}-${doc.id}.${safeExt}"`,
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("Archivo no disponible", { status: 404 });
  }
}
