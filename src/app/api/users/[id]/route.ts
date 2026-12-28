import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";

const patchSchema = z.object({
  role: z.enum(["admin", "supervisor", "analista", "cobranza", "caja", "asesor"]).optional(),
  active: z.boolean().optional(),
  name: z.string().trim().min(2).optional(),
  supervisorId: z.string().nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const currentUser = await apiUser(["admin"]);
  if (currentUser instanceof Response) return currentUser;

  const { id } = await params;
  const parsed = await parseBody(req, patchSchema);
  if ("error" in parsed) return parsed.error;

  if (id === currentUser.id && parsed.data.active === false) {
    return fail("No puedes desactivar tu propia cuenta", 400);
  }

  const target = await db.user.findUnique({ where: { id } });
  if (!target) return fail("Usuario no encontrado", 404);

  const updated = await db.user.update({
    where: { id },
    data: {
      ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
      ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.supervisorId !== undefined ? { supervisorId: parsed.data.supervisorId || null } : {}),
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      supervisorId: true,
      active: true,
      createdAt: true,
    },
  });

  return ok(updated);
}
