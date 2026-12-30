import { apiPermission, apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { getOrCreateConversation } from "@/lib/messaging";
import { getSettings } from "@/lib/records";
import { getWahaConfig, normalizeWahaPhone, wahaSendText, type WahaConfig } from "@/lib/waha";

function headers(cfg: WahaConfig, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...(cfg.apiKey ? { "X-Api-Key": cfg.apiKey } : {}),
    ...extra,
  };
}

function resolveWebhookUrl(req?: Request): string {
  const explicit = process.env.WAHA_WEBHOOK_URL?.trim();
  if (explicit) return explicit;
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
  if (appUrl) return `${appUrl}/api/waha/webhook`;
  if (req) {
    try {
      return `${new URL(req.url).origin}/api/waha/webhook`;
    } catch {
      // fallback
    }
  }
  return "http://host.docker.internal:3000/api/waha/webhook";
}

async function fetchSessionAndQr(cfg: WahaConfig, includeQr = true) {
  let status = "STOPPED";
  let me: { id?: string; pushName?: string } | null = null;
  let qrDataUrl: string | null = null;
  let configuredWebhooks: string[] = [];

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
      config?: { webhooks?: { url?: string }[] };
    };
    status = String(data.status || "STOPPED").toUpperCase();
    me = data.me ?? null;
    if (me?.id) {
      const connectedPhone = normalizeWahaPhone(me.id);
      if (connectedPhone.length >= 9) {
        await db.setting
          .upsert({
            where: { key: "waha_connected_phone" },
            update: { value: connectedPhone },
            create: { key: "waha_connected_phone", value: connectedPhone },
          })
          .catch(() => null);
      }
    }
    configuredWebhooks = (data.config?.webhooks ?? [])
      .map((w) => w.url || "")
      .filter(Boolean);
  }

  if (includeQr && (status === "SCAN_QR_CODE" || status === "STARTING")) {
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

  return { status, me, qrDataUrl, configuredWebhooks, session: cfg.session, url: cfg.url };
}

export async function GET(req: Request) {
  const user = await apiPermission("inbox:use");
  if (user instanceof Response) return user;

  const [cfg, settings] = await Promise.all([getWahaConfig(), getSettings()]);
  const expectedWebhookUrl = resolveWebhookUrl(req);
  const lastWebhookAt = settings.waha_last_webhook_at || null;
  const lastWebhookEvent = settings.waha_last_webhook_event || null;

  if (!cfg.enabled) {
    return ok({
      enabled: false,
      status: "DISABLED",
      me: null,
      qrDataUrl: null,
      configuredWebhooks: [],
      expectedWebhookUrl,
      lastWebhookAt,
      lastWebhookEvent,
      session: cfg.session,
      url: cfg.url,
    });
  }

  const canSeeQr = user.role === "admin" || user.role === "supervisor";
  try {
    const info = await fetchSessionAndQr(cfg, canSeeQr);
    return ok({
      enabled: true,
      expectedWebhookUrl,
      lastWebhookAt,
      lastWebhookEvent,
      ...info,
    });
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
  const webhookUrl = resolveWebhookUrl(req);

  try {
    if (action === "test") {
      const target = (body.phone || cfg.adminNotifyPhone || "").trim();
      if (!target) {
        return fail("Configura primero el número de 'WhatsApp del equipo' y guarda cambios.", 400);
      }
      const testText = "✅ *Fintech*: Conexión WAHA verificada correctamente. Ya puedes enviar y recibir mensajes.";
      const res = await wahaSendText(target, testText, { isInternalAdmin: true });
      if (!res.ok) return fail(res.error || "No se pudo enviar el mensaje de prueba", 400);

      // Registrar también en Conversaciones para que aparezca de inmediato en el inbox
      const normPhone = normalizeWahaPhone(target);
      if (normPhone) {
        const conv = await getOrCreateConversation(normPhone, { channel: "whatsapp" });
        await db.message.create({
          data: {
            conversationId: conv.id,
            direction: "out",
            type: "text",
            body: testText,
            status: "enviado",
            waMessageId: res.id,
            userId: user.id,
          },
        });
        await db.conversation.update({
          where: { id: conv.id },
          data: { lastMessageAt: new Date(), lastPreview: testText.slice(0, 120) },
        });
      }

      return ok({ ok: true, id: res.id, sentTo: target });
    }

    if (action === "configure_webhook") {
      const webhookConfig = {
        webhooks: [
          {
            url: webhookUrl,
            events: ["message", "message.any", "message.ack", "session.status"],
          },
        ],
      };

      const putRes = await fetch(`${cfg.url}/api/sessions/${encodeURIComponent(cfg.session)}`, {
        method: "PUT",
        headers: headers(cfg, { "Content-Type": "application/json" }),
        body: JSON.stringify({ config: webhookConfig }),
        signal: AbortSignal.timeout(10000),
      });

      // Reiniciar sesión suavemente si WAHA soporta restart para aplicar webhook en caliente
      await fetch(`${cfg.url}/api/sessions/${encodeURIComponent(cfg.session)}/restart`, {
        method: "POST",
        headers: headers(cfg, { "Content-Type": "application/json" }),
        signal: AbortSignal.timeout(12000),
      }).catch(() => null);

      await new Promise((r) => setTimeout(r, 1200));
      const info = await fetchSessionAndQr(cfg);
      return ok({
        enabled: true,
        webhookApplied: putRes.ok,
        expectedWebhookUrl: webhookUrl,
        ...info,
      });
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
        configuredWebhooks: [],
        session: cfg.session,
        url: cfg.url,
      }));
      return ok({ enabled: true, expectedWebhookUrl: webhookUrl, ...info });
    }

    // action === "start" — registra automáticamente el webhook de entrada y ACKs en WAHA
    const sessionPayload = {
      name: cfg.session,
      config: {
        webhooks: [
          {
            url: webhookUrl,
            events: ["message", "message.any", "message.ack", "session.status"],
          },
        ],
      },
    };

    const startRes = await fetch(`${cfg.url}/api/sessions/start`, {
      method: "POST",
      headers: headers(cfg, { "Content-Type": "application/json" }),
      body: JSON.stringify(sessionPayload),
      signal: AbortSignal.timeout(12000),
    });

    if (!startRes.ok && startRes.status !== 409 && startRes.status !== 422) {
      await fetch(`${cfg.url}/api/sessions/${encodeURIComponent(cfg.session)}/start`, {
        method: "POST",
        headers: headers(cfg, { "Content-Type": "application/json" }),
        signal: AbortSignal.timeout(12000),
      }).catch(() => null);
    }

    await fetch(`${cfg.url}/api/sessions/${encodeURIComponent(cfg.session)}`, {
      method: "PUT",
      headers: headers(cfg, { "Content-Type": "application/json" }),
      body: JSON.stringify({ config: sessionPayload.config }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);

    await new Promise((r) => setTimeout(r, 1500));
    const info = await fetchSessionAndQr(cfg);
    return ok({ enabled: true, expectedWebhookUrl: webhookUrl, ...info });
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Error comunicándose con WAHA", 502);
  }
}
