import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fullName } from "@/lib/format";
import { ok, parseBody } from "@/lib/http";
import { reconcileBankLines } from "@/lib/reconcile";

const schema = z.object({
  csvText: z.string().min(3, "Pega o sube las líneas del extracto bancario"),
});

/**
 * Cruza líneas de extracto bancario (fecha;operacion;descripcion;monto)
 * contra Payment (verificados y pendientes) por N.º de operación, código o cliente + monto.
 */
export async function POST(req: Request) {
  const user = await apiPermission("erp:treasury");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  const payments = await db.payment.findMany({
    where: { status: { in: ["verificado", "pendiente_verificacion"] } },
    include: {
      loan: {
        select: {
          code: true,
          client: { select: { firstName: true, lastName: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 400,
  });

  const summary = reconcileBankLines(
    parsed.data.csvText,
    payments.map((p) => ({
      id: p.id,
      loanCode: p.loan.code,
      clientName: fullName(p.loan.client),
      amount: p.amount,
      reference: p.reference,
      status: p.status,
    })),
  );

  return ok(summary);
}
