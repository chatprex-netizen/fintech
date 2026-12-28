import { clearClientCookie } from "@/lib/client-auth";

export async function POST() {
  await clearClientCookie();
  return Response.json({ ok: true });
}
