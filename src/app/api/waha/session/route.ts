import { apiUser } from "@/lib/auth";
import { fail, ok } from "@/lib/http";
import { getWahaConfig, wahaSendText, type WahaConfig } from "@/lib/waha";

function headers(cfg: WahaConfig, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...(cfg.apiKey ? { "X-Api-Key": cfg.apiKey } : {}),
    ...extra,
  };
}

async function fetchSessionAndQr(cfg: WahaConfig) {
  let status = "STOPPED";
  let me: { id?: string; pushName?: string } | null = null;
  let qrDataUrl: string | null = null;

  const sessionRes = await fetch(
    `${cfg.url}/api/sessions/${encodeURIComponent(cfg.session)}`,
    { headers: headers(cfg), signal: AbortSignal.timeout(10000) },
  );

  if (sessionRes.status === 404) {
    status = "STOPPED";
  } else if (!sessionRes.ok) {
    const errText = await sessionRes.text().catch(() => "");
    throw new Error(`WAHA respondió HTTP ${sessionRes.status}${errText ? `: ${errText.slice(0, 140)}` : ""}`);
  } else {
    const data = (await sessionRes.json().catch(() => ({}))) as {
      status?: string;
      me?: { id?: string; pushName?: string } | null;
    };
    status = String(data.status || "STOPPED").toUpperCase();
    me = data.me ?? null;
  }

  if (status === "SCAN_QR_CODE" || status === "STARTING") {
    const qrRes = await fetch(
      `${cfg.url}/api/${encodeURIComponent(cfg.session)}/auth/qr?format=image`,
      {
        headers: headers(cfg, { Accept: "image/png" }),
        signal: AbortSignal.timeout(10000),
      },
    ).catch(() => null);

    if (qrRes && qrRes.ok) {
      const contentType = qrRes.headers.get("content-type") || "image/png";
      if (contentType.includes("image/")) {
        const buf = Buffer.from(await qrRes.arrayBuffer());
        qrDataUrl = `data:${contentType.split(";")[0]};base64,${buf.toString("base64")}`;
      } else {
        const json = (await qrRes.json().catch(() => null)) as { data?: string; mimetype?: string } | null;
        if (json?.data) {
          qrDataUrl = `data:${json.mimetype || "image/png"};base64,${json.data}`;
        }
      }
    }
  }

  return { status, me, qrDataUrl, session: cfg.session, url: cfg.url };
}

export async function GET() {
  const user = await apiUser(["admin", "supervisor"]);
  if (user instanceof Response) return user;

  const cfg = await getWahaConfig();
  if (!cfg.enabled) {
    return fail("Activa WAHA y guarda los cambios antes de consultar el estado.", 400);
  }

  try {
    const info = await fetchSessionAndQr(cfg);
    return ok(info);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "No se pudo conectar con el servidor WAHA", 502);
  }
}

export async function POST(req: Request) {
  const user = await apiUser(["admin", "supervisor"]);
  if (user instanceof Response) return user;

  const cfg = await getWahaConfig();
  if (!cfg.enabled) {
    return fail("Activa WAHA y guarda los cambios primero.", 400);
  }

  const body = (await req.json().catch(() => ({}))) as { action?: string; phone?: string };
  const action = String(body.action || "start");

  try {
    if (action === "test") {
      const target = (body.phone || cfg.adminNotifyPhone || "").trim();
      if (!target) {
        return fail("Configura primero el número de 'WhatsApp del equipo' y guarda cambios.", 400);
      }
      const res = await wahaSendText(
        target,
        "✅ *Fintech*: Conexión WAHA verificada correctamente. Ya puedes enviar y recibir mensajes.",
        { isInternalAdmin: true },
      );
      if (!res.ok) return fail(res.error || "No se pudo enviar el mensaje de prueba", 400);
      return ok({ ok: true, id: res.id, sentTo: target });
    }

    if (action === "logout") {
      await fetch(`${cfg.url}/api/sessions/logout`, {
        method: "POST",
        headers: headers(cfg, { "Content-Type": "application/json" }),
        body: JSON.stringify({ name: cfg.session }),
        signal: AbortSignal.timeout(10000),
      }).catch(() => null);
      const info = await fetchSessionAndQr(cfg).catch(() => ({
        status: "STOPPED",
        me: null,
        qrDataUrl: null,
        session: cfg.session,
        url: cfg.url,
      }));
      return ok(info);
    }

    // action === "start"
    const startRes = await fetch(`${cfg.url}/api/sessions/start`, {
      method: "POST",
      headers: headers(cfg, { "Content-Type": "application/json" }),
      body: JSON.stringify({ name: cfg.session }),
      signal: AbortSignal.timeout(12000),
    });

    if (!startRes.ok && startRes.status !== 409 && startRes.status !== 422) {
      await fetch(`${cfg.url}/api/sessions/${encodeURIComponent(cfg.session)}/start`, {
        method: "POST",
        headers: headers(cfg, { "Content-Type": "application/json" }),
        signal: AbortSignal.timeout(12000),
      }).catch(() => null);
    }

    // Dar un breve momento a WAHA para generar el QR
    await new Promise((r) => setTimeout(r, 1500));
    const info = await fetchSessionAndQr(cfg);
    return ok(info);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Error comunicándose con WAHA", 502);
  }
}
