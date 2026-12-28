import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";

const openSchema = z.object({
  action: z.literal("open"),
  openingBalance: z.coerce.number().min(0),
  notes: z.string().trim().max(300).optional(),
});

const closeSchema = z.object({
  action: z.literal("close"),
  sessionId: z.string().min(1),
  countedBalance: z.coerce.number().min(0),
  notes: z.string().trim().max(300).optional(),
});

const schema = z.discriminatedUnion("action", [openSchema, closeSchema]);

export async function POST(req: Request) {
  const user = await apiPermission("erp:treasury");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  if (parsed.data.action === "open") {
    const existing = await db.cashSession.findFirst({ where: { status: "abierta" } });
    if (existing) return fail("Ya hay una sesión de caja abierta. Ciérrala antes de abrir otra.", 409);

    const session = await db.cashSession.create({
      data: {
        userId: user.id,
        openingBalance: parsed.data.openingBalance,
        expectedBalance: parsed.data.openingBalance,
        notes: parsed.data.notes || null,
      },
    });
    return ok({ session }, { status: 201 });
  }

  const current = await db.cashSession.findUnique({ where: { id: parsed.data.sessionId } });
  if (!current || current.status !== "abierta") return fail("Sesión de caja no encontrada o ya cerrada.", 404);

  const moves = await db.treasuryMove.findMany({
    where: { movedAt: { gte: current.openedAt } },
    select: { type: true, amount: true },
  });

  const inflows = moves.filter((m) => m.type === "ingreso").reduce((s, m) => s + m.amount, 0);
  const outflows = moves.filter((m) => m.type === "egreso").reduce((s, m) => s + m.amount, 0);
  const expected = Math.round((current.openingBalance + inflows - outflows) * 100) / 100;
  const difference = Math.round((parsed.data.countedBalance - expected) * 100) / 100;

  const closed = await db.cashSession.update({
    where: { id: current.id },
    data: {
      closedAt: new Date(),
      totalInflows: Math.round(inflows * 100) / 100,
      totalOutflows: Math.round(outflows * 100) / 100,
      expectedBalance: expected,
      countedBalance: parsed.data.countedBalance,
      difference,
      status: "cerrada",
      notes: parsed.data.notes ?? current.notes,
    },
  });

  return ok({ session: closed });
}
