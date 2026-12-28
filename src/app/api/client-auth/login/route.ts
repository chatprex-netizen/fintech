import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { dniSchema } from "@/lib/validation";
import { setClientCookie } from "@/lib/client-auth";
import { resolveSmtpConfig } from "@/lib/mailer";
import { checkRateLimit, getClientIp } from "@/app/api/public/_lib/rate-limit";

const loginSchema = z.object({
  dni: dniSchema,
  password: z.string().min(1, "Ingresa tu contraseña"),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipRl = checkRateLimit(`login:client:ip:${ip}`, 15, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return fail("Demasiados intentos de inicio de sesión. Intenta en 15 minutos.", 429);
  }

  const parsed = await parseBody(req, loginSchema);
  if ("error" in parsed) return parsed.error;
  const { dni, password } = parsed.data;

  const acctRl = checkRateLimit(`login:client:dni:${ip}:${dni}`, 8, 15 * 60 * 1000);
  if (!acctRl.allowed) {
    return fail("Demasiados intentos para este DNI. Espera 15 minutos.", 429);
  }

  const [client, lead] = await Promise.all([
    db.client.findUnique({ where: { dni } }),
    db.lead.findFirst({ where: { dni }, orderBy: { createdAt: "desc" } }),
  ]);

  if (!client && !lead) {
    return fail("DNI o contraseña incorrectos", 401);
  }

  const hash = client?.passwordHash ?? lead?.passwordHash;
  if (!hash) {
    return fail(
      "Tu cuenta aún no tiene contraseña asignada. Usa la opción 'Activar acceso' con tu número de celular.",
      403,
    );
  }

  const valid = await bcrypt.compare(password, hash);
  if (!valid) {
    return fail("DNI o contraseña incorrectos", 401);
  }

  const emailVerified = Boolean(client?.emailVerifiedAt || lead?.emailVerifiedAt);
  const pendingEmailVerify = Boolean(client?.emailVerifyToken || lead?.emailVerifyToken);
  if (pendingEmailVerify && !emailVerified) {
    const smtp = await resolveSmtpConfig();
    if (smtp.configured) {
      return fail(
        "Debes confirmar tu correo electrónico antes de ingresar. Revisa tu bandeja o reenvía el enlace de confirmación.",
        403,
      );
    }
  }

  const name = client
    ? `${client.firstName} ${client.lastName}`
    : `${lead!.firstName} ${lead!.lastName}`;

  await setClientCookie({
    dni,
    clientId: client?.id ?? null,
    leadId: lead?.id ?? null,
    name,
  });

  return ok({ ok: true });
}
