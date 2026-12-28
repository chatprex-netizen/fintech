import { NextRequest } from "next/server";
import { ok } from "@/lib/http";
import { recordInbound } from "@/lib/messaging";
import { fireAutomation } from "@/lib/automations";
import { runAiAutoReply } from "@/lib/whatsapp-ai";

export const dynamic = "force-dynamic";

type TelegramUpdate = {
  message?: {
    message_id?: number;
    text?: string;
    caption?: string;
    chat?: { id?: number | string };
    from?: {
      id?: number | string;
      first_name?: string;
      last_name?: string;
      username?: string;
    };
  };
};

export async function POST(req: NextRequest) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (expectedSecret) {
    const provided = req.headers.get("x-telegram-bot-api-secret-token");
    if (provided !== expectedSecret) {
      return new Response("Forbidden", { status: 403 });
    }
  }

  let update: TelegramUpdate;
  try {
    update = (await req.json()) as TelegramUpdate;
  } catch {
    return ok({ received: true });
  }

  const msg = update.message;
  const chatId = msg?.chat?.id ?? msg?.from?.id;
  if (!msg || !chatId) return ok({ received: true });

  const body = msg.text?.trim() || msg.caption?.trim() || "[Archivo]";
  const fullName = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ").trim();
  const externalId = msg.from?.username ? `@${msg.from.username}` : String(chatId);

  const res = await recordInbound({
    phone: `telegram:${chatId}`,
    channel: "telegram",
    externalId,
    name: fullName || externalId,
    body,
    type: msg.text ? "text" : "document",
    waMessageId: msg.message_id ? `tg.${chatId}.${msg.message_id}` : undefined,
  });

  if (!res.duplicate) {
    await fireAutomation("mensaje_entrante", {
      conversationId: res.conversation.id,
      text: body,
    });
    await runAiAutoReply(res.conversation.id);
  }

  return ok({ received: true });
}
