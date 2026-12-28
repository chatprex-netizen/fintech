"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { cn } from "@/lib/cn";

type ChatMsg = {
  id: string;
  direction: string;
  body: string;
  senderName: string;
  createdAt: string;
};

const STORAGE_KEY = "fintech_chatweb_session_v1";

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "";
  let id = localStorage.getItem(STORAGE_KEY) || "";
  if (!id || id.length < 6) {
    id = `web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(STORAGE_KEY, id);
  }
  return id;
}

export function ChatWebWidget() {
  const [open, setOpen] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [name, setName] = useState("");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [assigneeName, setAssigneeName] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSessionId(getOrCreateSessionId());
  }, []);

  const fetchMessages = useCallback(async (sid: string) => {
    if (!sid) return;
    try {
      const res = await fetch(`/api/public/chatweb?sessionId=${encodeURIComponent(sid)}`);
      if (!res.ok) return;
      const data = (await res.json()) as { assigneeName?: string | null; messages?: ChatMsg[] };
      if (data.messages) setMessages(data.messages);
      if (data.assigneeName !== undefined) setAssigneeName(data.assigneeName ?? null);
    } catch {
      // silencioso
    }
  }, []);

  useEffect(() => {
    if (!open || !sessionId) return;
    fetchMessages(sessionId);
    const id = setInterval(() => fetchMessages(sessionId), 5000);
    return () => clearInterval(id);
  }, [open, sessionId, fetchMessages]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, open]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || sending || !sessionId) return;
    setSending(true);
    setText("");
    try {
      const res = await fetch("/api/public/chatweb", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          name: name.trim() || undefined,
          text: clean,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { messages?: ChatMsg[] };
        if (data.messages) setMessages(data.messages);
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed bottom-20 right-4 z-50 md:bottom-5 md:right-5">
      {open ? (
        <div className="flex h-[430px] w-[330px] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl sm:w-[355px]">
          <div className="bg-brand-gradient flex items-center justify-between px-4 py-3 text-white">
            <div>
              <div className="text-[14px] font-semibold">Chat Fintech en línea</div>
              <div className="text-[11.5px] text-white/85">
                {assigneeName ? `Atendido por ${assigneeName}` : "¡Hola! ¿Qué imprevisto resolvemos hoy?"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-white/80 hover:bg-white/15 hover:text-white"
              aria-label="Cerrar chat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {messages.length === 0 && (
            <div className="border-b border-zinc-100 bg-zinc-50 px-3.5 py-2.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tu nombre (opcional)"
                className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-[12.5px] text-zinc-900 outline-none focus:border-accent-500"
              />
            </div>
          )}

          <div className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto bg-zinc-50/70 p-3.5">
            {messages.length === 0 ? (
              <div className="rounded-xl bg-white p-3 text-[12.5px] leading-relaxed text-zinc-600 shadow-sm">
                ¡Hola! Soy <strong>Fintech</strong>. Escríbenos sobre requisitos, montos (S/ 100 a S/ 1,000), pagos o tu solicitud. Un asesor o nuestro asistente te responderá al instante.
              </div>
            ) : (
              messages.map((m) => {
                const isClient = m.direction === "in";
                return (
                  <div key={m.id} className={cn("flex", isClient ? "justify-end" : "justify-start")}>
                    <div
                      className={cn(
                        "max-w-[82%] rounded-2xl px-3 py-2 text-[12.5px] leading-relaxed shadow-xs",
                        isClient ? "bg-accent-600 text-white" : "bg-white text-zinc-800",
                      )}
                    >
                      {!isClient && (
                        <div className="mb-0.5 text-[10.5px] font-semibold text-accent-700">{m.senderName}</div>
                      )}
                      <div className="whitespace-pre-wrap">{m.body}</div>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-zinc-100 bg-white p-2.5">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Escribe tu consulta..."
              className="flex-1 rounded-xl bg-zinc-100 px-3 py-2 text-[13px] text-zinc-900 outline-none focus:bg-white focus:ring-2 focus:ring-accent-500/25"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className="bg-brand-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white disabled:opacity-50"
              aria-label="Enviar mensaje"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="bg-brand-gradient flex items-center gap-2 rounded-full px-4 py-3 text-[13.5px] font-semibold text-white shadow-lg transition-transform hover:scale-105"
        >
          <MessageCircle className="h-4 w-4" />
          <span>Chat Fintech</span>
        </button>
      )}
    </div>
  );
}
