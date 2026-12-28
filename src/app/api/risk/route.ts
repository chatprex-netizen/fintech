import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { ok, parseBody } from "@/lib/http";
import { checkInternalRisk } from "@/lib/risk";

const createAlertSchema = z.object({
  dni: z.string().trim().min(8, "Ingresa un DNI válido").max(12),
  phone: z.string().trim().max(20).optional(),
  fullName: z.string().trim().min(2, "Ingresa el nombre completo").max(120),
  severity: z.enum(["observado", "alto", "bloqueado"]).default("alto"),
  reason: z.string().trim().min(3, "Ingresa el motivo").max(180),
  notes: z.string().trim().max(400).optional(),
});

export async function GET(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { searchParams } = new URL(req.url);
  const dni = searchParams.get("dni")?.trim();
  const phone = searchParams.get("phone")?.trim();
  if (dni) {
    const summary = await checkInternalRisk(dni, phone);
    return ok(summary);
  }

  const q = searchParams.get("q")?.trim() || "";
  const alerts = await db.riskAlert.findMany({
    where: q
      ? {
          OR: [
            { dni: { contains: q } },
            { fullName: { contains: q } },
            { phone: { contains: q } },
            { reason: { contains: q } },
          ],
        }
      : undefined,
    include: { reportedBy: { select: { name: true, role: true } } },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    take: 150,
  });

  return ok({ alerts });
}

export async function POST(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, createAlertSchema);
  if ("error" in parsed) return parsed.error;

  const alert = await db.riskAlert.create({
    data: {
      dni: parsed.data.dni,
      phone: parsed.data.phone || null,
      fullName: parsed.data.fullName,
      severity: parsed.data.severity,
      reason: parsed.data.reason,
      notes: parsed.data.notes || null,
      reportedById: user.id,
      active: true,
    },
    include: { reportedBy: { select: { name: true, role: true } } },
  });

  return ok({ alert }, { status: 201 });
}
