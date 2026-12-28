import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { stageLabel } from "@/lib/constants";
import { logActivity } from "@/lib/records";
import { fireAutomation } from "@/lib/automations";

const bulkSchema = z.object({
  ids: z.array(z.string()).min(1, "Selecciona al menos un lead"),
  action: z.enum(["assign", "stage"]),
  ownerId: z.string().nullable().optional(),
  stage: z.enum(["nuevo", "contactado", "evaluacion", "aprobado", "rechazado", "convertido"]).optional(),
});

export async function POST(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, bulkSchema);
  if ("error" in parsed) return parsed.error;

  const { ids, action, ownerId, stage } = parsed.data;

  if (action === "stage") {
    if (!stage) return fail("Etapa requerida", 422);
    if ((stage === "aprobado" || stage === "rechazado") && user.role !== "analista" && user.role !== "admin") {
      return fail("Solo analistas o administradores pueden aprobar o rechazar leads", 403);
    }

    const leads = await db.lead.findMany({ where: { id: { in: ids } } });
    await db.lead.updateMany({ where: { id: { in: ids } }, data: { stage } });

    for (const l of leads) {
      if (l.stage !== stage) {
        await logActivity({
          type: "etapa",
          description: `Etapa cambiada de ${stageLabel(l.stage)} a ${stageLabel(stage)} (acción masiva)`,
          leadId: l.id,
          userId: user.id,
        });
        await fireAutomation("lead_etapa", { leadId: l.id, stage });
      }
    }
    return ok({ updated: leads.length });
  }

  if (action === "assign") {
    const owner = ownerId ? await db.user.findUnique({ where: { id: ownerId }, select: { id: true, name: true } }) : null;
    await db.lead.updateMany({ where: { id: { in: ids } }, data: { ownerId: owner?.id ?? null } });
    for (const id of ids) {
      await logActivity({
        type: "sistema",
        description: owner ? `Responsable asignado: ${owner.name} (acción masiva)` : "Responsable removido (acción masiva)",
        leadId: id,
        userId: user.id,
      });
    }
    return ok({ updated: ids.length });
  }

  return fail("Acción no válida", 400);
}
