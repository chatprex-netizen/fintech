import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { stageLabel } from "@/lib/constants";
import { logActivity } from "@/lib/records";
import { fireAutomation } from "@/lib/automations";
import { recordAutoRiskAlert } from "@/lib/risk";

const patchLeadSchema = z.object({
  firstName: z.string().trim().min(2).max(80).optional(),
  lastName: z.string().trim().min(2).max(80).optional(),
  dni: z.string().trim().regex(/^\d{8}$/, "DNI debe tener 8 dígitos").optional(),
  phone: z.string().trim().min(9).max(20).optional(),
  email: z.string().trim().email("Correo inválido").nullable().optional().or(z.literal("")),
  stage: z.enum(["nuevo", "contactado", "evaluacion", "aprobado", "rechazado", "convertido"]).optional(),
  ownerId: z.string().nullable().optional(),
  lostReason: z.string().trim().max(500).nullable().optional(),
  followUpNote: z.string().trim().max(500).nullable().optional(),
  reportToRisk: z.boolean().optional(),
  amount: z.coerce.number().min(100).max(100000).optional(),
  installments: z.coerce.number().int().min(1).max(48).optional(),
  address: z.string().trim().max(180).nullable().optional(),
  district: z.string().trim().max(80).nullable().optional(),
  workplace: z.string().trim().max(120).nullable().optional(),
  workAddress: z.string().trim().max(180).nullable().optional(),
  workPhone: z.string().trim().max(30).nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.lead.findUnique({ where: { id } });
  if (!existing) return fail("Lead no encontrado", 404);

  const parsed = await parseBody(req, patchLeadSchema);
  if ("error" in parsed) return parsed.error;

  const { firstName, lastName, dni, phone, email, stage, ownerId, lostReason, followUpNote, reportToRisk, amount, installments, address, district, workplace, workAddress, workPhone } = parsed.data;

  // Aprobar o rechazar requiere rol analista, supervisor o admin
  if (stage && (stage === "aprobado" || stage === "rechazado") && stage !== existing.stage) {
    if (user.role !== "analista" && user.role !== "supervisor" && user.role !== "admin") {
      return fail("Solo analistas, supervisores o administradores pueden aprobar o rechazar leads", 403);
    }
  }

  if (stage === "rechazado" && !lostReason && !existing.lostReason) {
    return fail("Debes indicar el motivo de rechazo", 422);
  }

  const updateData: Record<string, unknown> = {};
  if (firstName !== undefined) updateData.firstName = firstName;
  if (lastName !== undefined) updateData.lastName = lastName;
  if (dni !== undefined) updateData.dni = dni;
  if (phone !== undefined) updateData.phone = phone;
  if (email !== undefined) updateData.email = email || null;
  if (stage !== undefined) {
    updateData.stage = stage;
    if (stage !== "nuevo" && !existing.firstContactAt) {
      updateData.firstContactAt = new Date();
    }
    if ((stage === "aprobado" || stage === "convertido") && !existing.approvedAt) {
      updateData.approvedAt = new Date();
    }
  }
  if (ownerId !== undefined) updateData.ownerId = ownerId || null;
  if (lostReason !== undefined) updateData.lostReason = lostReason || null;
  if (amount !== undefined) updateData.amount = amount;
  if (installments !== undefined) updateData.installments = installments;
  if (address !== undefined) updateData.address = address || null;
  if (district !== undefined) updateData.district = district || null;
  if (workplace !== undefined) updateData.workplace = workplace || null;
  if (workAddress !== undefined) updateData.workAddress = workAddress || null;
  if (workPhone !== undefined) updateData.workPhone = workPhone || null;

  const lead = await db.lead.update({
    where: { id },
    data: updateData,
    include: { owner: { select: { id: true, name: true } } },
  });

  if (stage && stage !== existing.stage) {
    const detail = stage === "rechazado" && lostReason ? ` (${lostReason})` : "";
    const noteText = followUpNote ? ` · Seguimiento: ${followUpNote}` : "";
    await logActivity({
      type: "etapa",
      description: `Etapa cambiada de ${stageLabel(existing.stage)} a ${stageLabel(stage)}${detail}${noteText}`,
      leadId: lead.id,
      userId: user.id,
      meta: { from: existing.stage, to: stage, lostReason: lostReason ?? undefined, followUpNote: followUpNote ?? undefined },
    });

    if (stage === "rechazado") {
      const r = (lostReason || "").toLowerCase();
      const isRiskReason =
        reportToRisk === true ||
        r.includes("referencias") ||
        r.includes("sobreendeudado") ||
        r.includes("domicilio") ||
        r.includes("ingresos") ||
        r.includes("document") ||
        r.includes("dni");
      if (reportToRisk !== false && isRiskReason) {
        const severity =
          r.includes("referencias") || r.includes("document") || r.includes("dni")
            ? "alto"
            : "observado";
        await recordAutoRiskAlert({
          dni: lead.dni,
          phone: lead.phone,
          fullName: `${lead.firstName} ${lead.lastName}`,
          severity,
          reason: lostReason || "Rechazo en evaluación",
          notes: followUpNote || `Registrado automáticamente desde lead ${lead.code}`,
          reportedById: user.id,
        });
      }
    }

    await fireAutomation("lead_etapa", { leadId: lead.id, stage });
  }

  if (ownerId !== undefined && ownerId !== existing.ownerId) {
    await logActivity({
      type: "sistema",
      description: lead.owner ? `Responsable asignado: ${lead.owner.name}` : "Responsable removido",
      leadId: lead.id,
      userId: user.id,
    });
  }

  return ok({ lead });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser(["admin", "supervisor"]);
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.lead.findUnique({ where: { id } });
  if (!existing) return fail("Lead no encontrado", 404);

  await db.$transaction([
    db.document.deleteMany({ where: { leadId: id } }),
    db.task.deleteMany({ where: { leadId: id } }),
    db.activity.deleteMany({ where: { leadId: id } }),
    db.conversation.updateMany({ where: { leadId: id }, data: { leadId: null } }),
    db.lead.delete({ where: { id } }),
  ]);

  return ok({ ok: true, deletedId: id });
}
