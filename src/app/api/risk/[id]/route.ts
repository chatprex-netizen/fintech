import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";

const patchSchema = z.object({
  active: z.boolean().optional(),
  severity: z.enum(["observado", "alto", "bloqueado"]).optional(),
  notes: z.string().trim().max(400).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser(["admin", "supervisor"]);
  if (user instanceof Response) return user;

  const { id } = await params;
  const parsed = await parseBody(req, patchSchema);
  if ("error" in parsed) return parsed.error;

  const existing = await db.riskAlert.findUnique({ where: { id } });
  if (!existing) return fail("Alerta no encontrada", 404);

  const alert = await db.riskAlert.update({
    where: { id },
    data: {
      ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
      ...(parsed.data.severity !== undefined ? { severity: parsed.data.severity } : {}),
      ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
    },
  });

  return ok({ alert });
}
