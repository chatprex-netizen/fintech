import { db } from "@/lib/db";
import { ok, fail } from "@/lib/http";
import { registerPayment } from "@/lib/lending";

/**
 * Webhook oficial de Culqi para confirmar cargos Yape/Tarjeta de forma idempotente.
 * Configurar en panel de Culqi: https://tu-dominio.pe/api/webhooks/culqi
 */
export async function POST(req: Request) {
  try {
    const event = await req.json();
    const eventType = String(event?.type || "");
    const data = event?.data;

    if (eventType === "charge.creation.succeeded" && data) {
      const loanId = data?.metadata?.loanId;
      const chargeId = String(data?.id || "");
      const reference = String(data?.reference_code || chargeId);
      const amountPen = Number(data?.amount || 0) / 100;

      if (loanId && amountPen > 0 && reference) {
        // Idempotencia: evitar aplicar el mismo cargo dos veces
        const existing = await db.payment.findFirst({
          where: { loanId, reference },
          select: { id: true },
        });
        if (!existing) {
          await registerPayment({
            loanId,
            amount: amountPen,
            method: "yape",
            bank: "Yape (Culqi Webhook)",
            reference,
            note: `Conciliado vía webhook Culqi (${chargeId})`,
          });
        }
      }
    }

    return ok({ received: true });
  } catch (err) {
    console.error("Culqi webhook error:", err);
    return fail("Payload inválido", 400);
  }
}
