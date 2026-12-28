import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission, apiUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { createLoan } from "@/lib/lending";
import { effectiveMonthlyRate, isSinglePayment, LENDING_DEFAULTS } from "@/lib/loan";
import { getSetting } from "@/lib/records";

const createLoanSchema = z.object({
  clientId: z.string().min(1, "Selecciona un cliente"),
  principal: z.coerce
    .number()
    .min(LENDING_DEFAULTS.minAmount, `Monto mínimo S/ ${LENDING_DEFAULTS.minAmount}`)
    .max(LENDING_DEFAULTS.maxAmount, `Monto máximo S/ ${LENDING_DEFAULTS.maxAmount}`),
  monthlyRate: z.coerce.number().min(0).max(1).optional(),
  installments: z.coerce.number().int().min(1).max(60),
  frequency: z.enum(["unico_semanal", "unico_quincenal", "unico_mensual", "unico", "semanal", "quincenal", "mensual"]).default("mensual"),
  fee: z.coerce.number().min(0).optional(),
  igvRate: z.coerce.number().min(0).max(1).optional(),
  startDate: z.string().optional(),
});

export async function GET(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status") || "";
  const clientId = searchParams.get("clientId") || "";
  const q = searchParams.get("q")?.trim() || "";
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") || 25)));

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (clientId) where.clientId = clientId;
  if (q) {
    where.OR = [
      { code: { contains: q } },
      { client: { firstName: { contains: q } } },
      { client: { lastName: { contains: q } } },
      { client: { dni: { contains: q } } },
    ];
  }

  const [loans, total] = await Promise.all([
    db.loan.findMany({
      where,
      include: {
        client: { select: { id: true, code: true, firstName: true, lastName: true, dni: true } },
        schedule: { orderBy: { number: "asc" } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.loan.count({ where }),
  ]);

  return ok({ loans, total, page, pageSize });
}

export async function POST(req: Request) {
  const user = await apiPermission("loans:create");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, createLoanSchema);
  if ("error" in parsed) return parsed.error;

  const d = parsed.data;
  const client = await db.client.findUnique({ where: { id: d.clientId } });
  if (!client) return fail("Cliente no encontrado", 404);

  const existingActiveLoan = await db.loan.findFirst({
    where: {
      clientId: d.clientId,
      status: { in: ["pendiente", "vigente", "en_mora"] },
    },
    select: { code: true, status: true },
  });
  if (existingActiveLoan) {
    return fail(
      `Este cliente ya tiene un préstamo ${existingActiveLoan.status} (${existingActiveLoan.code}). Solo se permite un préstamo vigente por cliente.`,
      409,
    );
  }

  const freq = d.frequency ?? "mensual";
  const defaultRate = Number(await getSetting("monthly_rate", String(LENDING_DEFAULTS.monthlyRate)));
  const monthlyRate = effectiveMonthlyRate(
    freq,
    d.monthlyRate ?? (Number.isFinite(defaultRate) ? defaultRate : LENDING_DEFAULTS.monthlyRate),
  );

  const loan = await createLoan({
    clientId: d.clientId,
    principal: d.principal,
    monthlyRate,
    installments: isSinglePayment(freq) ? 1 : d.installments,
    frequency: freq,
    fee: d.fee,
    igvRate: d.igvRate,
    startDate: d.startDate ? new Date(d.startDate) : new Date(),
    userId: user.id,
  });

  return ok({ loan }, { status: 201 });
}
