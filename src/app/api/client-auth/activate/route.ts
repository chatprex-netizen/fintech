import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { dniSchema, phoneSchema } from "@/lib/validation";
import { setClientCookie } from "@/lib/client-auth";

const activateSchema = z.object({
  dni: dniSchema,
  phone: phoneSchema,
  verificationToken: z.string().min(16, "Verifica tu celular primero"),
  password: z.string().min(6, "La contraseña debe tener al menos 6 caracteres").max(80),
});

export async function POST(req: Request) {
  const parsed = await parseBody(req, activateSchema);
  if ("error" in parsed) return parsed.error;
  const { dni, phone, verificationToken, password } = parsed.data;

  const [client, lead] = await Promise.all([
    db.client.findUnique({ where: { dni } }),
    db.lead.findFirst({ where: { dni }, orderBy: { createdAt: "desc" } }),
  ]);

  if (!client && !lead) {
    return fail("No existe un registro previo con ese DNI.", 404);
  }
  if (client?.passwordHash || lead?.passwordHash) {
    return fail("Esta cuenta ya tiene contraseña. Inicia sesión normalmente.", 409);
  }

  const expectedPhone = client?.phone ?? lead?.phone;
  if (expectedPhone !== phone) {
    return fail("El celular ingresado no coincide con el registrado en tu ficha.", 422);
  }

  const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
  const otp = await db.otpCode.findFirst({
    where: {
      phone,
      token: verificationToken,
      verifiedAt: { gte: thirtyMinAgo },
    },
  });
  if (!otp) {
    return fail("La verificación del celular expiró. Solicita un nuevo código.", 422);
  }

  await db.otpCode.update({ where: { id: otp.id }, data: { token: null } });

  const hash = await bcrypt.hash(password, 10);
  if (client) {
    await db.client.update({ where: { id: client.id }, data: { passwordHash: hash } });
  }
  if (lead) {
    await db.lead.update({ where: { id: lead.id }, data: { passwordHash: hash } });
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
