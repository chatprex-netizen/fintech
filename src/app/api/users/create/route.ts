import bcrypt from "bcryptjs";
import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";

const createSchema = z.object({
  name: z.string().trim().min(2, "Ingresa el nombre completo"),
  email: z.string().trim().email("Correo inválido").toLowerCase(),
  role: z.enum(["admin", "supervisor", "analista", "cobranza", "caja", "asesor"]),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres"),
  supervisorId: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  const user = await apiUser(["admin"]);
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, createSchema);
  if ("error" in parsed) return parsed.error;

  const exists = await db.user.findUnique({ where: { email: parsed.data.email } });
  if (exists) return fail("Ya existe un usuario con ese correo", 409);

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const created = await db.user.create({
    data: {
      name: parsed.data.name,
      email: parsed.data.email,
      role: parsed.data.role,
      passwordHash,
      supervisorId: parsed.data.supervisorId || null,
      active: true,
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

  return ok(created, { status: 201 });
}
