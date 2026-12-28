import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "./constants";
import { can, type Permission } from "./permissions";

export const SESSION_COOKIE = "fintech_session";
const MAX_AGE = 60 * 60 * 12; // 12 h

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
};

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET debe tener al menos 32 caracteres");
  return new TextEncoder().encode(s);
}

export async function createSessionToken(user: SessionUser) {
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return {
      id: payload.id as string,
      name: payload.name as string,
      email: payload.email as string,
      role: payload.role as Role,
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(user: SessionUser) {
  const token = await createSessionToken(user);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

/** Para Server Components / páginas: redirige a /login si no hay sesión. */
export async function requireUser(roles?: Role[]): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect("/login");
  if (roles && !roles.includes(user.role) && user.role !== "admin") redirect("/app");
  return user;
}

/** Para Route Handlers: devuelve el usuario o una Response 401/403. */
export async function apiUser(roles?: Role[]): Promise<SessionUser | Response> {
  const user = await getSession();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  if (roles && !roles.includes(user.role) && user.role !== "admin") {
    return Response.json({ error: "Sin permisos" }, { status: 403 });
  }
  return user;
}

/** Para Server Components / páginas: exige un permiso específico. */
export async function requirePermission(permission: Permission): Promise<SessionUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) redirect("/app");
  return user;
}

/** Para Route Handlers: exige un permiso específico. */
export async function apiPermission(permission: Permission): Promise<SessionUser | Response> {
  const user = await getSession();
  if (!user) return Response.json({ error: "No autenticado" }, { status: 401 });
  if (!can(user.role, permission)) {
    return Response.json({ error: "Tu rol no tiene permisos para esta acción" }, { status: 403 });
  }
  return user;
}
