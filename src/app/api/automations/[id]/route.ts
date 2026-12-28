import { NextRequest } from "next/server";
import { z } from "zod";
import { apiPermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";

const updateSchema = z.object({
  name: z.string().trim().min(2).optional(),
  description: z.string().trim().nullable().optional(),
  active: z.boolean().optional(),
  trigger: z
    .enum([
      "lead_creado",
      "lead_etapa",
      "prestamo_desembolsado",
      "cuota_por_vencer",
      "cuota_vencida",
      "pago_recibido",
      "mensaje_entrante",
    ])
    .optional(),
  config: z.string().optional(),
  templateId: z.string().nullable().optional(),
  message: z.string().nullable().optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("automations:manage");
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const parsed = await parseBody(req, updateSchema);
  if ("error" in parsed) return parsed.error;

  const existing = await db.automation.findUnique({ where: { id } });
  if (!existing) return fail("Automatización no encontrada", 404);

  const data: Record<string, unknown> = { ...parsed.data };
  if (parsed.data.templateId) {
    data.message = null;
  } else if (parsed.data.templateId === null && parsed.data.message !== undefined) {
    data.message = parsed.data.message;
  }

  const automation = await db.automation.update({
    where: { id },
    data,
  });

  return ok({ automation });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("automations:manage");
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const existing = await db.automation.findUnique({ where: { id } });
  if (!existing) return fail("Automatización no encontrada", 404);

  await db.automation.delete({ where: { id } });
  return ok({ deleted: true });
}
