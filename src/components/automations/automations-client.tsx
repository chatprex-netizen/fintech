"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  Copy,
  Edit2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Card,
  EmptyState,
  PageHeader,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { Select, Switch } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { UnderlineTabs } from "@/components/ui/tabs";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api-client";
import { AUTOMATION_TRIGGERS, stageLabel } from "@/lib/constants";
import { dateTime, relative } from "@/lib/format";
import { AutomationDrawer } from "./automation-drawer";
import { TemplateDrawer } from "./template-drawer";
import type {
  AutomationItem,
  AutomationLogItem,
  MetaStatusInfo,
  TemplateRecord,
} from "./types";

type TabId = "flujos" | "historial" | "plantillas";

const GROUPS: { title: string; triggers: string[] }[] = [
  { title: "Captación", triggers: ["lead_creado", "lead_etapa"] },
  { title: "Crédito", triggers: ["prestamo_desembolsado", "pago_recibido"] },
  { title: "Cobranza", triggers: ["cuota_por_vencer", "cuota_vencida"] },
  { title: "Conversación", triggers: ["mensaje_entrante"] },
];

function parseCfg(raw: string): { days?: number; stage?: string; keywords?: string[] } {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}

function summarizeFlow(a: AutomationItem, templateMap: Map<string, TemplateRecord>): string {
  const cfg = parseCfg(a.config);
  let when = AUTOMATION_TRIGGERS[a.trigger]?.label ?? a.trigger;
  if (a.trigger === "cuota_por_vencer") {
    const d = cfg.days ?? 3;
    when = `${d} ${d === 1 ? "día" : "días"} antes del vencimiento`;
  } else if (a.trigger === "cuota_vencida") {
    const d = cfg.days ?? 1;
    when = `${d} ${d === 1 ? "día" : "días"} después del vencimiento`;
  } else if (a.trigger === "lead_etapa" && cfg.stage) {
    when = `Al pasar a ${stageLabel(cfg.stage).toLowerCase()}`;
  } else if (a.trigger === "mensaje_entrante") {
    const kw = (cfg.keywords ?? []).filter(Boolean);
    when = kw.length ? `Palabras clave: ${kw.join(", ")}` : "Cualquier mensaje entrante";
  }

  const tpl = a.templateId ? templateMap.get(a.templateId) : null;
  const action = tpl ? `plantilla ${tpl.name}` : "texto libre";
  return `${when} · ${action}`;
}

function formatTargetKey(key: string): string {
  const [kind, id, extra] = key.split(":");
  if (kind === "installment") return `Cuota ${id?.slice(0, 6) ?? ""} (${extra ?? 0} d)`;
  if (kind === "lead") return `Lead ${id?.slice(0, 6) ?? ""} (${extra ?? ""})`;
  if (kind === "msg") return `Chat ${id?.slice(0, 6) ?? ""}`;
  if (kind === "prestamo_desembolsado") return `Préstamo ${id?.slice(0, 6) ?? ""}`;
  if (kind === "pago_recibido") return `Pago ${id?.slice(0, 6) ?? ""}`;
  return key;
}

export function AutomationsClient({
  initialAutomations,
  initialLogs,
  initialTemplates,
  metaStatus,
  isAdmin,
}: {
  initialAutomations: AutomationItem[];
  initialLogs: AutomationLogItem[];
  initialTemplates: TemplateRecord[];
  metaStatus: MetaStatusInfo;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const toast = useToast();

  const [tab, setTab] = useState<TabId>("flujos");
  const [automations, setAutomations] = useState<AutomationItem[]>(initialAutomations);
  const [logs, setLogs] = useState<AutomationLogItem[]>(initialLogs);
  const [templates, setTemplates] = useState<TemplateRecord[]>(initialTemplates);

  const [logFilter, setLogFilter] = useState<string>("todos");

  // Drawers
  const [autoDrawerOpen, setAutoDrawerOpen] = useState(false);
  const [editingAuto, setEditingAuto] = useState<AutomationItem | null>(null);
  const [tplDrawerOpen, setTplDrawerOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<TemplateRecord | null>(null);

  // Confirmación de eliminación
  const [deleteTarget, setDeleteTarget] = useState<{ kind: "auto" | "tpl"; id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Ejecutar ahora
  const [running, setRunning] = useState(false);
  const [runSummary, setRunSummary] = useState<{ automation: string; sent: number; failed: number; skipped: number }[] | null>(
    null,
  );

  // Sincronizar plantillas
  const [syncing, setSyncing] = useState(false);

  const templateMap = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);

  async function refreshAll() {
    try {
      const [aRes, tRes] = await Promise.all([
        api<{ automations: AutomationItem[]; logs: AutomationLogItem[] }>("/api/automations"),
        api<{ templates: TemplateRecord[] }>("/api/templates"),
      ]);
      setAutomations(aRes.automations);
      setLogs(aRes.logs);
      setTemplates(tRes.templates);
      router.refresh();
    } catch {
      router.refresh();
    }
  }

  async function toggleActive(a: AutomationItem, active: boolean) {
    setAutomations((prev) => prev.map((x) => (x.id === a.id ? { ...x, active } : x)));
    try {
      await api(`/api/automations/${a.id}`, { method: "PATCH", json: { active } });
      toast(active ? "Automatización activada" : "Automatización pausada");
    } catch (e) {
      setAutomations((prev) => prev.map((x) => (x.id === a.id ? { ...x, active: !active } : x)));
      toast(e instanceof Error ? e.message : "Error al actualizar", "error");
    }
  }

  async function handleRunNow() {
    setRunning(true);
    try {
      const res = await api<{ summary: { automation: string; sent: number; failed: number; skipped: number }[] }>(
        "/api/automations/run",
        { method: "POST" },
      );
      setRunSummary(res.summary);
      await refreshAll();
      toast("Ejecución programada completada");
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo ejecutar", "error");
    } finally {
      setRunning(false);
    }
  }

  async function handleSyncTemplates() {
    setSyncing(true);
    try {
      const res = await api<{ mock: boolean; synced: number; message: string; templates?: TemplateRecord[] }>(
        "/api/templates/sync",
        { method: "POST" },
      );
      if (res.templates) setTemplates(res.templates);
      toast(res.message);
      router.refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al sincronizar", "error");
    } finally {
      setSyncing(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === "auto") {
        await api(`/api/automations/${deleteTarget.id}`, { method: "DELETE" });
        toast("Automatización eliminada");
      } else {
        await api(`/api/templates/${deleteTarget.id}`, { method: "DELETE" });
        toast("Plantilla eliminada");
      }
      setDeleteTarget(null);
      await refreshAll();
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo eliminar", "error");
    } finally {
      setDeleting(false);
    }
  }

  function copyText(val: string, label: string) {
    navigator.clipboard?.writeText(val);
    toast(`${label} copiado`);
  }

  const filteredLogs = useMemo(() => {
    if (logFilter === "todos") return logs;
    return logs.filter((l) => l.status === logFilter);
  }, [logs, logFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Automatizaciones"
        description="Flujos automáticos de WhatsApp, historial de envíos y plantillas aprobadas."
        actions={
          <>
            {isAdmin && (
              <Button variant="secondary" onClick={handleRunNow} loading={running}>
                <Play className="h-4 w-4" strokeWidth={1.75} /> Ejecutar ahora
              </Button>
            )}
            {tab === "plantillas" ? (
              <Button
                onClick={() => {
                  setEditingTpl(null);
                  setTplDrawerOpen(true);
                }}
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} /> Nueva plantilla
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setEditingAuto(null);
                  setAutoDrawerOpen(true);
                }}
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} /> Nueva automatización
              </Button>
            )}
          </>
        }
      />

      {/* Tarjeta pequeña: Estado de conexión Meta */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Badge tone={metaStatus.mock ? "warning" : metaStatus.configured ? "success" : "danger"} dot>
              {metaStatus.mock ? "Modo prueba" : metaStatus.configured ? "Producción conectada" : "Sin configurar"}
            </Badge>
            <div className="text-[13px] text-zinc-600">
              Phone ID: <span className="num font-medium text-zinc-900">{metaStatus.phoneNumberIdMasked}</span> · WABA ID:{" "}
              <span className="num font-medium text-zinc-900">{metaStatus.wabaIdMasked}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-zinc-500">
            <div className="flex items-center gap-1.5 rounded-lg bg-zinc-50 px-2.5 py-1">
              <span>Webhook:</span>
              <code className="text-zinc-800">{metaStatus.webhookUrl}</code>
              <button
                type="button"
                onClick={() => copyText(metaStatus.webhookUrl, "URL del webhook")}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700"
                title="Copiar URL"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
            {metaStatus.verifyToken && (
              <div className="flex items-center gap-1.5 rounded-lg bg-zinc-50 px-2.5 py-1">
                <span>Verify token:</span>
                <code className="text-zinc-800">{metaStatus.verifyToken}</code>
                <button
                  type="button"
                  onClick={() => copyText(metaStatus.verifyToken, "Verify token")}
                  className="rounded p-1 text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-700"
                  title="Copiar token"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </Card>

      <div className="border-b border-zinc-100">
        <UnderlineTabs<TabId>
          value={tab}
          onChange={setTab}
          items={[
            { id: "flujos", label: "Flujos", count: automations.length },
            { id: "historial", label: "Historial", count: logs.length },
            { id: "plantillas", label: "Plantillas", count: templates.length },
          ]}
        />
      </div>

      {/* Tab: Flujos */}
      {tab === "flujos" && (
        <div className="space-y-6">
          {automations.length === 0 ? (
            <Card>
              <EmptyState
                icon={<Bot className="h-8 w-8" strokeWidth={1.5} />}
                title="Sin automatizaciones"
                description="Crea tu primer flujo para enviar recordatorios o respuestas automáticas por WhatsApp."
                action={
                  <Button
                    onClick={() => {
                      setEditingAuto(null);
                      setAutoDrawerOpen(true);
                    }}
                  >
                    Nueva automatización
                  </Button>
                }
              />
            </Card>
          ) : (
            GROUPS.map((group) => {
              const items = automations.filter((a) => group.triggers.includes(a.trigger));
              if (items.length === 0) return null;
              return (
                <div key={group.title} className="space-y-2.5">
                  <h2 className="text-[13.5px] font-medium text-zinc-500">{group.title}</h2>
                  <Card padded={false} className="divide-y divide-zinc-100">
                    {items.map((a) => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                        <div className="flex min-w-0 flex-1 items-center gap-4">
                          <Switch checked={a.active} onChange={(v) => toggleActive(a, v)} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-[14px] font-medium text-zinc-900">{a.name}</span>
                              <Badge tone="neutral">{AUTOMATION_TRIGGERS[a.trigger]?.label ?? a.trigger}</Badge>
                            </div>
                            <p className="mt-0.5 truncate text-[13px] text-zinc-500">
                              {summarizeFlow(a, templateMap)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-5">
                          <div className="text-right text-[12.5px]">
                            <div className="num font-medium text-zinc-800">{a.runs} envíos</div>
                            <div className="text-zinc-400">
                              {a.lastRunAt ? `Último: ${relative(a.lastRunAt)}` : "Sin ejecuciones"}
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Editar"
                              onClick={() => {
                                setEditingAuto(a);
                                setAutoDrawerOpen(true);
                              }}
                            >
                              <Edit2 className="h-4 w-4" strokeWidth={1.75} />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              title="Eliminar"
                              onClick={() => setDeleteTarget({ kind: "auto", id: a.id, name: a.name })}
                            >
                              <Trash2 className="h-4 w-4 text-red-600" strokeWidth={1.75} />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </Card>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab: Historial */}
      {tab === "historial" && (
        <Card padded={false}>
          <div className="flex items-center justify-between gap-4 px-5 py-3.5">
            <div className="text-[13.5px] font-medium text-zinc-800">Últimos 100 registros</div>
            <div className="w-44">
              <Select value={logFilter} onChange={(e) => setLogFilter(e.target.value)} className="h-9 text-[13px]">
                <option value="todos">Todos los estados</option>
                <option value="enviado">Enviados</option>
                <option value="fallido">Fallidos</option>
                <option value="omitido">Omitidos</option>
              </Select>
            </div>
          </div>
          <div className="h-px bg-zinc-100" />
          {filteredLogs.length === 0 ? (
            <EmptyState
              title="Sin registros en el historial"
              description="Cuando se ejecuten automatizaciones aparecerán aquí."
            />
          ) : (
            <Table>
              <THead>
                <Th>Automatización</Th>
                <Th>Destino</Th>
                <Th>Estado</Th>
                <Th>Detalle</Th>
                <Th>Fecha</Th>
              </THead>
              <TBody>
                {filteredLogs.map((l) => (
                  <Tr key={l.id}>
                    <Td className="font-medium text-zinc-900">{l.automation.name}</Td>
                    <Td className="num text-zinc-600">{formatTargetKey(l.targetKey)}</Td>
                    <Td>
                      <Badge
                        tone={l.status === "enviado" ? "success" : l.status === "fallido" ? "danger" : "neutral"}
                        dot
                      >
                        {l.status === "enviado" ? "Enviado" : l.status === "fallido" ? "Fallido" : "Omitido"}
                      </Badge>
                    </Td>
                    <Td className="max-w-xs truncate text-zinc-500">{l.detail || "—"}</Td>
                    <Td className="num text-zinc-500">{dateTime(l.createdAt)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {/* Tab: Plantillas */}
      {tab === "plantillas" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[13px] text-zinc-500">
              Deben coincidir exactamente con el nombre e idioma de las plantillas aprobadas en Meta Business Manager.
            </p>
            <Button variant="secondary" size="sm" onClick={handleSyncTemplates} loading={syncing}>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} /> Sincronizar desde Meta
            </Button>
          </div>

          <Card padded={false}>
            {templates.length === 0 ? (
              <EmptyState
                title="Sin plantillas registradas"
                description="Crea una plantilla local o sincroniza desde Meta Business Manager."
              />
            ) : (
              <Table>
                <THead>
                  <Th>Nombre</Th>
                  <Th>Categoría</Th>
                  <Th>Idioma</Th>
                  <Th>Estado</Th>
                  <Th>Cuerpo</Th>
                  <Th className="text-right">Acciones</Th>
                </THead>
                <TBody>
                  {templates.map((t) => (
                    <Tr key={t.id}>
                      <Td className="font-medium text-zinc-900">{t.name}</Td>
                      <Td className="text-zinc-600">{t.category}</Td>
                      <Td className="text-zinc-600">{t.language}</Td>
                      <Td>
                        <Badge
                          tone={
                            t.status === "aprobada" ? "success" : t.status === "pendiente" ? "warning" : "danger"
                          }
                          dot
                        >
                          {t.status === "aprobada" ? "Aprobada" : t.status === "pendiente" ? "Pendiente" : "Rechazada"}
                        </Badge>
                      </Td>
                      <Td className="max-w-md truncate text-zinc-600" title={t.body}>
                        {t.body}
                      </Td>
                      <Td className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Editar"
                            onClick={() => {
                              setEditingTpl(t);
                              setTplDrawerOpen(true);
                            }}
                          >
                            <Edit2 className="h-4 w-4" strokeWidth={1.75} />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            title="Eliminar"
                            onClick={() => setDeleteTarget({ kind: "tpl", id: t.id, name: t.name })}
                          >
                            <Trash2 className="h-4 w-4 text-red-600" strokeWidth={1.75} />
                          </Button>
                        </div>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      )}

      {/* Drawers */}
      <AutomationDrawer
        open={autoDrawerOpen}
        onClose={() => setAutoDrawerOpen(false)}
        automation={editingAuto}
        templates={templates}
        onSaved={refreshAll}
      />

      <TemplateDrawer
        open={tplDrawerOpen}
        onClose={() => setTplDrawerOpen(false)}
        template={editingTpl}
        onSaved={refreshAll}
      />

      {/* Modal confirmar eliminación */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget?.kind === "auto" ? "Eliminar automatización" : "Eliminar plantilla"}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancelar
            </Button>
            <Button variant="danger" onClick={handleDelete} loading={deleting}>
              Eliminar
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-zinc-600">
          ¿Seguro que deseas eliminar <span className="font-medium text-zinc-900">{deleteTarget?.name}</span>? Esta acción no se puede deshacer.
        </p>
      </Modal>

      {/* Modal resumen de ejecución programada */}
      <Modal
        open={Boolean(runSummary)}
        onClose={() => setRunSummary(null)}
        title="Resumen de ejecución"
        description="Resultado de los flujos programados de cobranza."
        footer={<Button onClick={() => setRunSummary(null)}>Listo</Button>}
      >
        {runSummary && runSummary.length === 0 ? (
          <p className="py-2 text-[13.5px] text-zinc-500">
            No hay automatizaciones programadas activas (cuota por vencer / cuota vencida).
          </p>
        ) : (
          <div className="divide-y divide-zinc-100">
            {runSummary?.map((s, idx) => (
              <div key={idx} className="flex items-center justify-between py-2.5 text-[13.5px]">
                <span className="font-medium text-zinc-900">{s.automation}</span>
                <div className="num flex items-center gap-3 text-[12.5px]">
                  <span className="text-emerald-600">{s.sent} enviados</span>
                  <span className="text-zinc-400">{s.skipped} omitidos</span>
                  {s.failed > 0 && <span className="text-red-600">{s.failed} fallidos</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
