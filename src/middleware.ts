import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

const SESSION_COOKIE = "fintech_session";
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const CSRF_EXEMPT_PREFIXES = [
  "/api/whatsapp/webhook",
  "/api/waha/webhook",
  "/api/webhooks/culqi",
  "/api/social/telegram/webhook",
  "/api/automations/run",
];

function isAllowedOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // Peticiones server-to-server o del mismo navegador sin Origin
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    if (originHost === host) return true;
    const appUrl = process.env.APP_URL;
    if (appUrl && new URL(appUrl).host === originHost) return true;
    return false;
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Protección CSRF básica por Origin en endpoints API mutantes
  if (pathname.startsWith("/api/") && MUTATING_METHODS.has(req.method)) {
    const exempt = CSRF_EXEMPT_PREFIXES.some((p) => pathname.startsWith(p));
    if (!exempt && !isAllowedOrigin(req)) {
      return NextResponse.json({ error: "Origen no permitido" }, { status: 403 });
    }
    return NextResponse.next();
  }

  // Protección de rutas privadas del backoffice (/app/*)
  if (pathname.startsWith("/app")) {
    const token = req.cookies.get(SESSION_COOKIE)?.value;
    let ok = false;
    if (token) {
      try {
        await jwtVerify(token, new TextEncoder().encode(process.env.AUTH_SECRET));
        ok = true;
      } catch {
        ok = false;
      }
    }
    if (!ok) {
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", req.nextUrl.pathname);
      return NextResponse.redirect(url);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/api/:path*"],
};
