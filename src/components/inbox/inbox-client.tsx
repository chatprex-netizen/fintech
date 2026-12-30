"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  FileText,
  Info,
  Loader2,
  MessageCircle,
  PanelRight,
  Paperclip,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  Slash,
  Sparkles,
  Trash2,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Avatar, Badge, EmptyState } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer, Modal } from "@/components/ui/overlay";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { formatContactIdentifier, getChannelMeta, OMNI_CHANNEL_LIST, type OmniChannel } from "@/lib/channels";
import { date, relative, time } from "@/lib/format";
import { Select } from "@/components/ui/input";
import { ContextPanel } from "./context-panel";
import { TemplateModal } from "./template-modal";
import type {
  ConversationDetail,
  ConversationListItem,
  InboxTab,
  MessageItem,
  TemplateItem,
  UserOption,
} from "./types";

const WINDOW_MS = 24 * 60 * 60 * 1000;

function checkWindowOpen(lastInboundAt: string | null | undefined) {
  if (!lastInboundAt) return false;
  return Date.now() - new Date(lastInboundAt).getTime() < WINDOW_MS;
}

function dayLabel(iso: string) {
  const d = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startMsg = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startToday - startMsg) / 86400000);
  if (diffDays === 0) return "Hoy";
  if (diffDays === 1) return "Ayer";
  return date(d);
}

const QUICK_REPLIES = [
  {
    cmd: "/saludo",
    label: "Saludo inicial",
    text: "Hola, te saluda el equipo de Fintech. ¿En qué podemos ayudarte hoy?",
  },
  {
    cmd: "/requisitos",
    label: "Requisitos del préstamo",
    text: "Para evaluar tu préstamo solo necesitas tu DNI vigente, celular activo y sustento de ingresos.",
  },
  {
    cmd: "/pago",
    label: "Medios de pago",
    text: "Puedes pagar tu cuota por Yape/Plin al 987 654 321 o transferencia BCP. Envíanos tu comprobante por aquí.",
  },
  {
    cmd: "/recordatorio",
    label: "Recordatorio de cuota",
    text: "Te recordamos que tienes una cuota próxima a vencer. Evita moras pagando a tiempo.",
  },
  {
    cmd: "/estado",
    label: "Estado de evaluación",
    text: "Estamos revisando tu solicitud en evaluación. Te confirmaremos el resultado en breve.",
  },
];

type Counts = Record<InboxTab, number>;

export function InboxClient({
  initialConversations,
  initialCounts,
  initialChannelCounts = {},
  currentUserId,
  initialSelectedId,
  users,
  templates,
  mockMode,
  wahaEnabled = false,
}: {
  initialConversations: ConversationListItem[];
  initialCounts: Counts;
  initialChannelCounts?: Record<string, number>;
  currentUserId: string;
  initialSelectedId: string | null;
  users: UserOption[];
  templates: TemplateItem[];
  mockMode: boolean;
  wahaEnabled?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();

  const [tab, setTab] = useState<InboxTab>("abiertas");
  const [channelFilter, setChannelFilter] = useState<string>("todos");
  const [agentFilter, setAgentFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState<ConversationListItem[]>(initialConversations);
  const [counts, setCounts] = useState<Counts>(initialCounts);
  const [channelCounts, setChannelCounts] = useState<Record<string, number>>(initialChannelCounts);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [deletingMessageId, setDeletingMessageId] = useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [contextDrawerOpen, setContextDrawerOpen] = useState(false);

  // Estado y sincronización WAHA
  const [wahaStatus, setWahaStatus] = useState<{
    status: string;
    me?: { id?: string; pushName?: string } | null;
    lastWebhookAt?: string | null;
    error?: string;
  } | null>(null);
  const [syncingWaha, setSyncingWaha] = useState(false);

  // Modal nuevo chat (buscar lead/cliente o escribir número)
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatQuery, setNewChatQuery] = useState("");
  const [newChatPhone, setNewChatPhone] = useState("");
  const [newChatName, setNewChatName] = useState("");
  const [contactHits, setContactHits] = useState<{
    leads: { id: string; code: string; firstName: string; lastName: string; dni: string; phone: string; stage: string }[];
    clients: { id: string; code: string; firstName: string; lastName: string; dni: string; phone: string; status: string }[];
  }>({ leads: [], clients: [] });
  const [creatingChat, setCreatingChat] = useState(false);

  // Simulador omnicanal en modo mock
  const [simOpen, setSimOpen] = useState(false);
  const [simChannel, setSimChannel] = useState<OmniChannel>("whatsapp");
  const [simName, setSimName] = useState("");
  const [simText, setSimText] = useState("");
  const [simulating, setSimulating] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const scrollToBottom = useCallback((smooth = false) => {
    requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
    });
  }, []);

  const fetchList = useCallback(async (currentTab: InboxTab, q: string, ch = channelFilter, ag = agentFilter) => {
    try {
      const params = new URLSearchParams({ tab: currentTab });
      if (q.trim()) params.set("q", q.trim());
      if (ch && ch !== "todos") params.set("channel", ch);
      if (ag) params.set("agentId", ag);
      const res = await api<{
        conversations: ConversationListItem[];
        counts: Counts;
        channelCounts?: Record<string, number>;
      }>(`/api/whatsapp/conversations?${params.toString()}`);
      setConversations(res.conversations);
      setCounts(res.counts);
      if (res.channelCounts) setChannelCounts(res.channelCounts);
    } catch {
      // silencioso en polling
    }
  }, [channelFilter, agentFilter]);

  // Recargar lista al cambiar tab, canal, agente o búsqueda
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchList(tab, search, channelFilter, agentFilter);
    }, 150);
    return () => clearTimeout(timer);
  }, [tab, search, channelFilter, agentFilter, fetchList]);

  // Polling de lista cada 10 s
  useEffect(() => {
    const interval = setInterval(() => {
      fetchList(tab, search, channelFilter, agentFilter);
    }, 10000);
    return () => clearInterval(interval);
  }, [tab, search, fetchList]);

  // Cargar detalle e hilo al seleccionar conversación
  const loadConversation = useCallback(
    async (id: string) => {
      setLoadingThread(true);
      try {
        const res = await api<{ conversation: ConversationDetail; messages: MessageItem[] }>(
          `/api/whatsapp/conversations/${id}`,
        );
        setDetail(res.conversation);
        setMessages(res.messages);
        setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
        scrollToBottom(false);
      } catch (e) {
        toast(e instanceof Error ? e.message : "No se pudo cargar la conversación", "error");
      } finally {
        setLoadingThread(false);
      }
    },
    [scrollToBottom, toast],
  );

  useEffect(() => {
    if (selectedId) {
      loadConversation(selectedId);
    } else {
      setDetail(null);
      setMessages([]);
    }
  }, [selectedId, loadConversation]);

  // Consultar estado WAHA al entrar en Conversaciones
  const checkWahaStatus = useCallback(async () => {
    if (!wahaEnabled) return;
    try {
      const res = await api<{
        status: string;
        me?: { id?: string; pushName?: string } | null;
        lastWebhookAt?: string | null;
      }>("/api/waha/session");
      setWahaStatus({ status: res.status, me: res.me, lastWebhookAt: res.lastWebhookAt });
    } catch (e) {
      setWahaStatus({
        status: "OFFLINE",
        error: e instanceof Error ? e.message : "WAHA sin conexión",
      });
    }
  }, [wahaEnabled]);

  useEffect(() => {
    if (!wahaEnabled) return;
    checkWahaStatus();
    const t = setInterval(checkWahaStatus, 30000);
    return () => clearInterval(t);
  }, [wahaEnabled, checkWahaStatus]);

  // Respaldo automático cada 15 s cuando WAHA está conectado (asegura llegada de mensajes incluso sin webhook)
  useEffect(() => {
    if (!wahaEnabled || wahaStatus?.status !== "WORKING") return;
    let cancelled = false;
    const runAutoSync = async () => {
      try {
        const res = await api<{ syncedMessages?: number; skipped?: boolean }>("/api/waha/sync", {
          method: "POST",
          json: { auto: true },
        });
        if (!cancelled && res.syncedMessages && res.syncedMessages > 0) {
          await fetchList(tab, search);
          if (selectedId) await loadConversation(selectedId);
        }
      } catch {
        // silencioso en respaldo automático
      }
    };
    void runAutoSync();
    const t = setInterval(runAutoSync, 15000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [wahaEnabled, wahaStatus?.status, fetchList, tab, search, selectedId, loadConversation]);

  async function handleSyncWaha() {
    if (syncingWaha) return;
    setSyncingWaha(true);
    try {
      const res = await api<{ syncedChats: number; syncedMessages: number }>("/api/waha/sync", {
        method: "POST",
      });
      toast(`Sincronizados ${res.syncedChats} chats y ${res.syncedMessages} mensajes nuevos`);
      await fetchList(tab, search);
      if (selectedId) await loadConversation(selectedId);
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo sincronizar con WAHA", "error");
    } finally {
      setSyncingWaha(false);
    }
  }

  // Buscar contactos CRM para el modal Nuevo chat
  useEffect(() => {
    if (!newChatOpen || !newChatQuery.trim()) {
      setContactHits({ leads: [], clients: [] });
      return;
    }
    const t = setTimeout(async () => {
      try {
        const res = await api<typeof contactHits>(
          `/api/whatsapp/contacts?q=${encodeURIComponent(newChatQuery.trim())}`,
        );
        setContactHits(res);
      } catch {
        // silencioso
      }
    }, 200);
    return () => clearTimeout(t);
  }, [newChatOpen, newChatQuery]);

  async function startNewConversation(opts: { phone: string; name?: string; leadId?: string; clientId?: string }) {
    if (!opts.phone.trim() || creatingChat) return;
    setCreatingChat(true);
    try {
      const res = await api<{ conversation: { id: string } }>("/api/whatsapp/conversations", {
        method: "POST",
        json: opts,
      });
      setNewChatOpen(false);
      setNewChatQuery("");
      setNewChatPhone("");
      setNewChatName("");
      setTab("abiertas");
      setChannelFilter("todos");
      setSelectedId(res.conversation.id);
      await fetchList("abiertas", "", "todos", agentFilter);
      await loadConversation(res.conversation.id);
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo abrir la conversación", "error");
    } finally {
      setCreatingChat(false);
    }
  }

  // Polling de nuevos mensajes y actualizaciones de estado (ACKs) cada 5 s
  const lastMsgAt = messages[messages.length - 1]?.createdAt ?? null;
  useEffect(() => {
    if (!selectedId) return;
    const interval = setInterval(async () => {
      try {
        const qs = new URLSearchParams({ markRead: "1" });
        if (lastMsgAt) qs.set("after", lastMsgAt);
        const res = await api<{
          messages: MessageItem[];
          statusUpdates?: { id: string; status: string; error: string | null }[];
          conversation: { status: string; unread: number; lastInboundAt: string | null; botPaused: boolean; assigneeId: string | null };
        }>(`/api/whatsapp/conversations/${selectedId}/messages?${qs.toString()}`);

        if (res.messages.length > 0 || (res.statusUpdates && res.statusUpdates.length > 0)) {
          const statusMap = new Map((res.statusUpdates ?? []).map((u) => [u.id, u]));
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const updated = prev.map((m) => {
              const st = statusMap.get(m.id);
              return st && (st.status !== m.status || st.error !== m.error)
                ? { ...m, status: st.status, error: st.error }
                : m;
            });
            const added = res.messages.filter((m) => !seen.has(m.id));
            return added.length ? [...updated, ...added] : updated;
          });
          if (res.messages.length > 0) {
            scrollToBottom(true);
            fetchList(tab, search);
          }
        }
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                status: res.conversation.status,
                lastInboundAt: res.conversation.lastInboundAt,
                botPaused: res.conversation.botPaused,
                assigneeId: res.conversation.assigneeId,
              }
            : prev,
        );
      } catch {
        // silencioso en polling
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [selectedId, lastMsgAt, scrollToBottom, fetchList, tab, search]);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  const isWhatsApp = (detail?.channel || "whatsapp") === "whatsapp";
  const windowOpen = !isWhatsApp || wahaEnabled || checkWindowOpen(detail?.lastInboundAt);
  const canSendText = windowOpen || mockMode;

  const showQuickReplies = text.startsWith("/");
  const filteredQuickReplies = useMemo(() => {
    if (!showQuickReplies) return [];
    const q = text.toLowerCase();
    return QUICK_REPLIES.filter((r) => r.cmd.includes(q) || r.label.toLowerCase().includes(q));
  }, [text, showQuickReplies]);

  const [suggesting, setSuggesting] = useState(false);

  async function handleSuggestReply() {
    if (!detail || suggesting) return;
    setSuggesting(true);
    try {
      const res = await api<{ reply: string; intent: string; mode: string }>("/api/whatsapp/suggest", {
        method: "POST",
        json: { conversationId: detail.id },
      });
      setText(res.reply);
      textareaRef.current?.focus();
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo generar la sugerencia", "error");
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSendText(overrideBody?: string) {
    const body = (overrideBody ?? text).trim();
    if (!detail || !body || sending || !canSendText) return;
    setSending(true);
    if (!overrideBody) setText("");
    try {
      const res = await api<{ ok: boolean; message: MessageItem; error?: string }>("/api/whatsapp/send", {
        method: "POST",
        json: { conversationId: detail.id, type: "text", body },
      });
      setMessages((prev) => [...prev, res.message]);
      scrollToBottom(true);
      fetchList(tab, search);
      if (!res.ok) toast(res.error || "Error al enviar el mensaje", "error");
    } catch (e) {
      if (!overrideBody) setText(body);
      toast(e instanceof Error ? e.message : "No se pudo enviar", "error");
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteMessage(messageId: string) {
    if (!detail || deletingMessageId) return;
    if (!window.confirm("¿Eliminar este mensaje del historial de la conversación?")) return;
    setDeletingMessageId(messageId);
    try {
      const res = await api<{
        ok: boolean;
        deletedId: string;
        lastPreview: string | null;
        lastMessageAt: string | null;
      }>(`/api/whatsapp/conversations/${detail.id}/messages/${messageId}`, {
        method: "DELETE",
      });
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      setConversations((prev) =>
        prev.map((c) =>
          c.id === detail.id
            ? { ...c, lastPreview: res.lastPreview, lastMessageAt: res.lastMessageAt }
            : c,
        ),
      );
      toast("Mensaje eliminado");
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo eliminar el mensaje", "error");
    } finally {
      setDeletingMessageId(null);
    }
  }

  async function handleAssignAgent(assigneeId: string | null) {
    if (!detail) return;
    try {
      const res = await api<{ conversation: ConversationDetail }>(`/api/whatsapp/conversations/${detail.id}`, {
        method: "PATCH",
        json: { assigneeId },
      });
      setDetail(res.conversation);
      fetchList(tab, search);
      toast(assigneeId === currentUserId ? "Conversación asignada a ti" : "Agente actualizado", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo asignar el agente", "error");
    }
  }

  async function handleSimulate() {
    if (!simText.trim()) return;
    setSimulating(true);
    try {
      const useCurrent = detail && detail.channel === simChannel && !simName.trim();
      const res = await api<{ conversation: { id: string } }>("/api/whatsapp/simulate", {
        method: "POST",
        json: useCurrent
          ? { conversationId: detail.id, text: simText.trim() }
          : {
              channel: simChannel,
              contactName: simName.trim() || undefined,
              text: simText.trim(),
            },
      });
      setSimText("");
      setSimName("");
      setSimOpen(false);
      setSelectedId(res.conversation.id);
      await loadConversation(res.conversation.id);
      await fetchList(tab, search);
      toast("Mensaje entrante simulado");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al simular", "error");
    } finally {
      setSimulating(false);
    }
  }

  // Agrupar mensajes con separadores de día
  const messagesWithDays = useMemo(() => {
    const out: ({ kind: "day"; label: string; key: string } | { kind: "msg"; msg: MessageItem })[] = [];
    let lastDay = "";
    for (const m of messages) {
      const d = dayLabel(m.createdAt);
      if (d !== lastDay) {
        out.push({ kind: "day", label: d, key: `day-${m.id}` });
        lastDay = d;
      }
      out.push({ kind: "msg", msg: m });
    }
    return out;
  }, [messages]);

  return (
    <div className="flex flex-col gap-3">
      {wahaEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200/80 bg-white px-4 py-2 text-[12.5px]">
          <div className="flex items-center gap-2">
            {wahaStatus?.status === "WORKING" ? (
              <>
                <Wifi className="h-4 w-4 text-emerald-600" strokeWidth={1.75} />
                <span className="font-medium text-emerald-800">
                  WAHA conectado{wahaStatus.me?.pushName ? ` · ${wahaStatus.me.pushName}` : ""}
                </span>
                <span className="hidden text-[11.5px] text-zinc-500 sm:inline">
                  {wahaStatus.lastWebhookAt
                    ? `· Webhook activo (${relative(wahaStatus.lastWebhookAt)})`
                    : "· Sincronización automática activa"}
                </span>
              </>
            ) : wahaStatus?.status === "SCAN_QR_CODE" || wahaStatus?.status === "STARTING" ? (
              <>
                <AlertCircle className="h-4 w-4 text-amber-600" strokeWidth={1.75} />
                <span className="font-medium text-amber-800">WAHA esperando escaneo de código QR</span>
              </>
            ) : (
              <>
                <WifiOff className="h-4 w-4 text-rose-600" strokeWidth={1.75} />
                <span className="font-medium text-rose-700">
                  {wahaStatus ? `WAHA desconectado (${wahaStatus.status})` : "Verificando conexión WAHA..."}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {wahaStatus?.status === "WORKING" && (
              <Button size="sm" variant="secondary" loading={syncingWaha} onClick={handleSyncWaha}>
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                Sincronizar chats
              </Button>
            )}
            <Link
              href="/app/configuracion"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[12px] font-medium text-zinc-700 hover:bg-zinc-100"
            >
              <Settings2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              Configurar WAHA
            </Link>
          </div>
        </div>
      )}

      {mockMode && !wahaEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50/80 px-4 py-2 text-[12.5px] text-amber-800">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0 text-amber-600" strokeWidth={1.75} />
            <span>Modo prueba omnicanal: WhatsApp, Messenger, Instagram, Chat Web, Telegram y TikTok</span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSimChannel((detail?.channel as OmniChannel) || "whatsapp");
              setSimOpen(true);
            }}
          >
            <Sparkles className="h-3.5 w-3.5" /> Simular mensaje entrante
          </Button>
        </div>
      )}

      <div className="surface flex h-[calc(100vh-8.5rem)] min-h-[540px] overflow-hidden">
        {/* Columna izquierda: lista */}
        <aside
          className={cn(
            "flex w-full shrink-0 flex-col border-r border-zinc-100 lg:w-[320px]",
            selectedId ? "hidden lg:flex" : "flex",
          )}
        >
          <div className="space-y-3 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h1 className="text-[16px] font-semibold tracking-tight text-zinc-900">Conversaciones</h1>
                <p className="text-[11.5px] text-zinc-400">Bandeja omnicanal multi-agente</p>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="num text-[12px] text-zinc-400">{counts[tab]}</span>
                <Button size="sm" variant="secondary" onClick={() => setNewChatOpen(true)} title="Iniciar nueva conversación">
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  Nuevo
                </Button>
              </div>
            </div>

            {/* Filtro de canales */}
            <div className="scrollbar-thin flex items-center gap-1 overflow-x-auto pb-0.5">
              <button
                type="button"
                onClick={() => setChannelFilter("todos")}
                className={cn(
                  "shrink-0 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                  channelFilter === "todos"
                    ? "border-accent-500 bg-accent-50 text-accent-700"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50",
                )}
              >
                Todos
              </button>
              {OMNI_CHANNEL_LIST.map((ch) => {
                const active = channelFilter === ch.id;
                const count = channelCounts[ch.id] || 0;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setChannelFilter(ch.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                      active
                        ? "border-accent-500 bg-accent-50 text-accent-700"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50",
                    )}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", ch.dotClass)} />
                    {ch.label}
                    {count > 0 && <span className="num text-[10.5px] opacity-75">{count}</span>}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar nombre, ID, mensaje..."
                  className="h-9 pl-9 text-[13px]"
                />
              </div>
              <Select
                value={agentFilter}
                onChange={(e) => setAgentFilter(e.target.value)}
                aria-label="Filtrar por agente"
                className="h-9 w-[122px] shrink-0 text-[12px]"
              >
                <option value="">Todos agentes</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name.split(" ")[0]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="scrollbar-thin overflow-x-auto pb-0.5">
              <Tabs<InboxTab>
                value={tab}
                onChange={setTab}
                className="w-max"
                items={[
                  { id: "abiertas", label: "Abiertas", count: counts.abiertas },
                  { id: "mias", label: "Mías", count: counts.mias },
                  { id: "sin_asignar", label: "Sin asignar", count: counts.sin_asignar },
                  { id: "pendientes", label: "Pendientes", count: counts.pendientes },
                  { id: "cerradas", label: "Cerradas", count: counts.cerradas },
                ]}
              />
            </div>
          </div>

          <div className="h-px bg-zinc-100" />

          <div className="scrollbar-thin flex-1 divide-y divide-zinc-100 overflow-y-auto">
            {conversations.length === 0 ? (
              <EmptyState
                icon={<MessageCircle className="h-8 w-8" strokeWidth={1.5} />}
                title="Sin conversaciones"
                description="No hay chats en esta vista."
              />
            ) : (
              conversations.map((c) => {
                const active = c.id === selectedId;
                const hasUnread = c.unread > 0 && !active;
                const chMeta = getChannelMeta(c.channel);
                const displayName = c.name || formatContactIdentifier(c.phone, c.channel, c.externalId);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={cn(
                      "flex w-full items-start gap-3 px-3.5 py-3 text-left transition-colors",
                      active
                        ? "bg-accent-50/70"
                        : hasUnread
                          ? "bg-accent-50/35 hover:bg-accent-50/60"
                          : "hover:bg-zinc-50",
                    )}
                  >
                    <div className="relative shrink-0">
                      <Avatar name={displayName} size={38} />
                      {hasUnread && (
                        <span
                          aria-label="Mensaje nuevo sin leer"
                          className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-accent-600 ring-2 ring-white"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-[13.5px]",
                            hasUnread ? "font-bold text-zinc-950" : "font-medium text-zinc-800",
                          )}
                        >
                          {displayName}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 text-[11.5px]",
                            hasUnread ? "font-semibold text-accent-700" : "text-zinc-400",
                          )}
                        >
                          {relative(c.lastMessageAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded border px-1.5 py-0 text-[10px] font-semibold",
                            chMeta.badgeClass,
                          )}
                        >
                          <span className={cn("h-1.5 w-1.5 rounded-full", chMeta.dotClass)} />
                          {chMeta.shortLabel}
                        </span>
                        {c.assignee ? (
                          <span className="truncate text-[11px] text-zinc-400">
                            · {c.assignee.name.split(" ")[0]}
                          </span>
                        ) : (
                          <span className="text-[11px] text-amber-600">· Sin agente</span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-[12.5px]",
                            hasUnread ? "font-semibold text-zinc-900" : "text-zinc-500",
                          )}
                        >
                          {c.lastPreview || "Sin mensajes aún"}
                        </span>
                        {hasUnread && (
                          <Badge tone="accent" className="num px-1.5 py-0 text-[11px] font-bold">
                            {c.unread}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Columna central: hilo */}
        <section className={cn("flex min-w-0 flex-1 flex-col bg-zinc-50/60", !selectedId ? "hidden lg:flex" : "flex")}>
          {!selectedId || !detail ? (
            <div className="flex flex-1 items-center justify-center">
              <EmptyState
                icon={<MessageCircle className="h-10 w-10" strokeWidth={1.5} />}
                title="Selecciona una conversación"
                description="Elige un chat de la lista para ver el historial y responder por WhatsApp."
              />
            </div>
          ) : (
            <>
              {/* Cabecera del hilo */}
              <header className="flex items-center justify-between gap-3 bg-white px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 lg:hidden"
                    aria-label="Volver a la lista"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <Avatar name={detail.name || formatContactIdentifier(detail.phone, detail.channel, detail.externalId)} size={34} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[14px] font-medium text-zinc-900">
                        {detail.name || formatContactIdentifier(detail.phone, detail.channel, detail.externalId)}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                          getChannelMeta(detail.channel).badgeClass,
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", getChannelMeta(detail.channel).dotClass)} />
                        {getChannelMeta(detail.channel).label}
                      </span>
                      <Badge
                        tone={detail.status === "abierta" ? "accent" : detail.status === "pendiente" ? "warning" : "neutral"}
                      >
                        {detail.status === "abierta" ? "Abierta" : detail.status === "pendiente" ? "Pendiente" : "Cerrada"}
                      </Badge>
                      {detail.botPaused && (
                        <Badge tone="neutral">Bot pausado</Badge>
                      )}
                    </div>
                    <div className="num text-[12px] text-zinc-500">
                      {formatContactIdentifier(detail.phone, detail.channel, detail.externalId)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {detail.assigneeId !== currentUserId && (
                    <Button size="sm" variant="secondary" onClick={() => handleAssignAgent(currentUserId)}>
                      Tomar chat
                    </Button>
                  )}
                  <Select
                    value={detail.assigneeId ?? ""}
                    onChange={(e) => handleAssignAgent(e.target.value || null)}
                    aria-label="Agente responsable"
                    className="hidden h-8 w-36 text-[12px] sm:block"
                  >
                    <option value="">Sin asignar</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="xl:hidden"
                    onClick={() => setContextDrawerOpen(true)}
                  >
                    <PanelRight className="h-4 w-4" /> Ficha
                  </Button>
                </div>
              </header>

              <div className="h-px bg-zinc-100" />

              {/* Mensajes */}
              <div className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
                {loadingThread && messages.length === 0 ? (
                  <div className="py-10 text-center text-[13px] text-zinc-400">Cargando mensajes...</div>
                ) : messages.length === 0 ? (
                  <EmptyState
                    title="Conversación sin mensajes"
                    description="Envía una plantilla aprobada para iniciar el contacto."
                  />
                ) : (
                  messagesWithDays.map((item) => {
                    if (item.kind === "day") {
                      return (
                        <div key={item.key} className="my-2 flex justify-center">
                          <span className="rounded-full bg-zinc-200/60 px-3 py-0.5 text-[11.5px] text-zinc-600">
                            {item.label}
                          </span>
                        </div>
                      );
                    }
                    const m = item.msg;
                    const isOut = m.direction === "out";
                    return (
                      <div key={m.id} className={cn("group flex items-end gap-1.5", isOut ? "justify-end" : "justify-start")}>
                        {isOut && (
                          <button
                            type="button"
                            disabled={deletingMessageId === m.id}
                            onClick={() => handleDeleteMessage(m.id)}
                            title="Eliminar mensaje"
                            aria-label="Eliminar mensaje"
                            className="mb-1 rounded-md p-1 text-zinc-400 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                        <div
                          className={cn(
                            "max-w-[78%] rounded-2xl px-3.5 py-2 text-[13.5px] leading-relaxed sm:max-w-[68%]",
                            isOut ? "bg-accent-50 text-zinc-900" : "bg-white text-zinc-900",
                          )}
                        >
                          {(m.templateName || m.automationId) && (
                            <div className="mb-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
                              {m.automationId && <Bot className="h-3 w-3 text-accent-600" strokeWidth={1.75} />}
                              {m.templateName && <span>Plantilla: {m.templateName}</span>}
                              {!m.templateName && m.automationId && <span>Automatización</span>}
                            </div>
                          )}

                          {m.mediaUrl && m.type === "image" && (
                            <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer" className="mb-1.5 block overflow-hidden rounded-xl">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={m.mediaUrl} alt="Imagen adjunta" className="max-h-56 w-auto rounded-xl object-cover" />
                            </a>
                          )}
                          {m.mediaUrl && m.type === "audio" && (
                            <audio controls src={m.mediaUrl} className="mb-1.5 max-w-full" />
                          )}
                          {m.mediaUrl && m.type !== "image" && m.type !== "audio" && (
                            <a
                              href={m.mediaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg bg-white/80 px-2.5 py-1 text-[12px] font-medium text-accent-700 ring-1 ring-zinc-200 hover:underline"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              Ver archivo adjunto
                            </a>
                          )}

                          <p className="whitespace-pre-wrap break-words">{m.body}</p>

                          <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-zinc-400">
                            <span className="num">{time(m.createdAt)}</span>
                            {isOut && (
                              <>
                                {m.status === "enviado" && <Check className="h-3.5 w-3.5 text-zinc-400" />}
                                {m.status === "entregado" && <CheckCheck className="h-3.5 w-3.5 text-zinc-400" />}
                                {m.status === "leido" && <CheckCheck className="h-3.5 w-3.5 text-accent-600" />}
                                {m.status === "fallido" && (
                                  <span title={m.error || "Error al enviar"} className="inline-flex items-center">
                                    <AlertCircle className="h-3.5 w-3.5 text-red-600" />
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                          {isOut && m.status === "fallido" && (
                            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-red-200/70 pt-1 text-[11px] text-red-700">
                              <span className="truncate">{m.error || "No se pudo enviar"}</span>
                              {m.type === "text" && (
                                <button
                                  type="button"
                                  disabled={sending}
                                  onClick={() => handleSendText(m.body)}
                                  className="inline-flex shrink-0 items-center gap-1 font-medium text-red-800 hover:underline"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  Reintentar
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        {!isOut && (
                          <button
                            type="button"
                            disabled={deletingMessageId === m.id}
                            onClick={() => handleDeleteMessage(m.id)}
                            title="Eliminar mensaje"
                            aria-label="Eliminar mensaje"
                            className="mb-1 rounded-md p-1 text-zinc-400 opacity-0 transition-opacity hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 focus:opacity-100 disabled:opacity-40"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <div className="relative bg-white p-3">
                <div className="h-px bg-zinc-100 -mx-3 -mt-3 mb-3" />

                {/* Popover de respuestas rápidas */}
                {showQuickReplies && filteredQuickReplies.length > 0 && canSendText && (
                  <div className="absolute bottom-full left-3 right-3 z-20 mb-2 overflow-hidden rounded-xl bg-white ring-1 ring-zinc-200/80">
                    <div className="bg-zinc-50 px-3 py-1.5 text-[11.5px] text-zinc-500">
                      Respuestas rápidas
                    </div>
                    <div className="divide-y divide-zinc-100">
                      {filteredQuickReplies.map((r) => (
                        <button
                          key={r.cmd}
                          type="button"
                          onClick={() => {
                            setText(r.text);
                            textareaRef.current?.focus();
                          }}
                          className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-zinc-50"
                        >
                          <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[11.5px] font-medium text-zinc-700">
                            {r.cmd}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[12.5px] font-medium text-zinc-800">{r.label}</div>
                            <div className="truncate text-[12px] text-zinc-500">{r.text}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!windowOpen && (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-amber-50/70 px-3 py-1.5 text-[12px] text-amber-800">
                    <span>
                      {mockMode
                        ? "Fuera de la ventana de 24 h (permitido en modo prueba)"
                        : "Fuera de la ventana de 24 h, envía una plantilla"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTemplateOpen(true)}
                      className="font-medium text-accent-700 hover:underline"
                    >
                      Elegir plantilla
                    </button>
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Respuestas rápidas (/)"
                    disabled={!canSendText}
                    onClick={() => {
                      setText("/");
                      textareaRef.current?.focus();
                    }}
                  >
                    <Slash className="h-4 w-4" strokeWidth={1.75} />
                  </Button>
                  <label
                    title="Enviar imagen o PDF (WAHA)"
                    className={cn(
                      "inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900",
                      uploadingMedia && "pointer-events-none opacity-60",
                    )}
                  >
                    {uploadingMedia ? (
                      <Loader2 className="h-4 w-4 animate-spin text-accent-600" strokeWidth={1.75} />
                    ) : (
                      <Paperclip className="h-4 w-4" strokeWidth={1.75} />
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,.pdf"
                      className="sr-only"
                      disabled={uploadingMedia}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file || !selectedId) return;
                        setUploadingMedia(true);
                        try {
                          const fd = new FormData();
                          fd.set("file", file);
                          if (text.trim()) fd.set("caption", text.trim());
                          const res = await fetch(`/api/conversations/${selectedId}/media`, {
                            method: "POST",
                            body: fd,
                          });
                          const json = (await res.json()) as {
                            ok?: boolean;
                            message?: MessageItem;
                            error?: string;
                          };
                          if (!res.ok) throw new Error(json?.error || "No se pudo enviar el archivo");
                          if (json.message) {
                            setMessages((prev) => [...prev, json.message!]);
                            scrollToBottom(true);
                          }
                          setText("");
                          fetchList(tab, search);
                          if (json.ok === false) {
                            toast(json.error || "El archivo se guardó pero WAHA reportó un error", "error");
                          } else {
                            toast("Archivo enviado por WhatsApp");
                          }
                        } catch (err) {
                          toast(err instanceof Error ? err.message : "Error enviando archivo", "error");
                        } finally {
                          setUploadingMedia(false);
                        }
                      }}
                    />
                  </label>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Enviar plantilla"
                    onClick={() => setTemplateOpen(true)}
                  >
                    <FileText className="h-4 w-4" strokeWidth={1.75} />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    title="Sugerir respuesta con IA"
                    loading={suggesting}
                    disabled={!canSendText}
                    onClick={handleSuggestReply}
                  >
                    {!suggesting && <Sparkles className="h-4 w-4 text-accent-600" strokeWidth={1.75} />}
                  </Button>
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={text}
                    disabled={!canSendText || sending}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendText();
                      }
                    }}
                    placeholder={
                      canSendText
                        ? "Escribe un mensaje o / para respuestas rápidas..."
                        : "Ventana de 24 h cerrada. Usa una plantilla."
                    }
                    className="max-h-[140px] min-h-[38px] flex-1 resize-none rounded-lg bg-zinc-100/70 px-3 py-2 text-[13.5px] text-zinc-900 placeholder:text-zinc-400 outline-none focus:bg-white focus:ring-2 focus:ring-accent-500/25 disabled:opacity-60"
                  />
                  <Button
                    size="icon"
                    onClick={() => handleSendText()}
                    loading={sending}
                    disabled={!canSendText || !text.trim()}
                    title="Enviar"
                  >
                    <Send className="h-4 w-4" strokeWidth={1.75} />
                  </Button>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Columna derecha: contexto en escritorio grande */}
        {detail && (
          <aside className="hidden w-[300px] shrink-0 border-l border-zinc-100 bg-white xl:block">
            <ContextPanel
              conversation={detail}
              users={users}
              onUpdated={(updated) => {
                setDetail(updated);
                fetchList(tab, search);
                router.refresh();
              }}
            />
          </aside>
        )}
      </div>

      {/* Drawer de contexto para pantallas medianas/móviles */}
      {detail && (
        <Drawer
          open={contextDrawerOpen}
          onClose={() => setContextDrawerOpen(false)}
          title="Detalles de la conversación"
          width={360}
        >
          <ContextPanel
            conversation={detail}
            users={users}
            onUpdated={(updated) => {
              setDetail(updated);
              fetchList(tab, search);
              router.refresh();
            }}
          />
        </Drawer>
      )}

      {/* Modal de plantillas */}
      {detail && (
        <TemplateModal
          open={templateOpen}
          onClose={() => setTemplateOpen(false)}
          templates={templates}
          conversationId={detail.id}
          defaultName={detail.name ?? detail.client?.firstName ?? detail.lead?.firstName}
          onSent={(msg) => {
            setMessages((prev) => [...prev, msg]);
            scrollToBottom(true);
            fetchList(tab, search);
          }}
        />
      )}

      {/* Modal nueva conversación (buscar cliente/lead o escribir número) */}
      <Modal
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        title="Nueva conversación de WhatsApp"
        description="Busca un cliente o lead registrado en Fintech, o ingresa un número de WhatsApp directamente."
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewChatOpen(false)}>
              Cancelar
            </Button>
            <Button
              loading={creatingChat}
              disabled={!newChatPhone.trim()}
              onClick={() => startNewConversation({ phone: newChatPhone, name: newChatName })}
            >
              Abrir chat
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-[12.5px] font-medium text-zinc-700">
              Buscar en Clientes o Leads (nombre, DNI, teléfono)
            </label>
            <Input
              value={newChatQuery}
              onChange={(e) => setNewChatQuery(e.target.value)}
              placeholder="Ej. María, 45678912 o 987654321"
            />
            {(contactHits.clients.length > 0 || contactHits.leads.length > 0) && (
              <div className="mt-2 max-h-44 divide-y divide-zinc-100 overflow-y-auto rounded-lg border border-zinc-200">
                {contactHits.clients.map((c) => (
                  <button
                    key={`c-${c.id}`}
                    type="button"
                    onClick={() =>
                      startNewConversation({
                        phone: c.phone,
                        name: `${c.firstName} ${c.lastName}`,
                        clientId: c.id,
                      })
                    }
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-[12.5px] hover:bg-zinc-50"
                  >
                    <div>
                      <span className="font-medium text-zinc-900">
                        {c.firstName} {c.lastName}
                      </span>
                      <span className="ml-2 text-zinc-400">Cliente · {c.code}</span>
                    </div>
                    <span className="num text-zinc-600">{c.phone}</span>
                  </button>
                ))}
                {contactHits.leads.map((l) => (
                  <button
                    key={`l-${l.id}`}
                    type="button"
                    onClick={() =>
                      startNewConversation({
                        phone: l.phone,
                        name: `${l.firstName} ${l.lastName}`,
                        leadId: l.id,
                      })
                    }
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-[12.5px] hover:bg-zinc-50"
                  >
                    <div>
                      <span className="font-medium text-zinc-900">
                        {l.firstName} {l.lastName}
                      </span>
                      <span className="ml-2 text-zinc-400">Lead · {l.code}</span>
                    </div>
                    <span className="num text-zinc-600">{l.phone}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-zinc-100 pt-3">
            <p className="mb-2 text-[12px] font-medium text-zinc-500">O inicia chat por número</p>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Input
                value={newChatPhone}
                onChange={(e) => setNewChatPhone(e.target.value)}
                placeholder="987654321 o 51987654321"
              />
              <Input
                value={newChatName}
                onChange={(e) => setNewChatName(e.target.value)}
                placeholder="Nombre (opcional)"
              />
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal de simulador omnicanal (solo modo mock) */}
      <Modal
        open={simOpen}
        onClose={() => setSimOpen(false)}
        title="Simular mensaje entrante omnicanal"
        description="Prueba la bandeja multi-agente simulando un mensaje desde WhatsApp, Messenger, Instagram, Chat Web, Telegram o TikTok."
        footer={
          <>
            <Button variant="ghost" onClick={() => setSimOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSimulate} loading={simulating} disabled={!simText.trim()}>
              Simular mensaje
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[12.5px] font-medium text-zinc-700">Red social / Canal</label>
            <Select
              value={simChannel}
              onChange={(e) => setSimChannel(e.target.value as OmniChannel)}
            >
              {OMNI_CHANNEL_LIST.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.label}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[12.5px] font-medium text-zinc-700">
              Nombre del cliente (opcional; vacío para responder en el chat actual si coincide el canal)
            </label>
            <Input
              value={simName}
              onChange={(e) => setSimName(e.target.value)}
              placeholder="Ej. @valeria.ig o Carlos Mendoza"
            />
          </div>
          <div>
            <label className="mb-1 block text-[12.5px] font-medium text-zinc-700">Mensaje</label>
            <Input
              value={simText}
              onChange={(e) => setSimText(e.target.value)}
              placeholder="Ej. Hola, quiero información sobre un préstamo de S/ 400"
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSimulate();
              }}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
