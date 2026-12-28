import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { DISBURSEMENT_BANKS, PAYMENT_METHODS } from "@/lib/constants";
import { fail, ok, parseBody } from "@/lib/http";
import { disburseLoan } from "@/lib/lending";
import { notifyLoanDisbursed } from "@/lib/notifications";

const disburseSchema = z.object({
  method: z.string().refine((v) => v in PAYMENT_METHODS, "Medio de desembolso inválido"),
  bank: z.string().refine((v) => (DISBURSEMENT_BANKS as readonly string[]).includes(v), "Banco o billetera inválido"),
  account: z.string().trim().min(4, "Ingresa el número de cuenta, CCI o celular").max(60),
  reference: z.string().trim().min(2, "Ingresa el número de operación o referencia").max(60),
  note: z.string().trim().max(300).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("loans:disburse");
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.loan.findUnique({ where: { id } });
  if (!existing) return fail("Préstamo no encontrado", 404);
  if (existing.status !== "pendiente") return fail("Solo se pueden desembolsar préstamos pendientes", 400);

  const parsed = await parseBody(req, disburseSchema);
  if ("error" in parsed) return parsed.error;

  try {
    const loan = await disburseLoan(id, user.id, parsed.data);
    const fullLoan = await db.loan.findUnique({
      where: { id: loan.id },
      include: {
        client: { select: { id: true, firstName: true, email: true, phone: true } },
        schedule: { orderBy: { number: "asc" }, take: 1 },
      },
    });
    if (fullLoan?.client) {
      await notifyLoanDisbursed({
        firstName: fullLoan.client.firstName,
        email: fullLoan.client.email,
        phone: fullLoan.client.phone,
        loanCode: fullLoan.code,
        principal: fullLoan.principal,
        dueDate: fullLoan.schedule[0]?.dueDate ?? new Date(),
        bank: parsed.data.bank,
        reference: parsed.data.reference,
        clientId: fullLoan.client.id,
      });
    }
    return ok({ loan });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo desembolsar el préstamo", 403);
  }
}
