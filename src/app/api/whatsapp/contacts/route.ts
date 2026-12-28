import { NextRequest } from "next/server";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ok } from "@/lib/http";

export async function GET(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (!q) return ok({ leads: [], clients: [] });

  const [leads, clients] = await Promise.all([
    db.lead.findMany({
      where: {
        OR: [
          { firstName: { contains: q } },
          { lastName: { contains: q } },
          { dni: { contains: q } },
          { phone: { contains: q } },
          { code: { contains: q } },
        ],
      },
      take: 8,
      orderBy: { createdAt: "desc" },
      select: { id: true, code: true, firstName: true, lastName: true, dni: true, phone: true, stage: true },
    }),
    db.client.findMany({
      where: {
        OR: [
          { firstName: { contains: q } },
          { lastName: { contains: q } },
          { dni: { contains: q } },
          { phone: { contains: q } },
          { code: { contains: q } },
        ],
      },
      take: 8,
      orderBy: { createdAt: "desc" },
      select: { id: true, code: true, firstName: true, lastName: true, dni: true, phone: true, status: true },
    }),
  ]);

  return ok({ leads, clients });
}
