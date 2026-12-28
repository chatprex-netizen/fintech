import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { logActivity } from "@/lib/records";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("loans:cancel");
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.loan.findUnique({ where: { id } });
  if (!existing) return fail("Préstamo no encontrado", 404);
  if (existing.status !== "pendiente") return fail("Solo se pueden anular préstamos pendientes", 400);

  const loan = await db.loan.update({
    where: { id },
    data: { status: "anulado", closedAt: new Date() },
  });

  await logActivity({
    type: "sistema",
    description: `Préstamo ${loan.code} anulado`,
    clientId: loan.clientId,
    userId: user.id,
  });

  return ok({ loan });
}
