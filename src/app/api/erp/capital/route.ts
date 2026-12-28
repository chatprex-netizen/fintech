import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { ok, parseBody } from "@/lib/http";
import { recordTreasuryMove } from "@/lib/erp";

const schema = z.object({
  type: z.enum(["aporte", "retiro"]),
  partnerName: z.string().trim().min(2, "Ingresa el nombre del socio o fondeador").max(100),
  amount: z.coerce.number().positive("El monto debe ser mayor a 0"),
  accountId: z.string().min(1, "Selecciona la cuenta de tesorería"),
  note: z.string().trim().max(250).optional(),
});

export async function POST(req: Request) {
  const user = await apiPermission("erp:expenses");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;
  const d = parsed.data;

  const move = await db.capitalMove.create({
    data: {
      type: d.type,
      partnerName: d.partnerName,
      amount: d.amount,
      accountId: d.accountId,
      note: d.note || null,
      userId: user.id,
    },
  });

  await recordTreasuryMove({
    accountId: d.accountId,
    type: d.type === "aporte" ? "ingreso" : "egreso",
    category: d.type === "aporte" ? "aporte_capital" : "retiro_capital",
    amount: d.amount,
    description: `${d.type === "aporte" ? "Aporte" : "Retiro"} de capital: ${d.partnerName}`,
    userId: user.id,
  });

  return ok({ move }, { status: 201 });
}
