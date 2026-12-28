import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { setSessionCookie } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import type { Role } from "@/lib/constants";
import { checkRateLimit, getClientIp } from "@/app/api/public/_lib/rate-limit";

const schema = z.object({
  email: z.string().email("Correo inválido"),
  password: z.string().min(1, "Ingresa tu contraseña"),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipRl = checkRateLimit(`login:staff:ip:${ip}`, 15, 15 * 60 * 1000);
  if (!ipRl.allowed) {
    return fail("Demasiados intentos de inicio de sesión. Intenta en 15 minutos.", 429);
  }

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;
  const email = parsed.data.email.trim().toLowerCase();
  const { password } = parsed.data;

  const acctRl = checkRateLimit(`login:staff:acct:${ip}:${email}`, 8, 15 * 60 * 1000);
  if (!acctRl.allowed) {
    return fail("Demasiados intentos para esta cuenta. Espera 15 minutos.", 429);
  }

  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active || !(await bcrypt.compare(password, user.passwordHash))) {
    return fail("Correo o contraseña incorrectos", 401);
  }

  await setSessionCookie({ id: user.id, name: user.name, email: user.email, role: user.role as Role });
  return ok({ ok: true });
}
