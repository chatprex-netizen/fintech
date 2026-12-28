import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ok, parseBody } from "@/lib/http";
import { encryptSecret } from "@/lib/ai-crypto";
import { getSmtpStatus, testSmtpConnection } from "@/lib/mailer";

const bodySchema = z.object({
  host: z.string().trim().optional(),
  port: z.coerce.number().int().min(1).max(65535).optional(),
  secure: z.boolean().optional(),
  user: z.string().trim().optional(),
  pass: z.string().optional(),
  from: z.string().trim().optional(),
  clearPass: z.boolean().optional(),
  testEmail: z.string().trim().email("Correo de prueba inválido").optional(),
});

export async function POST(req: Request) {
  const user = await apiUser(["admin"]);
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, bodySchema);
  if ("error" in parsed) return parsed.error;

  const { host, port, secure, user: smtpUser, pass, from, clearPass, testEmail } = parsed.data;

  const updates: [string, string][] = [];
  if (host !== undefined) updates.push(["smtp_host", host]);
  if (port !== undefined) updates.push(["smtp_port", String(port)]);
  if (secure !== undefined) updates.push(["smtp_secure", String(secure)]);
  if (smtpUser !== undefined) updates.push(["smtp_user", smtpUser]);
  if (from !== undefined) updates.push(["smtp_from", from]);
  if (pass && pass.trim()) updates.push(["smtp_key_pass", encryptSecret(pass.trim())]);

  if (updates.length) {
    await db.$transaction(
      updates.map(([key, value]) =>
        db.setting.upsert({
          where: { key },
          create: { key, value },
          update: { value },
        }),
      ),
    );
  }

  if (clearPass) {
    await db.setting.deleteMany({ where: { key: "smtp_key_pass" } });
  }

  if (testEmail !== undefined) {
    const testResult = await testSmtpConnection(testEmail);
    const smtpStatus = await getSmtpStatus();
    return ok({ testResult, smtpStatus });
  }

  const smtpStatus = await getSmtpStatus();
  return ok({ smtpStatus });
}
