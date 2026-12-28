import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { COLLECTION_ACTION_TYPES, COLLECTION_RESULTS } from "@/lib/constants";
import { logActivity } from "@/lib/records";

const actionSchema = z.object({
  loanId: z.string().min(1),
  clientId: z.string().min(1),
  type: z.enum(["llamada", "whatsapp", "visita", "email", "nota"]),
  result: z.enum(["contactado", "no_contesta", "promesa", "rechaza", "numero_errado", "pagado"]),
  promiseDate: z.string().optional().nullable(),
  promiseAmount: z.coerce.number().positive().optional().nullable(),
  note: z.string().trim().max(1000).optional().nullable(),
});

export async function POST(req: Request) {
  const user = await apiPermission("collections:manage");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, actionSchema);
  if ("error" in parsed) return parsed.error;

  const d = parsed.data;
  if (d.result === "promesa" && (!d.promiseDate || !d.promiseAmount)) {
    return fail("Para registrar una promesa indica fecha y monto", 422);
  }

  const loan = await db.loan.findUnique({ where: { id: d.loanId } });
  if (!loan) return fail("Préstamo no encontrado", 404);

  const action = await db.collectionAction.create({
    data: {
      loanId: d.loanId,
      clientId: d.clientId,
      type: d.type,
      result: d.result,
      promiseDate: d.result === "promesa" && d.promiseDate ? new Date(d.promiseDate) : null,
      promiseAmount: d.result === "promesa" ? d.promiseAmount ?? null : null,
      promiseStatus: d.result === "promesa" ? "pendiente" : null,
      note: d.note || null,
      userId: user.id,
    },
    include: { user: { select: { id: true, name: true } } },
  });

  const typeLabel = COLLECTION_ACTION_TYPES[d.type] ?? d.type;
  const resultLabel = COLLECTION_RESULTS[d.result] ?? d.result;
  await logActivity({
    type: "llamada",
    description: `Gestión de cobranza (${typeLabel} · ${resultLabel}) en ${loan.code}${d.note ? `: ${d.note}` : ""}`,
    clientId: d.clientId,
    userId: user.id,
  });

  return ok({ action }, { status: 201 });
}
