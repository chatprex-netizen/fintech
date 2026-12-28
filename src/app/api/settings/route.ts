import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { getSettings } from "@/lib/records";

const updateSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]));

export async function GET() {
  const user = await apiUser();
  if (user instanceof Response) return user;
  const settings = await getSettings();
  return ok(settings);
}

export async function PATCH(req: Request) {
  const user = await apiUser(["admin"]);
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, updateSchema);
  if ("error" in parsed) return parsed.error;

  const entries = Object.entries(parsed.data).filter(
    ([k]) =>
      !k.startsWith("seq_") &&
      !k.startsWith("ai_key_") &&
      !k.startsWith("social_key_") &&
      !k.startsWith("smtp_key_"),
  );
  if (!entries.length) return fail("No se enviaron parámetros válidos", 400);

  await db.$transaction(
    entries.map(([key, value]) =>
      db.setting.upsert({
        where: { key },
        create: { key, value: String(value) },
        update: { value: String(value) },
      }),
    ),
  );

  const updated = await getSettings();
  return ok(updated);
}
