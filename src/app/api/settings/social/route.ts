import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { ok, parseBody } from "@/lib/http";
import { encryptSecret } from "@/lib/ai-crypto";
import { getSocialIntegrationsStatus, type SocialChannelKey } from "@/lib/social-config";

const bodySchema = z.object({
  settings: z.record(z.string(), z.union([z.string(), z.boolean()])).optional(),
  tokens: z.record(z.string(), z.string()).optional(),
  clearTokens: z.array(z.string()).optional(),
});

const ALLOWED_CHANNELS = new Set<SocialChannelKey>(["messenger", "instagram", "telegram", "tiktok"]);

export async function POST(req: Request) {
  const user = await apiUser(["admin"]);
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, bodySchema);
  if ("error" in parsed) return parsed.error;

  const { settings, tokens, clearTokens } = parsed.data;

  if (settings) {
    const entries = Object.entries(settings).filter(
      ([k]) => k.startsWith("social_") && !k.startsWith("social_key_"),
    );
    if (entries.length) {
      await db.$transaction(
        entries.map(([key, value]) =>
          db.setting.upsert({
            where: { key },
            create: { key, value: String(value) },
            update: { value: String(value) },
          }),
        ),
      );
    }
  }

  if (tokens) {
    for (const [channel, rawVal] of Object.entries(tokens)) {
      if (!ALLOWED_CHANNELS.has(channel as SocialChannelKey)) continue;
      const trimmed = rawVal.trim();
      if (!trimmed) continue;
      const encrypted = encryptSecret(trimmed);
      await db.setting.upsert({
        where: { key: `social_key_${channel}_token` },
        create: { key: `social_key_${channel}_token`, value: encrypted },
        update: { value: encrypted },
      });
    }
  }

  if (clearTokens?.length) {
    const valid = clearTokens.filter((c): c is SocialChannelKey =>
      ALLOWED_CHANNELS.has(c as SocialChannelKey),
    );
    if (valid.length) {
      await db.setting.deleteMany({
        where: { key: { in: valid.map((c) => `social_key_${c}_token`) } },
      });
    }
  }

  const socialStatus = await getSocialIntegrationsStatus();
  return ok({ socialStatus });
}
