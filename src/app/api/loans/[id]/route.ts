import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { buildSchedule, effectiveMonthlyRate, isSinglePayment } from "@/lib/loan";
import { logActivity } from "@/lib/records";

const patchLoanSchema = z.object({
  principal: z.coerce.number().min(100).max(100000).optional(),
  monthlyRate: z.coerce.number().min(0).max(1).optional(),
  installments: z.coerce.number().int().min(1).max(60).optional(),
  frequency: z
    .enum(["unico_semanal", "unico_quincenal", "unico_mensual", "unico", "semanal", "quincenal", "mensual"])
    .optional(),
  fee: z.coerce.number().min(0).optional(),
  igvRate: z.coerce.number().min(0).max(1).optional(),
  startDate: z.string().optional(),
});

/** Permite editar un préstamo pendiente (recalculando cronograma y total) antes del desembolso. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser(["admin", "supervisor", "analista"]);
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.loan.findUnique({ where: { id } });
  if (!existing) return fail("Préstamo no encontrado", 404);
  if (existing.status !== "pendiente") {
    return fail("Solo se pueden editar préstamos en estado pendiente (antes de desembolsar).", 409);
  }

  const parsed = await parseBody(req, patchLoanSchema);
  if ("error" in parsed) return parsed.error;
  const d = parsed.data;

  const principal = d.principal ?? existing.principal;
  const frequency = d.frequency ?? existing.frequency;
  const installments = isSinglePayment(frequency) ? 1 : (d.installments ?? existing.installments);
  const fee = d.fee ?? existing.fee;
  const igvRate = d.igvRate ?? existing.igvRate;
  const startDate = d.startDate ? new Date(d.startDate) : existing.startDate;
  const monthlyRate =
    d.monthlyRate !== undefined ? d.monthlyRate : effectiveMonthlyRate(frequency, undefined, principal);

  const rows = buildSchedule({ principal, monthlyRate, installments, frequency, fee, igvRate, startDate });
  const totalAmount = Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100;

  const loan = await db.$transaction(async (tx) => {
    await tx.installment.deleteMany({ where: { loanId: id } });
    return tx.loan.update({
      where: { id },
      data: {
        principal,
        monthlyRate,
        installments: rows.length,
        frequency,
        fee,
        igvRate,
        totalAmount,
        startDate,
        schedule: {
          create: rows.map((r) => ({
            number: r.number,
            dueDate: r.dueDate,
            principal: r.principal,
            interest: r.interest,
            amount: r.amount,
          })),
        },
      },
      include: { schedule: { orderBy: { number: "asc" } } },
    });
  });

  await logActivity({
    type: "sistema",
    description: `Préstamo ${loan.code} editado (Capital S/ ${principal.toFixed(2)}, Total S/ ${totalAmount.toFixed(2)})`,
    clientId: loan.clientId,
    userId: user.id,
  });

  return ok({ loan });
}

/** Elimina un préstamo y sus registros asociados (solo administradores). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser(["admin"]);
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.loan.findUnique({ where: { id } });
  if (!existing) return fail("Préstamo no encontrado", 404);

  await db.$transaction([
    db.treasuryMove.deleteMany({ where: { loanId: id } }),
    db.collectionAction.deleteMany({ where: { loanId: id } }),
    db.payment.deleteMany({ where: { loanId: id } }),
    db.installment.deleteMany({ where: { loanId: id } }),
    db.loan.delete({ where: { id } }),
  ]);

  await logActivity({
    type: "sistema",
    description: `Préstamo ${existing.code} eliminado por administrador`,
    clientId: existing.clientId,
    userId: user.id,
  });

  return ok({ ok: true, deletedId: id });
}
