import { apiPermission } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { outstanding, verifyPendingPayment } from "@/lib/lending";
import { notifyPaymentConfirmed } from "@/lib/notifications";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("payments:verify");
  if (user instanceof Response) return user;

  const { id } = await params;
  try {
    const payment = await verifyPendingPayment(id, user.id);
    const loan = await db.loan.findUnique({
      where: { id: payment.loanId },
      include: {
        client: { select: { id: true, firstName: true, email: true, phone: true } },
        schedule: true,
      },
    });
    if (loan?.client) {
      await notifyPaymentConfirmed({
        firstName: loan.client.firstName,
        email: loan.client.email,
        phone: loan.client.phone,
        loanCode: loan.code,
        amount: payment.amount,
        remainingBalance: outstanding(loan.schedule),
        clientId: loan.client.id,
      });
    }
    return ok({ payment });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo verificar el pago", 400);
  }
}
