import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export const CLIENT_COOKIE = "fintech_client_session";
const MAX_AGE = 60 * 60 * 24 * 365; // 1 año (sesión persistente hasta que el cliente cierre sesión)

export type ClientSession = {
  dni: string;
  leadId: string | null;
  clientId: string | null;
  name: string;
};

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET debe tener al menos 32 caracteres");
  return new TextEncoder().encode(s);
}

export async function createClientToken(session: ClientSession) {
  return new SignJWT({ ...session })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
}

export async function verifyClientToken(token: string): Promise<ClientSession | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return {
      dni: payload.dni as string,
      leadId: (payload.leadId as string | null) ?? null,
      clientId: (payload.clientId as string | null) ?? null,
      name: payload.name as string,
    };
  } catch {
    return null;
  }
}

export async function setClientCookie(session: ClientSession) {
  const token = await createClientToken(session);
  const jar = await cookies();
  jar.set(CLIENT_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearClientCookie() {
  const jar = await cookies();
  jar.delete(CLIENT_COOKIE);
}

export async function getClientSession(): Promise<ClientSession | null> {
  const jar = await cookies();
  const token = jar.get(CLIENT_COOKIE)?.value;
  if (!token) return null;
  return verifyClientToken(token);
}

export async function requireClientSession(): Promise<ClientSession> {
  const s = await getClientSession();
  if (!s) redirect("/cuenta/login");
  return s;
}

export async function apiClientSession(): Promise<ClientSession | Response> {
  const s = await getClientSession();
  if (!s) return Response.json({ error: "Inicia sesión para continuar" }, { status: 401 });
  return s;
}
