import nodemailer from "nodemailer";
import { db } from "./db";
import { decryptSecret, maskApiKey } from "./ai-crypto";

export type SmtpConfig = {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  source: "env" | "db" | "none";
};

export type SmtpStatus = {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  from: string;
  passMasked: string;
  source: "env" | "db" | "none";
};

async function loadSmtpSettings(): Promise<Record<string, string>> {
  try {
    const rows = await db.setting.findMany({
      where: { key: { startsWith: "smtp_" } },
    });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  } catch {
    return {};
  }
}

export async function resolveSmtpConfig(): Promise<SmtpConfig> {
  const s = await loadSmtpSettings();
  const envHost = process.env.SMTP_HOST?.trim() || "";
  const envUser = process.env.SMTP_USER?.trim() || "";
  const envPass = process.env.SMTP_PASS?.trim() || "";

  const host = s.smtp_host?.trim() || envHost;
  const port = Number(s.smtp_port || process.env.SMTP_PORT || 587) || 587;
  const secure =
    s.smtp_secure !== undefined
      ? s.smtp_secure === "true"
      : process.env.SMTP_SECURE === "true" || port === 465;
  const user = s.smtp_user?.trim() || envUser;
  const dbPass = decryptSecret(s.smtp_key_pass);
  const pass = dbPass || envPass;
  const from =
    s.smtp_from?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    (user ? `Fintech <${user}>` : "Fintech <no-reply@fintech.pe>");

  const source: SmtpConfig["source"] =
    dbPass ? "db" : envPass && envHost ? "env" : host && user && pass ? "db" : "none";
  const configured = Boolean(host && user && pass);

  return { configured, host, port, secure, user, pass, from, source };
}

export async function getSmtpStatus(): Promise<SmtpStatus> {
  const cfg = await resolveSmtpConfig();
  return {
    configured: cfg.configured,
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    user: cfg.user,
    from: cfg.from,
    passMasked: maskApiKey(cfg.pass),
    source: cfg.source,
  };
}

export type SendMailResult =
  | { ok: true; mock: boolean; messageId?: string }
  | { ok: false; error: string };

export async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<SendMailResult> {
  const to = params.to.trim();
  if (!to) return { ok: false, error: "Sin correo de destino" };

  const cfg = await resolveSmtpConfig();
  if (!cfg.configured) {
    console.info(`[Fintech Mail Mock] Para: ${to} | Asunto: ${params.subject}`);
    return { ok: true, mock: true };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: { user: cfg.user, pass: cfg.pass },
      connectionTimeout: 12000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
    const info = await transporter.sendMail({
      from: cfg.from,
      to,
      subject: params.subject,
      text: params.text,
      html: params.html,
    });
    return { ok: true, mock: false, messageId: info.messageId };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Error al enviar correo" };
  }
}

export async function testSmtpConnection(toEmail?: string): Promise<{ ok: boolean; message: string }> {
  const cfg = await resolveSmtpConfig();
  if (!cfg.configured) {
    return { ok: false, message: "Falta configurar Host, Usuario y Contraseña SMTP." };
  }
  try {
    const transporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      auth: { user: cfg.user, pass: cfg.pass },
      connectionTimeout: 10000,
    });
    await transporter.verify();
    if (toEmail) {
      await transporter.sendMail({
        from: cfg.from,
        to: toEmail,
        subject: "Prueba de correo Fintech",
        text: "Tu servidor SMTP en Fintech está configurado correctamente.",
        html: renderFintechEmailHtml({
          title: "Conexión SMTP exitosa",
          greeting: "Hola,",
          bodyLines: ["Tu servidor de correo SMTP en Fintech está funcionando correctamente."],
        }),
      });
    }
    return { ok: true, message: `Conexión SMTP verificada con ${cfg.host}:${cfg.port}.` };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "No se pudo conectar al servidor SMTP" };
  }
}

export function renderFintechEmailHtml(opts: {
  title: string;
  greeting: string;
  bodyLines: string[];
  ctaLabel?: string;
  ctaUrl?: string;
  highlightBox?: { label: string; value: string }[];
  footerNote?: string;
}): string {
  const rows = opts.bodyLines
    .map((line) => `<p style="margin:0 0 12px 0;color:#3f3f46;font-size:14px;line-height:1.6;">${line}</p>`)
    .join("");

  const highlights =
    opts.highlightBox && opts.highlightBox.length > 0
      ? `<div style="margin:16px 0;padding:14px 16px;background:#faf5ff;border:1px solid #e9d5ff;border-radius:12px;">
          ${opts.highlightBox
            .map(
              (h) =>
                `<div style="display:flex;justify-content:space-between;padding:4px 0;font-size:13px;"><span style="color:#71717a;">${h.label}:</span> <strong style="color:#18181b;">${h.value}</strong></div>`,
            )
            .join("")}
        </div>`
      : "";

  const cta =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:22px 0 8px 0;">
          <a href="${opts.ctaUrl}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:linear-gradient(90deg,#833AB4 0%,#FD1D1D 50%,#FCB045 100%);color:#ffffff;font-weight:600;font-size:14px;text-decoration:none;">
            ${opts.ctaLabel}
          </a>
        </div>`
      : "";

  return `<!DOCTYPE html>
<html lang="es">
<body style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:540px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e4e4e7;">
    <div style="padding:20px 24px;background:linear-gradient(135deg,#833AB4 0%,#FD1D1D 52%,#FCB045 100%);color:#ffffff;">
      <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;">Fintech</div>
      <div style="font-size:12px;opacity:0.9;">Tu amigo de confianza · #Fintech</div>
    </div>
    <div style="padding:24px;">
      <h1 style="margin:0 0 12px 0;font-size:19px;font-weight:700;color:#18181b;">${opts.title}</h1>
      <p style="margin:0 0 12px 0;color:#27272a;font-size:14px;font-weight:600;">${opts.greeting}</p>
      ${rows}
      ${highlights}
      ${cta}
      <p style="margin:20px 0 0 0;color:#71717a;font-size:12px;line-height:1.5;">
        ${opts.footerNote ?? "Fintech nunca te pedirá adelantos, comisiones previas ni depósitos de verificación."}
      </p>
    </div>
  </div>
</body>
</html>`;
}
