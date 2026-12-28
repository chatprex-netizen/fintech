import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fail, ok, parseBody } from "@/lib/http";
import { encryptSecret } from "@/lib/ai-crypto";
import { getAiProvidersStatus, testAiProviderConnection } from "@/lib/ai";
import { AI_PROVIDERS, isAiProviderId, type AiProviderId } from "@/lib/ai-providers";

const bodySchema = z.object({
  keys: z.record(z.string(), z.string()).optional(),
  clearKeys: z.array(z.string()).optional(),
  customBaseUrl: z.string().optional(),
  testProvider: z.string().optional(),
  testModel: z.string().optional(),
});

export async function POST(req: Request) {
  const user = await apiUser(["admin"]);
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, bodySchema);
  if ("error" in parsed) return parsed.error;

  const { keys, clearKeys, customBaseUrl, testProvider, testModel } = parsed.data;

  if (customBaseUrl !== undefined) {
    await db.setting.upsert({
      where: { key: "ai_custom_base_url" },
      create: { key: "ai_custom_base_url", value: customBaseUrl.trim() },
      update: { value: customBaseUrl.trim() },
    });
  }

  if (keys) {
    for (const [provider, rawVal] of Object.entries(keys)) {
      if (!isAiProviderId(provider)) continue;
      const trimmed = rawVal.trim();
      if (!trimmed) continue;
      const encrypted = encryptSecret(trimmed);
      await db.setting.upsert({
        where: { key: `ai_key_${provider}` },
        create: { key: `ai_key_${provider}`, value: encrypted },
        update: { value: encrypted },
      });
    }
  }

  if (clearKeys?.length) {
    const validClear = clearKeys.filter((p): p is AiProviderId => p in AI_PROVIDERS);
    if (validClear.length) {
      await db.setting.deleteMany({
        where: { key: { in: validClear.map((p) => `ai_key_${p}`) } },
      });
    }
  }

  if (testProvider) {
    if (!isAiProviderId(testProvider)) return fail("Proveedor de IA inválido", 400);
    const result = await testAiProviderConnection(testProvider, testModel);
    const status = await getAiProvidersStatus();
    return ok({ testResult: result, aiStatus: status });
  }

  const status = await getAiProvidersStatus();
  return ok({ aiStatus: status });
}
