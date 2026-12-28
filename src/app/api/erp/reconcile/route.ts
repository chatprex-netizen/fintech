import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { ok, parseBody } from "@/lib/http";

const schema = z.object({
  csvText: z.string().min(3, "Pega o sube las líneas del extracto bancario"),
});

/**
 * Cruza líneas de extracto bancario (fecha;operacion;descripcion;monto)
 * contra Payment (verificados y pendientes) por N.º de operación y monto.
 */
export async function POST(req: Request) {
  const user = await apiPermission("erp:treasury");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  const lines = parsed.data.csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const payments = await db.payment.findMany({
    where: { status: { in: ["verificado", "pendiente_verificacion"] } },
    include: { loan: { select: { code: true } } },
    orderBy: { createdAt: "desc" },
    take: 300,
  });

  const results = lines.map((line) => {
    const cols = line.split(/[;,\t]+/).map((c) => c.trim());
    const amountCol = cols.find((c) => /^-?\d+([.,]\d{1,2})?$/.test(c.replace(/\s/g, "")));
    const parsedAmount = amountCol ? Math.abs(Number(amountCol.replace(",", "."))) : null;

    const matched = payments.find((p) => {
      const refMatch =
        p.reference &&
        p.reference.length >= 3 &&
        line.toLowerCase().includes(p.reference.toLowerCase());
      const amtMatch = parsedAmount !== null && Math.abs(p.amount - parsedAmount) < 0.05;
      return refMatch || (amtMatch && cols.some((c) => c.includes(p.loan.code)));
    });

    return {
      raw: line,
      amount: parsedAmount,
      matchedPayment: matched
        ? {
            id: matched.id,
            loanCode: matched.loan.code,
            amount: matched.amount,
            reference: matched.reference,
            status: matched.status,
          }
        : null,
    };
  });

  return ok({
    totalLines: results.length,
    matchedCount: results.filter((r) => r.matchedPayment).length,
    results,
  });
}
