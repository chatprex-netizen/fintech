import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { ok, parseBody } from "@/lib/http";
import { dniSchema, phoneSchema } from "@/lib/validation";
import { scoreLead } from "@/lib/scoring";
import { logActivity, nextCode } from "@/lib/records";
import { fireAutomation } from "@/lib/automations";

const createLeadSchema = z.object({
  firstName: z.string().trim().min(1, "El nombre es obligatorio").max(100),
  lastName: z.string().trim().min(1, "El apellido es obligatorio").max(100),
  dni: dniSchema,
  phone: phoneSchema,
  email: z.string().trim().email("Correo inválido").optional().or(z.literal("")),
  amount: z.coerce.number().min(100, "Monto mínimo S/ 100").max(100000),
  installments: z.coerce.number().int().min(1).max(48).default(6),
  purpose: z.string().optional(),
  monthlyIncome: z.coerce.number().min(0).optional(),
  employment: z.string().optional(),
  address: z.string().trim().max(180).optional(),
  district: z.string().trim().max(80).optional(),
  workplace: z.string().trim().max(120).optional(),
  workAddress: z.string().trim().max(180).optional(),
  workPhone: z.string().trim().max(30).optional(),
  birthDate: z.string().optional(),
  source: z.string().default("manual"),
  ownerId: z.string().optional().nullable(),
});

export async function GET(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() || "";
  const stage = searchParams.get("stage") || "";
  const ownerId = searchParams.get("ownerId") || "";
  const source = searchParams.get("source") || "";
  const from = searchParams.get("from") || "";
  const to = searchParams.get("to") || "";
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") || 25)));

  const where: Record<string, unknown> = {};
  if (stage) where.stage = stage;
  if (ownerId) where.ownerId = ownerId === "unassigned" ? null : ownerId;
  if (source) where.source = source;
  if (from || to) {
    const createdAt: { gte?: Date; lte?: Date } = {};
    if (from) createdAt.gte = new Date(from);
    if (to) {
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      createdAt.lte = end;
    }
    where.createdAt = createdAt;
  }
  if (q) {
    where.OR = [
      { firstName: { contains: q } },
      { lastName: { contains: q } },
      { dni: { contains: q } },
      { phone: { contains: q } },
      { code: { contains: q } },
    ];
  }

  const [leads, total] = await Promise.all([
    db.lead.findMany({
      where,
      include: {
        owner: { select: { id: true, name: true } },
        documents: { select: { id: true, type: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.lead.count({ where }),
  ]);

  return ok({ leads, total, page, pageSize });
}

export async function POST(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, createLeadSchema);
  if ("error" in parsed) return parsed.error;

  const data = parsed.data;
  const installments = data.installments ?? 6;
  const birthDate = data.birthDate ? new Date(data.birthDate) : null;
  const { score } = scoreLead({
    amount: data.amount,
    installments,
    monthlyIncome: data.monthlyIncome ?? null,
    employment: data.employment ?? null,
    birthDate,
    phoneVerified: false,
  });

  const code = await nextCode("lead");
  const lead = await db.lead.create({
    data: {
      code,
      firstName: data.firstName,
      lastName: data.lastName,
      dni: data.dni,
      phone: data.phone,
      email: data.email || null,
      amount: data.amount,
      installments,
      purpose: data.purpose || null,
      monthlyIncome: data.monthlyIncome ?? null,
      employment: data.employment || null,
      address: data.address || null,
      district: data.district || null,
      workplace: data.workplace || null,
      workAddress: data.workAddress || null,
      workPhone: data.workPhone || null,
      birthDate,
      source: data.source || "manual",
      stage: "nuevo",
      score,
      ownerId: data.ownerId || user.id,
    },
  });

  await logActivity({
    type: "sistema",
    description: `Lead ${code} registrado manualmente`,
    leadId: lead.id,
    userId: user.id,
  });

  await fireAutomation("lead_creado", { leadId: lead.id });

  return ok({ lead }, { status: 201 });
}
