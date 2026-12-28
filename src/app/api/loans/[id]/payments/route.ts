import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { registerPayment } from "@/lib/lending";

const paymentSchema = z.object({
  amount: z.coerce.number().positive("El monto debe ser mayor a 0"),
  method: z.enum(["transferencia", "yape", "plin", "ligo", "pagoefectivo", "deposito", "efectivo"]).default("transferencia"),
  reference: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional(),
  paidAt: z.string().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("payments:register");
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.loan.findUnique({ where: { id } });
  if (!existing) return fail("Préstamo no encontrado", 404);
  if (["pendiente", "anulado", "pagado"].includes(existing.status)) {
    return fail("No se puede registrar pagos en este estado", 400);
  }

  const parsed = await parseBody(req, paymentSchema);
  if ("error" in parsed) return parsed.error;

  const payment = await registerPayment({
    loanId: id,
    amount: parsed.data.amount,
    method: parsed.data.method ?? "transferencia",
    reference: parsed.data.reference,
    note: parsed.data.note,
    paidAt: parsed.data.paidAt ? new Date(parsed.data.paidAt) : new Date(),
    userId: user.id,
  });

  return ok({ payment }, { status: 201 });
}
