import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { isSinglePayment } from "@/lib/loan";
import { settleLoan } from "@/lib/lending";

const settleSchema = z.object({
  settlementDate: z.string().optional(),
  method: z.enum(["transferencia", "yape", "plin", "ligo", "pagoefectivo", "deposito", "efectivo"]).default("transferencia"),
  reference: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("payments:register");
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.loan.findUnique({ where: { id } });
  if (!existing) return fail("Préstamo no encontrado", 404);
  if (!["vigente", "en_mora"].includes(existing.status)) {
    return fail("Solo se pueden cancelar préstamos vigentes o en mora", 400);
  }
  if (isSinglePayment(existing.frequency) || existing.installments <= 1) {
    return fail("La liquidación anticipada aplica únicamente a préstamos en cuotas", 400);
  }

  const parsed = await parseBody(req, settleSchema);
  if ("error" in parsed) return parsed.error;

  const settlementDate = parsed.data.settlementDate ? new Date(parsed.data.settlementDate) : new Date();
  if (Number.isNaN(settlementDate.getTime())) {
    return fail("Fecha de cancelación inválida", 422);
  }

  const result = await settleLoan({
    loanId: id,
    settlementDate,
    method: parsed.data.method ?? "transferencia",
    reference: parsed.data.reference,
    note: parsed.data.note,
    userId: user.id,
  });

  return ok(result, { status: 201 });
}
