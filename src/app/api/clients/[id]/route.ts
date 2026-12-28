import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { phoneSchema } from "@/lib/validation";
import { logActivity } from "@/lib/records";

const patchClientSchema = z.object({
  phone: phoneSchema.optional(),
  email: z.string().trim().email("Correo inválido").nullable().optional().or(z.literal("")),
  address: z.string().trim().max(250).nullable().optional(),
  district: z.string().trim().max(100).nullable().optional(),
  employment: z.string().trim().max(60).nullable().optional(),
  monthlyIncome: z.coerce.number().min(0).nullable().optional(),
  workplace: z.string().trim().max(120).nullable().optional(),
  workAddress: z.string().trim().max(180).nullable().optional(),
  workPhone: z.string().trim().max(30).nullable().optional(),
  creditLimit: z.coerce.number().min(0).optional(),
  chargeAdminFee: z.boolean().optional(),
  chargeIgv: z.boolean().optional(),
  riskLevel: z.enum(["bajo", "medio", "alto"]).optional(),
  status: z.enum(["activo", "inactivo", "bloqueado"]).optional(),
  tags: z.string().trim().max(300).optional(),
  ownerId: z.string().nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.client.findUnique({ where: { id } });
  if (!existing) return fail("Cliente no encontrado", 404);

  const parsed = await parseBody(req, patchClientSchema);
  if ("error" in parsed) return parsed.error;

  const d = parsed.data;
  const data: Record<string, unknown> = {};
  if (d.phone !== undefined) data.phone = d.phone;
  if (d.email !== undefined) data.email = d.email || null;
  if (d.address !== undefined) data.address = d.address || null;
  if (d.district !== undefined) data.district = d.district || null;
  if (d.employment !== undefined) data.employment = d.employment || null;
  if (d.monthlyIncome !== undefined) data.monthlyIncome = d.monthlyIncome;
  if (d.workplace !== undefined) data.workplace = d.workplace || null;
  if (d.workAddress !== undefined) data.workAddress = d.workAddress || null;
  if (d.workPhone !== undefined) data.workPhone = d.workPhone || null;
  if (d.creditLimit !== undefined) data.creditLimit = d.creditLimit;
  if (d.chargeAdminFee !== undefined) data.chargeAdminFee = d.chargeAdminFee;
  if (d.chargeIgv !== undefined) data.chargeIgv = d.chargeIgv;
  if (d.riskLevel !== undefined) data.riskLevel = d.riskLevel;
  if (d.status !== undefined) data.status = d.status;
  if (d.tags !== undefined) data.tags = d.tags;
  if (d.ownerId !== undefined) data.ownerId = d.ownerId || null;

  const client = await db.client.update({ where: { id }, data });

  await logActivity({
    type: "sistema",
    description: "Datos del cliente actualizados",
    clientId: client.id,
    userId: user.id,
  });

  return ok({ client });
}
