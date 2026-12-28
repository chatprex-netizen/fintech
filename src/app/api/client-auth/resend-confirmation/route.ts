import crypto from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { dniSchema } from "@/lib/validation";
import { notifyRegistrationConfirm } from "@/lib/notifications";
import { checkRateLimit, getClientIp } from "@/app/api/public/_lib/rate-limit";

const schema = z.object({
  dni: dniSchema,
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`resend_email:${ip}`, 5, 15 * 60 * 1000);
  if (!rl.allowed) {
    return fail("Demasiados reenvíos. Espera unos minutos.", 429);
  }

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;
  const { dni } = parsed.data;

  const [client, lead] = await Promise.all([
    db.client.findUnique({ where: { dni } }),
    db.lead.findFirst({ where: { dni }, orderBy: { createdAt: "desc" } }),
  ]);

  const target = client ?? lead;
  if (!target) return fail("No existe un registro con ese DNI.", 404);

  const email = client?.email ?? lead?.email;
  const phone = client?.phone ?? lead?.phone;
  if (!email) {
    return fail("No tienes un correo registrado. Comunícate con un asesor.", 422);
  }
  if (client?.emailVerifiedAt || lead?.emailVerifiedAt) {
    return ok({ alreadyVerified: true });
  }

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  if (client) {
    await db.client.update({
      where: { id: client.id },
      data: { emailVerifyToken: token, emailVerifyExpiresAt: expiresAt },
    });
  } else if (lead) {
    await db.lead.update({
      where: { id: lead.id },
      data: { emailVerifyToken: token, emailVerifyExpiresAt: expiresAt },
    });
  }

  await notifyRegistrationConfirm({
    firstName: target.firstName,
    email,
    phone: phone || "",
    verifyToken: token,
    leadId: lead?.id,
    clientId: client?.id,
    loanCodeOrLeadCode: lead?.code,
  });

  return ok({ sent: true });
}
