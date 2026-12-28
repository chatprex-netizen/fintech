import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { EXPENSE_CATEGORIES } from "@/lib/constants";
import { fail, ok, parseBody } from "@/lib/http";
import { recordTreasuryMove } from "@/lib/erp";

const round2 = (n: number) => Math.round(n * 100) / 100;

const createSchema = z.object({
  category: z.string().refine((v) => v in EXPENSE_CATEGORIES, "Categoría inválida"),
  supplier: z.string().trim().min(2, "Ingresa el proveedor").max(120),
  ruc: z.string().trim().max(20).optional(),
  documentNumber: z.string().trim().max(40).optional(),
  description: z.string().trim().min(2, "Ingresa una descripción").max(200),
  amount: z.coerce.number().positive("El monto total debe ser mayor a 0"),
  hasIgvCredit: z.boolean().default(true),
  accountId: z.string().optional(),
  status: z.enum(["pagado", "pendiente"]).default("pagado"),
  expenseDate: z.string().optional(),
});

export async function POST(req: Request) {
  const user = await apiPermission("erp:expenses");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, createSchema);
  if ("error" in parsed) return parsed.error;
  const d = parsed.data;

  const total = round2(d.amount);
  const subtotal = d.hasIgvCredit ? round2(total / 1.18) : total;
  const igvAmount = d.hasIgvCredit ? round2(total - subtotal) : 0;
  const expenseDate = d.expenseDate ? new Date(`${d.expenseDate}T12:00:00`) : new Date();

  const expense = await db.operatingExpense.create({
    data: {
      category: d.category,
      supplier: d.supplier,
      ruc: d.ruc || null,
      documentNumber: d.documentNumber || null,
      description: d.description,
      subtotal,
      igvAmount,
      amount: total,
      hasIgvCredit: d.hasIgvCredit,
      accountId: d.accountId || null,
      status: d.status,
      expenseDate,
      userId: user.id,
    },
  });

  if (d.status === "pagado" && d.accountId) {
    await recordTreasuryMove({
      accountId: d.accountId,
      type: "egreso",
      category: "gasto_operativo",
      amount: total,
      igvAmount,
      description: `Gasto: ${d.description} (${d.supplier})`,
      reference: d.documentNumber,
      expenseId: expense.id,
      userId: user.id,
      movedAt: expenseDate,
    });
  }

  return ok({ expense }, { status: 201 });
}

const payPendingSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1, "Selecciona la cuenta de pago"),
});

export async function PATCH(req: Request) {
  const user = await apiPermission("erp:expenses");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, payPendingSchema);
  if ("error" in parsed) return parsed.error;

  const existing = await db.operatingExpense.findUnique({ where: { id: parsed.data.id } });
  if (!existing) return fail("Gasto no encontrado", 404);
  if (existing.status === "pagado") return fail("Este gasto ya está pagado", 400);

  const updated = await db.operatingExpense.update({
    where: { id: existing.id },
    data: { status: "pagado", accountId: parsed.data.accountId },
  });

  await recordTreasuryMove({
    accountId: parsed.data.accountId,
    type: "egreso",
    category: "gasto_operativo",
    amount: existing.amount,
    igvAmount: existing.igvAmount,
    description: `Pago gasto: ${existing.description} (${existing.supplier})`,
    reference: existing.documentNumber,
    expenseId: existing.id,
    userId: user.id,
  });

  return ok({ expense: updated });
}
