import { NextRequest } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";

const updateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .regex(/^[a-z0-9_]+$/, "Solo minúsculas, números y guión bajo")
    .optional(),
  language: z.string().trim().min(2).optional(),
  category: z.enum(["utility", "marketing", "authentication"]).optional(),
  body: z.string().trim().min(1).optional(),
  variables: z.string().optional(),
  status: z.enum(["aprobada", "pendiente", "rechazada"]).optional(),
});

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const parsed = await parseBody(req, updateSchema);
  if ("error" in parsed) return parsed.error;

  const existing = await db.template.findUnique({ where: { id } });
  if (!existing) return fail("Plantilla no encontrada", 404);

  if (parsed.data.name && parsed.data.name !== existing.name) {
    const dup = await db.template.findUnique({ where: { name: parsed.data.name } });
    if (dup) return fail("Ya existe una plantilla con ese nombre", 409);
  }

  const template = await db.template.update({
    where: { id },
    data: parsed.data,
  });
  return ok({ template });
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const existing = await db.template.findUnique({ where: { id } });
  if (!existing) return fail("Plantilla no encontrada", 404);

  await db.template.delete({ where: { id } });
  return ok({ deleted: true });
}
