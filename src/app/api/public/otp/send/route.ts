import crypto from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { metaConfig, metaSendOtp } from "@/lib/meta";
import { phoneSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp, hashOtpCode } from "../../_lib/rate-limit";

const schema = z.object({
  phone: phoneSchema,
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`otp_send:ip:${ip}`, 20, 60 * 60 * 1000);
  if (!ipLimit.allowed) {
    return fail(`Demasiadas solicitudes desde tu conexión. Intenta en ${ipLimit.retryAfterSec} s.`, 429);
  }

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  const { phone } = parsed.data;

  // Máx 1 envío cada 60 s por teléfono
  const cooldown = checkRateLimit(`otp_send:cooldown:${phone}`, 1, 60 * 1000);
  if (!cooldown.allowed) {
    return fail(`Espera ${cooldown.retryAfterSec} s antes de solicitar otro código.`, 429);
  }

  // Máx 5 envíos por hora por teléfono
  const hourly = checkRateLimit(`otp_send:hour:${phone}`, 5, 60 * 60 * 1000);
  if (!hourly.allowed) {
    return fail("Has alcanzado el límite de 5 códigos por hora para este número.", 429);
  }

  const code = crypto.randomInt(100000, 1000000).toString();
  const codeHash = hashOtpCode(code);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  const sendResult = await metaSendOtp(phone, code);
  if (!sendResult.ok) {
    return fail(`No se pudo enviar el código por WhatsApp: ${sendResult.error}`, 502);
  }

  await db.otpCode.create({
    data: {
      phone,
      codeHash,
      channel: "whatsapp",
      expiresAt,
    },
  });

  const cfg = metaConfig();
  return ok({
    sent: true,
    expiresInSeconds: 600,
    ...(cfg.mock ? { devCode: code } : {}),
  });
}
