import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { logActivity } from "@/lib/records";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser(["admin", "supervisor"]);
  if (user instanceof Response) return user;

  const { id } = await params;
  const loan = await db.loan.findUnique({
    where: { id },
    include: { client: { select: { id: true, firstName: true, lastName: true, dni: true } } },
  });
  if (!loan) return fail("Préstamo no encontrado", 404);

  const updated = await db.loan.update({
    where: { id },
    data: {
      supervisorApprovedById: user.id,
      supervisorApprovedAt: new Date(),
    },
  });

  await logActivity({
    type: "sistema",
    description: `Desembolso autorizado por supervisor (${user.name}) para ${loan.code} pese a alerta en Central de Riesgos`,
    clientId: loan.clientId,
    userId: user.id,
  });

  return ok({ loan: updated });
}
