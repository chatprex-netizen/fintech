import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok } from "@/lib/http";
import { META_STATUS_MAP, metaConfig, verifyMetaSignature } from "@/lib/meta";
import { recordInbound } from "@/lib/messaging";
import { fireAutomation } from "@/lib/automations";
import { runAiAutoReply } from "@/lib/whatsapp-ai";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mode = sp.get("hub.mode");
  const token = sp.get("hub.verify_token");
  const challenge = sp.get("hub.challenge") ?? "";
  const cfg = metaConfig();

  if (mode === "subscribe" && cfg.verifyToken && token === cfg.verifyToken) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

type WebhookMessage = {
  id?: string;
  from?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: {
    button_reply?: { title?: string };
    list_reply?: { title?: string };
  };
  image?: { caption?: string };
  document?: { caption?: string; filename?: string };
  audio?: Record<string, unknown>;
  video?: { caption?: string };
};

type WebhookStatus = {
  id?: string;
  status?: string;
  errors?: { title?: string; message?: string }[];
};

type SocialMessagingEvent = {
  sender?: { id?: string };
  recipient?: { id?: string };
  message?: {
    mid?: string;
    text?: string;
    is_echo?: boolean;
    attachments?: { type?: string }[];
  };
};

type WebhookPayload = {
  object?: string;
  entry?: {
    messaging?: SocialMessagingEvent[];
    changes?: {
      value?: {
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: WebhookMessage[];
        statuses?: WebhookStatus[];
      };
    }[];
  }[];
};

function extractBody(m: WebhookMessage): string {
  switch (m.type) {
    case "text":
      return m.text?.body ?? "";
    case "button":
      return m.button?.text || m.button?.payload || "[Botón]";
    case "interactive":
      return m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || "[Interactivo]";
    case "image":
      return m.image?.caption ? `[Imagen] ${m.image.caption}` : "[Imagen]";
    case "document":
      if (m.document?.caption) return `[Documento] ${m.document.caption}`;
      if (m.document?.filename) return `[Documento] ${m.document.filename}`;
      return "[Documento]";
    case "audio":
      return "[Audio]";
    case "video":
      return m.video?.caption ? `[Video] ${m.video.caption}` : "[Video]";
    default:
      return "[Mensaje]";
  }
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature)) {
    return new Response("Firma inválida", { status: 403 });
  }

  let payload: WebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return ok({ received: true });
  }

  try {
    const socialChannel =
      payload.object === "instagram" ? "instagram" : payload.object === "page" ? "messenger" : null;

    for (const entry of payload.entry ?? []) {
      // Messenger / Instagram DM events
      if (socialChannel && entry.messaging?.length) {
        for (const ev of entry.messaging) {
          if (ev.message?.is_echo || !ev.sender?.id || !ev.message) continue;
          const senderId = ev.sender.id;
          const body =
            ev.message.text?.trim() ||
            (ev.message.attachments?.[0]?.type ? `[${ev.message.attachments[0].type}]` : "[Mensaje]");
          const res = await recordInbound({
            phone: `${socialChannel}:${senderId}`,
            channel: socialChannel,
            externalId: senderId,
            name: `${socialChannel === "instagram" ? "Instagram" : "Messenger"} · ${senderId.slice(-6)}`,
            body,
            type: ev.message.attachments?.length ? "image" : "text",
            waMessageId: ev.message.mid,
          });
          if (!res.duplicate) {
            void (async () => {
              await fireAutomation("mensaje_entrante", {
                conversationId: res.conversation.id,
                text: body,
              });
              await runAiAutoReply(res.conversation.id);
            })();
          }
        }
      }

      for (const change of entry.changes ?? []) {
        const val = change.value;
        if (!val) continue;

        const contacts = new Map<string, string>();
        for (const c of val.contacts ?? []) {
          if (c.wa_id && c.profile?.name) contacts.set(c.wa_id, c.profile.name);
        }

        for (const m of val.messages ?? []) {
          if (!m.from) continue;
          const body = extractBody(m);
          const res = await recordInbound({
            phone: m.from,
            name: contacts.get(m.from),
            body,
            type: m.type ?? "text",
            waMessageId: m.id,
          });
          if (!res.duplicate) {
            void (async () => {
              await fireAutomation("mensaje_entrante", {
                conversationId: res.conversation.id,
                text: body,
              });
              await runAiAutoReply(res.conversation.id);
            })();
          }
        }

        for (const s of val.statuses ?? []) {
          if (!s.id || !s.status) continue;
          const mapped = META_STATUS_MAP[s.status];
          if (!mapped) continue;
          const errorMsg = mapped === "fallido" ? s.errors?.[0]?.title || s.errors?.[0]?.message || "Error al enviar" : undefined;
          await db.message.updateMany({
            where: { waMessageId: s.id },
            data: {
              status: mapped,
              ...(errorMsg !== undefined ? { error: errorMsg } : {}),
            },
          });
        }
      }
    }
  } catch (e) {
    console.error("[whatsapp/webhook] error", e);
  }

  return ok({ received: true });
}
