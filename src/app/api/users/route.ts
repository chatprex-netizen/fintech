import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { ok } from "@/lib/http";

export async function GET() {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const users = await db.user.findMany({
    where: { active: true },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });

  return ok({ users });
}
