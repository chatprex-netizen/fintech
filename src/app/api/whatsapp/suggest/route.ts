import { z } from "zod";
import { apiUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { buildConversationSuggestion } from "@/lib/whatsapp-ai";

const schema = z.object({
  conversationId: z.string().min(1),
});

export async function POST(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  try {
    const suggestion = await buildConversationSuggestion(parsed.data.conversationId);
    return ok(suggestion);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo generar la sugerencia", 400);
  }
}
