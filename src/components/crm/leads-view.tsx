"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { FileText, Kanban, List, Plus, Search, ShieldCheck } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { EMPLOYMENT, LEAD_SOURCES, LEAD_STAGES, PURPOSES, stageLabel, stageTone } from "@/lib/constants";
import { fullName, money, moneyShort, phone as formatPhone, relative } from "@/lib/format";
import { scoreTone } from "@/lib/scoring";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Card, Dot, EmptyState, PageHeader } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import type { SimpleUser } from "./activity-tasks";

export type LeadRow = {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  dni: string;
  phone: string;
  phoneVerified: boolean;
  amount: number;
  installments: number;
  stage: string;
  score: number | null;
  source: string;
  createdAt: string;
  ownerId: string | null;
  owner: { id: string; name: string } | null;
  documentsCount: number;
};

export function LeadsView({
  leads,
  pipelineLeads,
  total,
  page,
  pageSize,
  vista,
  filters,
  users,
  userRole,
}: {
  leads: LeadRow[];
  pipelineLeads: LeadRow[];
  total: number;
  page: number;
  pageSize: number;
  vista: "pipeline" | "lista";
  filters: {
    q: string;
    stage: string;
    ownerId: string;
    source: string;
    from: string;
    to: string;
    sort: string;
  };
  users: SimpleUser[];
  userRole: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const [q, setQ] = useState(filters.q);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);

  // Selección múltiple en vista lista
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkOwner, setBulkOwner] = useState("");
  const [bulkStage, setBulkStage] = useState("");
  const [bulkLoading, setBulkLoading] = useState(false);

  // Modal nuevo lead
  const [newOpen, setNewOpen] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    dni: "",
    phone: "",
    email: "",
    amount: "2000",
    installments: "6",
    purpose: "negocio",
    monthlyIncome: "",
    employment: "dependiente",
    address: "",
    district: "",
    workplace: "",
    workAddress: "",
    workPhone: "",
    ownerId: "",
  });

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") params.delete(k);
      else params.set(k, v);
    }
    if (patch.page === undefined && Object.keys(patch).some((k) => k !== "vista" && k !== "page")) {
      params.delete("page");
    }
    startTransition(() => {
      router.push(`/app/leads?${params.toString()}`);
    });
  }

  function setVista(next: "pipeline" | "lista") {
    updateParams({ vista: next === "pipeline" ? null : "lista" });
  }

  async function handleDrop(targetStage: string) {
    setDragOverStage(null);
    if (!dragId) return;
    const item = pipelineLeads.find((l) => l.id === dragId);
    setDragId(null);
    if (!item || item.stage === targetStage) return;

    if (targetStage === "rechazado") {
      toast("Para rechazar un lead, abre su ficha e indica el motivo", "error");
      router.push(`/app/leads/${item.id}`);
      return;
    }

    try {
      await api(`/api/leads/${item.id}`, {
        method: "PATCH",
        json: { stage: targetStage },
      });
      toast(`Movido a ${stageLabel(targetStage)}`);
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo mover el lead", "error");
    }
  }

  async function runBulk(action: "assign" | "stage") {
    if (selected.length === 0) return;
    if (action === "stage" && !bulkStage) return;
    setBulkLoading(true);
    try {
      await api("/api/leads/bulk", {
        method: "POST",
        json: {
          ids: selected,
          action,
          ownerId: action === "assign" ? bulkOwner || null : undefined,
          stage: action === "stage" ? bulkStage : undefined,
        },
      });
      toast(`${selected.length} leads actualizados`);
      setSelected([]);
      setBulkOwner("");
      setBulkStage("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error en acción masiva", "error");
    } finally {
      setBulkLoading(false);
    }
  }

  async function createLead(e: React.FormEvent) {
    e.preventDefault();
    setSavingNew(true);
    try {
      const res = await api<{ lead: { id: string } }>("/api/leads", {
        method: "POST",
        json: {
          firstName: form.firstName,
          lastName: form.lastName,
          dni: form.dni,
          phone: form.phone,
          email: form.email || undefined,
          amount: Number(form.amount),
          installments: Number(form.installments),
          purpose: form.purpose || undefined,
          monthlyIncome: form.monthlyIncome ? Number(form.monthlyIncome) : undefined,
          employment: form.employment || undefined,
          address: form.address || undefined,
          district: form.district || undefined,
          workplace: form.workplace || undefined,
          workAddress: form.workAddress || undefined,
          workPhone: form.workPhone || undefined,
          ownerId: form.ownerId || undefined,
          source: "manual",
        },
      });
      toast("Lead registrado");
      setNewOpen(false);
      router.push(`/app/leads/${res.lead.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al crear lead", "error");
    } finally {
      setSavingNew(false);
    }
  }

  const allSelected = leads.length > 0 && leads.every((l) => selected.includes(l.id));
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const canApproveReject = userRole === "analista" || userRole === "admin";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leads"
        description="Solicitudes de crédito entrantes y seguimiento comercial."
        actions={
          <>
            <Tabs
              value={vista}
              onChange={setVista}
              items={[
                {
                  id: "pipeline",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <Kanban className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Pipeline
                    </span>
                  ),
                },
                {
                  id: "lista",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      <List className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Lista
                    </span>
                  ),
                },
              ]}
            />
            <Button onClick={() => setNewOpen(true)}>
              <Plus className="h-4 w-4" strokeWidth={1.75} />
              Nuevo lead
            </Button>
          </>
        }
      />

      {/* Barra de filtros */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <form
            className="relative min-w-[220px] flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              updateParams({ q: q.trim() || null });
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" strokeWidth={1.75} />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nombre, DNI, teléfono o código..."
              className="h-9 pl-9 text-[13.5px]"
            />
          </form>

          {vista === "lista" && (
            <Select
              value={filters.stage}
              onChange={(e) => updateParams({ stage: e.target.value || null })}
              className="h-9 w-[160px] text-[13.5px]"
            >
              <option value="">Todas las etapas</option>
              {LEAD_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          )}

          <Select
            value={filters.ownerId}
            onChange={(e) => updateParams({ ownerId: e.target.value || null })}
            className="h-9 w-[170px] text-[13.5px]"
          >
            <option value="">Todos los responsables</option>
            <option value="unassigned">Sin asignar</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>

          <Select
            value={filters.source}
            onChange={(e) => updateParams({ source: e.target.value || null })}
            className="h-9 w-[150px] text-[13.5px]"
          >
            <option value="">Todas las fuentes</option>
            {Object.entries(LEAD_SOURCES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>

          <Input
            type="date"
            value={filters.from}
            onChange={(e) => updateParams({ from: e.target.value || null })}
            className="h-9 !w-[142px] shrink-0 text-[13px]"
            title="Desde"
          />
          <Input
            type="date"
            value={filters.to}
            onChange={(e) => updateParams({ to: e.target.value || null })}
            className="h-9 !w-[142px] shrink-0 text-[13px]"
            title="Hasta"
          />

          {vista === "lista" && (
            <Select
              value={filters.sort}
              onChange={(e) => updateParams({ sort: e.target.value || null })}
              className="h-9 w-[150px] text-[13.5px]"
            >
              <option value="recent">Más recientes</option>
              <option value="oldest">Más antiguos</option>
              <option value="amount_desc">Mayor monto</option>
              <option value="amount_asc">Menor monto</option>
              <option value="score_desc">Mayor score</option>
            </Select>
          )}
        </div>
      </Card>

      {/* Vista Pipeline (solo etapas activas; rechazados y convertidos se consultan en Lista) */}
      {vista === "pipeline" ? (
        <div className={cn("grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4", isPending && "opacity-70")}>
          {LEAD_STAGES.filter((st) => st.id !== "rechazado" && st.id !== "convertido").map((st) => {
            const col = pipelineLeads.filter((l) => l.stage === st.id);
            const sum = col.reduce((s, l) => s + l.amount, 0);
            const isOver = dragOverStage === st.id;
            return (
              <div
                key={st.id}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStage !== st.id) setDragOverStage(st.id);
                }}
                onDragLeave={() => {
                  if (dragOverStage === st.id) setDragOverStage(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDrop(st.id);
                }}
                className={cn(
                  "flex min-h-[420px] flex-col rounded-xl bg-zinc-100/70 p-2.5 transition-colors",
                  isOver && "bg-accent-50/70",
                )}
              >
                <div className="mb-2.5 flex items-center justify-between px-1">
                  <div className="flex items-center gap-1.5">
                    <Dot tone={st.tone} />
                    <span className="text-[13px] font-medium text-zinc-800">{st.label}</span>
                    <span className="num text-[12px] text-zinc-400">{col.length}</span>
                  </div>
                  <span className="num text-[12px] text-zinc-500">{moneyShort(sum)}</span>
                </div>

                <div className="flex-1 space-y-2">
                  {col.map((l) => (
                    <div
                      key={l.id}
                      draggable
                      onDragStart={() => setDragId(l.id)}
                      onDragEnd={() => {
                        setDragId(null);
                        setDragOverStage(null);
                      }}
                      className={cn(
                        "surface cursor-grab p-3 transition-opacity active:cursor-grabbing",
                        dragId === l.id && "opacity-50",
                      )}
                    >
                      <Link href={`/app/leads/${l.id}`} className="block space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="truncate text-[13.5px] font-medium text-zinc-900 hover:text-accent-700">
                            {fullName(l)}
                          </span>
                          {l.owner && <Avatar name={l.owner.name} size={22} />}
                        </div>
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="num font-medium text-zinc-800">{money(l.amount)}</span>
                          <span className="num inline-flex items-center gap-1 text-[12px] text-zinc-600">
                            <Dot tone={scoreTone(l.score)} />
                            {l.score ?? "—"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11.5px] text-zinc-400">
                          <span>{relative(l.createdAt)}</span>
                          <span className="flex items-center gap-1.5">
                            {l.phoneVerified && <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" strokeWidth={1.75} />}
                            {l.documentsCount > 0 && <FileText className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.75} />}
                          </span>
                        </div>
                      </Link>
                    </div>
                  ))}
                  {col.length === 0 && (
                    <div className="py-10 text-center text-[12px] text-zinc-400">Sin leads</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Vista Lista */
        <div className="space-y-3">
          {selected.length > 0 && (
            <Card className="flex flex-wrap items-center justify-between gap-3 bg-accent-50/70 p-3">
              <span className="text-[13px] font-medium text-zinc-800">
                {selected.length} seleccionado(s)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={bulkOwner}
                  onChange={(e) => setBulkOwner(e.target.value)}
                  className="h-8 w-[170px] bg-white text-[13px]"
                >
                  <option value="">Asignar responsable...</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
                <Button size="sm" variant="secondary" loading={bulkLoading} disabled={!bulkOwner} onClick={() => runBulk("assign")}>
                  Asignar
                </Button>

                <Select
                  value={bulkStage}
                  onChange={(e) => setBulkStage(e.target.value)}
                  className="h-8 w-[160px] bg-white text-[13px]"
                >
                  <option value="">Cambiar etapa...</option>
                  {LEAD_STAGES.filter((s) => (canApproveReject ? true : s.id !== "aprobado" && s.id !== "rechazado")).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </Select>
                <Button size="sm" variant="secondary" loading={bulkLoading} disabled={!bulkStage} onClick={() => runBulk("stage")}>
                  Aplicar etapa
                </Button>
              </div>
            </Card>
          )}

          <Card padded={false}>
            {leads.length === 0 ? (
              <EmptyState title="No hay leads que coincidan" description="Ajusta los filtros o registra un nuevo lead manualmente." />
            ) : (
              <Table>
                <THead>
                  <Th className="w-10">
                    <Checkbox
                      checked={allSelected}
                      onChange={(v) => setSelected(v ? leads.map((l) => l.id) : [])}
                      label=""
                    />
                  </Th>
                  <Th>Lead</Th>
                  <Th>DNI / Teléfono</Th>
                  <Th>Monto</Th>
                  <Th>Score</Th>
                  <Th>Etapa</Th>
                  <Th>Fuente</Th>
                  <Th>Responsable</Th>
                  <Th>Creado</Th>
                </THead>
                <TBody>
                  {leads.map((l) => {
                    const checked = selected.includes(l.id);
                    return (
                      <Tr key={l.id}>
                        <Td>
                          <Checkbox
                            checked={checked}
                            onChange={(v) =>
                              setSelected((prev) => (v ? [...prev, l.id] : prev.filter((id) => id !== l.id)))
                            }
                            label=""
                          />
                        </Td>
                        <Td>
                          <Link href={`/app/leads/${l.id}`} className="block">
                            <div className="font-medium text-zinc-900 hover:text-accent-700">{fullName(l)}</div>
                            <div className="num text-[12px] text-zinc-400">{l.code}</div>
                          </Link>
                        </Td>
                        <Td>
                          <div className="num text-zinc-800">{l.dni}</div>
                          <div className="num flex items-center gap-1 text-[12px] text-zinc-400">
                            {formatPhone(l.phone)}
                            {l.phoneVerified && <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" strokeWidth={1.75} />}
                          </div>
                        </Td>
                        <Td>
                          <div className="num font-medium text-zinc-900">{money(l.amount)}</div>
                          <div className="num text-[12px] text-zinc-400">{l.installments} cuotas</div>
                        </Td>
                        <Td>
                          <span className="num inline-flex items-center gap-1.5 text-[13px]">
                            <Dot tone={scoreTone(l.score)} />
                            {l.score ?? "—"}
                          </span>
                        </Td>
                        <Td>
                          <Badge tone={stageTone(l.stage)} dot>
                            {stageLabel(l.stage)}
                          </Badge>
                        </Td>
                        <Td className="text-zinc-500">{LEAD_SOURCES[l.source] ?? l.source}</Td>
                        <Td>
                          {l.owner ? (
                            <span className="inline-flex items-center gap-2">
                              <Avatar name={l.owner.name} size={22} />
                              <span className="text-zinc-700">{l.owner.name}</span>
                            </span>
                          ) : (
                            <span className="text-zinc-400">Sin asignar</span>
                          )}
                        </Td>
                        <Td className="text-zinc-500">{relative(l.createdAt)}</Td>
                      </Tr>
                    );
                  })}
                </TBody>
              </Table>
            )}
          </Card>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-[13px] text-zinc-500">
              <span className="num">
                Página {page} de {totalPages} · {total} registros
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => updateParams({ page: String(page - 1) })}>
                  Anterior
                </Button>
                <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}>
                  Siguiente
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Nuevo Lead */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Registrar nuevo lead"
        description="Ingreso manual de solicitud al pipeline."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="new-lead-form" loading={savingNew}>
              Guardar lead
            </Button>
          </>
        }
      >
        <form id="new-lead-form" onSubmit={createLead} className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <Field label="Nombres">
            <Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
          </Field>
          <Field label="Apellidos">
            <Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
          </Field>
          <Field label="DNI (8 dígitos)">
            <Input required maxLength={8} value={form.dni} onChange={(e) => setForm({ ...form, dni: e.target.value })} />
          </Field>
          <Field label="Celular">
            <Input required placeholder="987654321" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Correo electrónico" className="sm:col-span-2">
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Monto solicitado (PEN)">
            <Input required type="number" min={100} step="50" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </Field>
          <Field label="Cuotas">
            <Input required type="number" min={1} max={48} value={form.installments} onChange={(e) => setForm({ ...form, installments: e.target.value })} />
          </Field>
          <Field label="Destino del préstamo">
            <Select value={form.purpose} onChange={(e) => setForm({ ...form, purpose: e.target.value })}>
              {Object.entries(PURPOSES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Situación laboral">
            <Select value={form.employment} onChange={(e) => setForm({ ...form, employment: e.target.value })}>
              {Object.entries(EMPLOYMENT).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Ingreso mensual (PEN)">
            <Input type="number" min={0} value={form.monthlyIncome} onChange={(e) => setForm({ ...form, monthlyIncome: e.target.value })} />
          </Field>
          <Field label="Dirección de domicilio">
            <Input placeholder="Av. / Jr. / Calle y N°" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          </Field>
          <Field label="Distrito / Ciudad">
            <Input placeholder="Ej. Lima / Miraflores" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
          </Field>
          <Field label="Empresa o nombre del negocio">
            <Input placeholder="Empresa o negocio" value={form.workplace} onChange={(e) => setForm({ ...form, workplace: e.target.value })} />
          </Field>
          <Field label="Dirección laboral / negocio">
            <Input placeholder="Dirección del trabajo o negocio" value={form.workAddress} onChange={(e) => setForm({ ...form, workAddress: e.target.value })} />
          </Field>
          <Field label="Teléfono laboral">
            <Input placeholder="01 445 8899 / 987654321" value={form.workPhone} onChange={(e) => setForm({ ...form, workPhone: e.target.value })} />
          </Field>
          <Field label="Responsable">
            <Select value={form.ownerId} onChange={(e) => setForm({ ...form, ownerId: e.target.value })}>
              <option value="">Asignarme a mí</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
        </form>
      </Modal>
    </div>
  );
}
