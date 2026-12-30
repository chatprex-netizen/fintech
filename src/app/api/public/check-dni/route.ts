import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { isValidDni } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "../_lib/rate-limit";

/**
 * Verifica si un DNI ya pertenece a un cliente/solicitud registrada para evitar que
 * clientes recurrentes vuelvan a subir DNI, recibo de servicios o sustento de ingresos.
 */
export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`check-dni:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return fail("Demasiadas consultas. Espera un momento e intenta nuevamente.", 429);
  }

  const dni = (req.nextUrl.searchParams.get("dni") ?? "").replace(/\D/g, "").slice(0, 8);
  if (!isValidDni(dni)) {
    return ok({ registered: false, hasPassword: false, hasPasskey: false, firstName: null });
  }

  const [client, lead, passkeyCount] = await Promise.all([
    db.client.findUnique({
      where: { dni },
      select: { id: true, firstName: true, passwordHash: true },
    }),
    db.lead.findFirst({
      where: { dni, passwordHash: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { id: true, firstName: true },
    }),
    db.clientPasskey.count({ where: { dni } }),
  ]);

  const registered = Boolean(client || lead);
  const hasPassword = Boolean(client?.passwordHash || lead);

  return ok({
    registered,
    hasPassword,
    hasPasskey: passkeyCount > 0,
    firstName: client?.firstName || lead?.firstName || null,
  });
}
