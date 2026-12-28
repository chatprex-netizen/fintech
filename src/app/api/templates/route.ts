import { NextRequest } from "next/server";
import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";

const templateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "El nombre es obligatorio")
    .regex(/^[a-z0-9_]+$/, "Solo minúsculas, números y guión bajo"),
  language: z.string().trim().min(2).default("es"),
  category: z.enum(["utility", "marketing", "authentication"]).default("utility"),
  body: z.string().trim().min(1, "El cuerpo de la plantilla es obligatorio"),
  variables: z.string().default(""),
  status: z.enum(["aprobada", "pendiente", "rechazada"]).default("aprobada"),
});

export async function GET() {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const templates = await db.template.findMany({ orderBy: { name: "asc" } });
  return ok({ templates });
}

export async function POST(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, templateSchema);
  if ("error" in parsed) return parsed.error;

  const exists = await db.template.findUnique({ where: { name: parsed.data.name } });
  if (exists) return fail("Ya existe una plantilla con ese nombre", 409);

  const template = await db.template.create({ data: parsed.data });
  return ok({ template }, { status: 201 });
}
