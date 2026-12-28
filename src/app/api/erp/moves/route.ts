import { z } from "zod";
import { apiPermission } from "@/lib/auth";
import { ok, parseBody } from "@/lib/http";
import { recordTreasuryMove } from "@/lib/erp";

const schema = z.object({
  accountId: z.string().min(1, "Selecciona una cuenta"),
  type: z.enum(["ingreso", "egreso"]),
  category: z.enum(["ajuste", "pago_cuota", "desembolso", "gasto_operativo", "aporte_capital", "retiro_capital"]).default("ajuste"),
  amount: z.coerce.number().positive("El monto debe ser mayor a 0"),
  description: z.string().trim().min(2, "Ingresa una descripción").max(200),
  reference: z.string().trim().max(80).optional(),
});

export async function POST(req: Request) {
  const user = await apiPermission("erp:treasury");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  const move = await recordTreasuryMove({
    ...parsed.data,
    category: parsed.data.category ?? "ajuste",
    userId: user.id,
  });

  return ok({ move }, { status: 201 });
}
