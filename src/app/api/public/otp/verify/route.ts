import crypto from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { phoneSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp, hashOtpCode } from "../../_lib/rate-limit";

const schema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/, "El código debe tener 6 dígitos"),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`otp_verify:ip:${ip}`, 30, 15 * 60 * 1000);
  if (!ipLimit.allowed) {
    return fail("Demasiados intentos. Intenta nuevamente en unos minutos.", 429);
  }

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  const { phone, code } = parsed.data;

  const otp = await db.otpCode.findFirst({
    where: {
      phone,
      verifiedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!otp) {
    return fail("El código expiró o no es válido. Solicita uno nuevo.", 400);
  }

  if (otp.attempts >= 5) {
    return fail("Superaste el límite de 5 intentos. Solicita un nuevo código.", 429);
  }

  const incomingHash = Buffer.from(hashOtpCode(code));
  const storedHash = Buffer.from(otp.codeHash);
  const matches = incomingHash.length === storedHash.length && crypto.timingSafeEqual(incomingHash, storedHash);

  if (!matches) {
    const nextAttempts = otp.attempts + 1;
    await db.otpCode.update({
      where: { id: otp.id },
      data: { attempts: nextAttempts },
    });
    const remaining = Math.max(0, 5 - nextAttempts);
    return fail(
      remaining > 0
        ? `Código incorrecto. Te quedan ${remaining} ${remaining === 1 ? "intento" : "intentos"}.`
        : "Código incorrecto. Superaste el límite de intentos; solicita uno nuevo.",
      400,
    );
  }

  const verificationToken = crypto.randomBytes(32).toString("hex");

  await db.otpCode.update({
    where: { id: otp.id },
    data: {
      verifiedAt: new Date(),
      token: verificationToken,
    },
  });

  return ok({ verificationToken });
}
