"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink, Link2, Search, Unlink } from "lucide-react";
import { Badge, Divider } from "@/components/ui/primitives";
import { Field, Input, Select, Switch } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { date, money, phone } from "@/lib/format";
import { stageLabel, stageTone } from "@/lib/constants";
import { useToast } from "@/components/ui/toast";
import type { ConversationDetail, UserOption } from "./types";

type ContactSearchResult = {
  leads: { id: string; code: string; firstName: string; lastName: string; dni: string; phone: string; stage: string }[];
  clients: { id: string; code: string; firstName: string; lastName: string; dni: string; phone: string; status: string }[];
};

export function ContextPanel({
  conversation,
  users,
  onUpdated,
}: {
  conversation: ConversationDetail;
  users: UserOption[];
  onUpdated: (conv: ConversationDetail) => void;
}) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<ContactSearchResult | null>(null);

  useEffect(() => {
    const clean = query.trim();
    if (!clean) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api<ContactSearchResult>(`/api/whatsapp/contacts?q=${encodeURIComponent(clean)}`);
        setResults(res);
      } catch {
        setResults(null);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  async function patch(data: Record<string, unknown>, successMsg?: string) {
    setSaving(true);
    try {
      const res = await api<{ conversation: ConversationDetail }>(`/api/whatsapp/conversations/${conversation.id}`, {
        method: "PATCH",
        json: data,
      });
      onUpdated(res.conversation);
      if (successMsg) toast(successMsg);
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo actualizar", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto p-4 text-[13.5px]">
      <div className="mb-3">
        <div className="text-[14px] font-medium text-zinc-900">{conversation.name || phone(conversation.phone)}</div>
        <div className="num text-[12.5px] text-zinc-500">{phone(conversation.phone)}</div>
      </div>

      <Divider className="my-3" />

      <div className="space-y-3">
        <Field label="Estado">
          <Select
            value={conversation.status}
            disabled={saving}
            onChange={(e) => patch({ status: e.target.value }, "Estado actualizado")}
          >
            <option value="abierta">Abierta</option>
            <option value="pendiente">Pendiente</option>
            <option value="cerrada">Cerrada</option>
          </Select>
        </Field>

        <Field label="Responsable">
          <Select
            value={conversation.assigneeId ?? ""}
            disabled={saving}
            onChange={(e) => patch({ assigneeId: e.target.value || null }, "Responsable actualizado")}
          >
            <option value="">Sin asignar</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        </Field>

        <div className="flex items-center justify-between rounded-lg bg-zinc-50 px-3 py-2.5">
          <div>
            <div className="text-[13px] font-medium text-zinc-800">Pausar bot</div>
            <div className="text-[12px] text-zinc-500">Evita respuestas automáticas</div>
          </div>
          <Switch
            checked={conversation.botPaused}
            disabled={saving}
            onChange={(v) => patch({ botPaused: v }, v ? "Bot pausado" : "Bot reactivado")}
          />
        </div>
      </div>

      <Divider className="my-4" />

      <div className="space-y-3">
        <div className="text-[13px] font-medium text-zinc-700">Ficha vinculada</div>

        {conversation.client && (
          <div className="space-y-2.5 rounded-xl bg-zinc-50 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[13.5px] font-medium text-zinc-900">
                  {conversation.client.firstName} {conversation.client.lastName}
                </div>
                <div className="num text-[12px] text-zinc-500">
                  {conversation.client.code} · DNI {conversation.client.dni}
                </div>
              </div>
              <button
                type="button"
                onClick={() => patch({ clientId: null }, "Cliente desvinculado")}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700"
                title="Desvincular cliente"
              >
                <Unlink className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>

            {conversation.clientSummary && (
              <div className="grid grid-cols-2 gap-2 pt-1 text-[12.5px]">
                <div>
                  <div className="text-zinc-500">Saldo total</div>
                  <div className="num font-medium text-zinc-900">
                    {money(conversation.clientSummary.outstandingBalance)}
                  </div>
                </div>
                <div>
                  <div className="text-zinc-500">Días de atraso</div>
                  <div className="num font-medium text-zinc-900">
                    {conversation.clientSummary.daysPastDue > 0 ? (
                      <span className="text-red-600">{conversation.clientSummary.daysPastDue} días</span>
                    ) : (
                      "Al día"
                    )}
                  </div>
                </div>
                <div className="col-span-2">
                  <div className="text-zinc-500">Próximo vencimiento</div>
                  <div className="text-zinc-900">{date(conversation.clientSummary.nextDueDate)}</div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href={`/app/clientes/${conversation.client.id}`}
                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent-600 hover:text-accent-700"
              >
                Ver cliente <ExternalLink className="h-3 w-3" />
              </Link>
              {conversation.clientSummary?.activeLoanId && (
                <Link
                  href={`/app/prestamos/${conversation.clientSummary.activeLoanId}`}
                  className="inline-flex items-center gap-1 text-[12.5px] font-medium text-zinc-600 hover:text-zinc-900"
                >
                  {conversation.clientSummary.activeLoanCode} <ExternalLink className="h-3 w-3" />
                </Link>
              )}
            </div>
          </div>
        )}

        {conversation.lead && (
          <div className="space-y-2.5 rounded-xl bg-zinc-50 p-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[13.5px] font-medium text-zinc-900">
                  {conversation.lead.firstName} {conversation.lead.lastName}
                </div>
                <div className="num text-[12px] text-zinc-500">
                  {conversation.lead.code} · DNI {conversation.lead.dni}
                </div>
              </div>
              <button
                type="button"
                onClick={() => patch({ leadId: null }, "Lead desvinculado")}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700"
                title="Desvincular lead"
              >
                <Unlink className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={stageTone(conversation.lead.stage)} dot>
                {stageLabel(conversation.lead.stage)}
              </Badge>
              {conversation.lead.score !== null && (
                <span className="num text-[12.5px] text-zinc-600">Score {conversation.lead.score}/100</span>
              )}
            </div>

            <div className="text-[12.5px] text-zinc-600">
              Solicita <span className="num font-medium text-zinc-900">{money(conversation.lead.amount)}</span> en{" "}
              <span className="num">{conversation.lead.installments}</span> cuotas
            </div>

            <Link
              href={`/app/leads/${conversation.lead.id}`}
              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-accent-600 hover:text-accent-700"
            >
              Ver lead <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        )}

        {!conversation.client && !conversation.lead && (
          <div className="space-y-2.5">
            <p className="text-[12.5px] text-zinc-500">
              Sin lead o cliente vinculado. Busca por nombre o DNI para vincular:
            </p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar nombre, DNI o teléfono..."
                className="pl-9"
              />
            </div>

            {searching && <div className="text-[12px] text-zinc-400">Buscando...</div>}

            {results && (
              <div className="space-y-1.5">
                {results.clients.map((c) => (
                  <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-2.5 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-medium text-zinc-900">
                        {c.firstName} {c.lastName}
                      </div>
                      <div className="num truncate text-[11.5px] text-zinc-500">
                        Cliente · {c.dni}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setQuery("");
                        setResults(null);
                        patch({ clientId: c.id }, "Cliente vinculado");
                      }}
                    >
                      <Link2 className="h-3.5 w-3.5" /> Vincular
                    </Button>
                  </div>
                ))}

                {results.leads.map((l) => (
                  <div key={l.id} className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-2.5 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-medium text-zinc-900">
                        {l.firstName} {l.lastName}
                      </div>
                      <div className="num truncate text-[11.5px] text-zinc-500">
                        Lead · {l.dni}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setQuery("");
                        setResults(null);
                        patch({ leadId: l.id }, "Lead vinculado");
                      }}
                    >
                      <Link2 className="h-3.5 w-3.5" /> Vincular
                    </Button>
                  </div>
                ))}

                {results.clients.length === 0 && results.leads.length === 0 && (
                  <div className="text-[12px] text-zinc-400">Sin coincidencias.</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
