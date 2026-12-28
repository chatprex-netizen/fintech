import { z } from "zod";
import { db } from "@/lib/db";
import { apiClientSession } from "@/lib/client-auth";
import { fail, ok, parseBody } from "@/lib/http";
import { EMPLOYMENT } from "@/lib/constants";
import { phoneSchema } from "@/lib/validation";
import { logActivity } from "@/lib/records";

const profileSchema = z.object({
  phone: phoneSchema.optional(),
  email: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || z.string().email().safeParse(v).success, "Correo inválido"),
  address: z.string().trim().max(180).optional(),
  district: z.string().trim().max(80).optional(),
  employment: z.string().refine((v) => v in EMPLOYMENT, "Situación laboral inválida").optional(),
  monthlyIncome: z.coerce.number().positive("Ingresa un ingreso válido").max(500_000).optional(),
  workplace: z.string().trim().max(120).optional(),
  workAddress: z.string().trim().max(180).optional(),
  workPhone: z.string().trim().max(30).optional(),
  disbursementBank: z.string().trim().max(60).optional(),
  disbursementAccount: z.string().trim().max(60).optional(),
});

export async function PATCH(req: Request) {
  const session = await apiClientSession();
  if (session instanceof Response) return session;

  const parsed = await parseBody(req, profileSchema);
  if ("error" in parsed) return parsed.error;
  const d = parsed.data;

  const client = await db.client.findUnique({ where: { dni: session.dni } });
  const lead = await db.lead.findFirst({ where: { dni: session.dni }, orderBy: { createdAt: "desc" } });

  if (!client && !lead) return fail("Ficha no encontrada", 404);

  if (client) {
    await db.client.update({
      where: { id: client.id },
      data: {
        ...(d.phone !== undefined ? { phone: d.phone } : {}),
        ...(d.email !== undefined ? { email: d.email || null } : {}),
        ...(d.address !== undefined ? { address: d.address || null } : {}),
        ...(d.district !== undefined ? { district: d.district || null } : {}),
        ...(d.employment !== undefined ? { employment: d.employment } : {}),
        ...(d.monthlyIncome !== undefined ? { monthlyIncome: d.monthlyIncome } : {}),
        ...(d.workplace !== undefined ? { workplace: d.workplace || null } : {}),
        ...(d.workAddress !== undefined ? { workAddress: d.workAddress || null } : {}),
        ...(d.workPhone !== undefined ? { workPhone: d.workPhone || null } : {}),
        ...(d.disbursementBank !== undefined ? { disbursementBank: d.disbursementBank || null } : {}),
        ...(d.disbursementAccount !== undefined ? { disbursementAccount: d.disbursementAccount || null } : {}),
      },
    });
  }

  if (lead) {
    await db.lead.update({
      where: { id: lead.id },
      data: {
        ...(d.phone !== undefined ? { phone: d.phone } : {}),
        ...(d.email !== undefined ? { email: d.email || null } : {}),
        ...(d.address !== undefined ? { address: d.address || null } : {}),
        ...(d.district !== undefined ? { district: d.district || null } : {}),
        ...(d.employment !== undefined ? { employment: d.employment } : {}),
        ...(d.monthlyIncome !== undefined ? { monthlyIncome: d.monthlyIncome } : {}),
        ...(d.workplace !== undefined ? { workplace: d.workplace || null } : {}),
        ...(d.workAddress !== undefined ? { workAddress: d.workAddress || null } : {}),
        ...(d.workPhone !== undefined ? { workPhone: d.workPhone || null } : {}),
        ...(d.disbursementBank !== undefined ? { disbursementBank: d.disbursementBank || null } : {}),
        ...(d.disbursementAccount !== undefined ? { disbursementAccount: d.disbursementAccount || null } : {}),
      },
    });
  }

  await logActivity({
    type: "sistema",
    description: "El titular actualizó sus datos desde Mi cuenta",
    clientId: client?.id,
    leadId: lead?.id,
  });

  return ok({ ok: true });
}
