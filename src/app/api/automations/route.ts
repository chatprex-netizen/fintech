import { NextRequest } from "next/server";
import { z } from "zod";
import { apiPermission, apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ok, parseBody } from "@/lib/http";

const createSchema = z.object({
  name: z.string().trim().min(2, "El nombre es obligatorio"),
  description: z.string().trim().nullable().optional(),
  active: z.boolean().default(true),
  trigger: z.enum([
    "lead_creado",
    "lead_etapa",
    "prestamo_desembolsado",
    "cuota_por_vencer",
    "cuota_vencida",
    "pago_recibido",
    "mensaje_entrante",
  ]),
  config: z.string().default("{}"),
  templateId: z.string().nullable().optional(),
  message: z.string().nullable().optional(),
});

export async function GET() {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const [automations, logs] = await Promise.all([
    db.automation.findMany({ orderBy: { createdAt: "asc" } }),
    db.automationLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { automation: { select: { id: true, name: true, trigger: true } } },
    }),
  ]);

  return ok({ automations, logs });
}

export async function POST(req: NextRequest) {
  const user = await apiPermission("automations:manage");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, createSchema);
  if ("error" in parsed) return parsed.error;

  const automation = await db.automation.create({
    data: {
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      active: parsed.data.active,
      trigger: parsed.data.trigger,
      config: parsed.data.config,
      templateId: parsed.data.templateId || null,
      message: parsed.data.templateId ? null : parsed.data.message || null,
    },
  });

  return ok({ automation }, { status: 201 });
}
