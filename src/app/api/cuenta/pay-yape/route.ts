import { z } from "zod";
import { db } from "@/lib/db";
import { getClientSession } from "@/lib/client-auth";
import { fail, ok } from "@/lib/http";
import { chargeYapeViaCulqi } from "@/lib/culqi";
import { registerPayment, renewalRequirements } from "@/lib/lending";
import { notifyTeamViaWaha } from "@/lib/waha";

const schema = z.object({
  loanId: z.string().min(1),
  amount: z.coerce.number().positive(),
  phone: z.string().min(9),
  otpCode: z.string().regex(/^\d{6}$/, "El código de aprobación Yape debe tener 6 dígitos"),
});

/**
 * Cobro automático con Yape (Culqi) desde Mi cuenta (/cuenta).
 * Concilia el préstamo al instante y actualiza tesorería y cronograma.
 */
export async function POST(req: Request) {
  const session = await getClientSession();
  if (!session) return fail("Debes iniciar sesión en Mi cuenta", 401);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail("Formato inválido", 400);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message || "Datos inválidos", 422);
  }

  const loan = await db.loan.findUnique({
    where: { id: parsed.data.loanId },
    include: {
      client: true,
      schedule: { orderBy: { number: "asc" } },
      payments: true,
    },
  });

  if (!loan || loan.client.dni !== session.dni) {
    return fail("Préstamo no encontrado para tu cuenta", 404);
  }
  if (!["vigente", "en_mora"].includes(loan.status)) {
    return fail("Este préstamo no se encuentra vigente para recibir pagos", 422);
  }

  const reqs = renewalRequirements(loan);
  const maxPayable = Math.round((reqs.remainingBalance + 0.05) * 100) / 100;
  if (parsed.data.amount > maxPayable) {
    return fail(`El monto excede tu saldo pendiente de S/ ${reqs.remainingBalance.toFixed(2)}`, 422);
  }

  const charge = await chargeYapeViaCulqi({
    amountPen: parsed.data.amount,
    phone: parsed.data.phone,
    otpCode: parsed.data.otpCode,
    email: loan.client.email || "",
    loanId: loan.id,
    loanCode: loan.code,
    dni: loan.client.dni,
  });

  if (!charge.ok) {
    return fail(charge.error, 402);
  }

  // Conciliación instantánea en el motor de préstamos y tesorería
  const payment = await registerPayment({
    loanId: loan.id,
    amount: charge.amount,
    method: "yape",
    bank: charge.mode === "sandbox" ? "Yape (Culqi Sandbox)" : "Yape (Culqi)",
    reference: charge.reference,
    note: `Cobro automático Yape vía Culqi (${charge.chargeId})`,
  });

  await notifyTeamViaWaha(
    `✅ *Pago recibido (Yape Automático)*\nCliente: ${loan.client.firstName} ${loan.client.lastName} (DNI ${loan.client.dni})\nPréstamo: ${loan.code}\nMonto: S/ ${charge.amount.toFixed(2)}\nOperación: ${charge.reference}`,
  );

  return ok({
    paymentId: payment.id,
    reference: charge.reference,
    chargeId: charge.chargeId,
    mode: charge.mode,
    message: charge.message,
  });
}
