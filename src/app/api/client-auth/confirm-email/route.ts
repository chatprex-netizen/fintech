import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { setClientCookie } from "@/lib/client-auth";

export async function GET(req: NextRequest) {
  const token = (req.nextUrl.searchParams.get("token") || "").trim();
  if (!token || token.length < 16) {
    return fail("Token de confirmación inválido", 400);
  }

  const now = new Date();
  const [client, lead] = await Promise.all([
    db.client.findUnique({ where: { emailVerifyToken: token } }),
    db.lead.findUnique({ where: { emailVerifyToken: token } }),
  ]);

  if (!client && !lead) {
    return fail("El enlace de confirmación ya fue usado o no es válido.", 404);
  }

  const expiresAt = client?.emailVerifyExpiresAt ?? lead?.emailVerifyExpiresAt;
  if (expiresAt && expiresAt < now) {
    return fail("El enlace de confirmación ha expirado. Solicita uno nuevo desde el inicio de sesión.", 410);
  }

  if (client) {
    await db.client.update({
      where: { id: client.id },
      data: { emailVerifiedAt: now, emailVerifyToken: null, emailVerifyExpiresAt: null },
    });
  }
  if (lead) {
    await db.lead.update({
      where: { id: lead.id },
      data: { emailVerifiedAt: now, emailVerifyToken: null, emailVerifyExpiresAt: null },
    });
  }

  // También sincronizar si el mismo DNI existe en la otra tabla
  const dni = client?.dni ?? lead!.dni;
  const [linkedClient, linkedLead] = await Promise.all([
    client ?? db.client.findUnique({ where: { dni } }),
    lead ?? db.lead.findFirst({ where: { dni }, orderBy: { createdAt: "desc" } }),
  ]);

  if (linkedClient && !linkedClient.emailVerifiedAt) {
    await db.client.update({
      where: { id: linkedClient.id },
      data: { emailVerifiedAt: now, emailVerifyToken: null, emailVerifyExpiresAt: null },
    });
  }
  if (linkedLead && !linkedLead.emailVerifiedAt) {
    await db.lead.update({
      where: { id: linkedLead.id },
      data: { emailVerifiedAt: now, emailVerifyToken: null, emailVerifyExpiresAt: null },
    });
  }

  const name = linkedClient
    ? `${linkedClient.firstName} ${linkedClient.lastName}`
    : `${linkedLead!.firstName} ${linkedLead!.lastName}`;

  await setClientCookie({
    dni,
    clientId: linkedClient?.id ?? null,
    leadId: linkedLead?.id ?? null,
    name,
  });

  return ok({
    confirmed: true,
    name,
    email: linkedClient?.email ?? linkedLead?.email ?? null,
  });
}
