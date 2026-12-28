"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Coins, MessageCircle, Phone } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import {
  COLLECTION_ACTION_TYPES,
  COLLECTION_RESULTS,
  DELINQUENCY_BUCKETS,
  type Tone,
} from "@/lib/constants";
import { date, dateTime, money, percent, phone as formatPhone } from "@/lib/format";
import { can } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Drawer } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, Divider, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import type { SimpleUser } from "@/components/crm/activity-tasks";
import { PaymentModal } from "@/components/loans/payment-modal";

export type OverdueCase = {
  loanId: string;
  loanCode: string;
  clientId: string;
  clientName: string;
  clientDni: string;
  clientPhone: string;
  ownerId: string | null;
  ownerName: string | null;
  daysPastDue: number;
  bucketId: string;
  overdueAmount: number;
  balance: number;
  overdueInstallments: {
    id: string;
    number: number;
    dueDate: string;
    amount: number;
    lateFee: number;
    paidAmount: number;
  }[];
  lastAction: {
    type: string;
    result: string | null;
    createdAt: string;
  } | null;
  activePromise: {
    promiseDate: string;
    promiseAmount: number;
  } | null;
  actions: {
    id: string;
    type: string;
    result: string | null;
    promiseDate: string | null;
    promiseAmount: number | null;
    promiseStatus: string | null;
    note: string | null;
    createdAt: string;
    userName: string | null;
  }[];
};

export type PromiseRow = {
  id: string;
  loanId: string;
  loanCode: string;
  clientId: string;
  clientName: string;
  promiseDate: string;
  promiseAmount: number;
  promiseStatus: string;
  userName: string | null;
};

export type UpcomingInstallmentRow = {
  id: string;
  loanId: string;
  loanCode: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  number: number;
  dueDate: string;
  amountDue: number;
};

export function CollectionsView({
  kpis,
  buckets,
  cases,
  promises,
  upcoming,
  users,
  filters,
  userRole,
}: {
  kpis: {
    overduePortfolio: number;
    moraRate: number;
    promisesToday: number;
    recoveredMonth: number;
  };
  buckets: { id: string; label: string; count: number; amount: number }[];
  cases: OverdueCase[];
  promises: PromiseRow[];
  upcoming: UpcomingInstallmentRow[];
  users: SimpleUser[];
  filters: { bucket: string; ownerId: string };
  userRole: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const [tab, setTab] = useState<"cola" | "promesas" | "proximos">("cola");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedCase = cases.find((c) => c.loanId === selectedId) ?? null;

  // Formulario gestión en Drawer
  const [actionType, setActionType] = useState("llamada");
  const [actionResult, setActionResult] = useState("contactado");
  const [promiseDate, setPromiseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [promiseAmount, setPromiseAmount] = useState("");
  const [note, setNote] = useState("");
  const [savingAction, setSavingAction] = useState(false);
  const [reminding, setReminding] = useState(false);
  const [payOpen, setPayOpen] = useState(false);

  const canCollect = can(userRole, "collections:manage");
  const maxBucketAmount = Math.max(1, ...buckets.map((b) => b.amount));

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") params.delete(k);
      else params.set(k, v);
    }
    startTransition(() => {
      router.push(`/app/cobranzas?${params.toString()}`);
    });
  }

  async function submitAction(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCase) return;
    setSavingAction(true);
    try {
      await api("/api/collections/actions", {
        method: "POST",
        json: {
          loanId: selectedCase.loanId,
          clientId: selectedCase.clientId,
          type: actionType,
          result: actionResult,
          promiseDate: actionResult === "promesa" ? promiseDate : null,
          promiseAmount: actionResult === "promesa" ? Number(promiseAmount) || selectedCase.overdueAmount : null,
          note: note.trim() || null,
        },
      });
      toast("Gestión registrada");
      setNote("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al registrar gestión", "error");
    } finally {
      setSavingAction(false);
    }
  }

  async function sendWhatsappReminder() {
    if (!selectedCase) return;
    setReminding(true);
    try {
      const res = await api<{ ok: boolean; error?: string }>("/api/collections/remind", {
        method: "POST",
        json: { loanId: selectedCase.loanId },
      });
      if (res.ok) toast("Recordatorio enviado por WhatsApp");
      else toast(res.error ?? "No se pudo enviar el recordatorio", "error");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al enviar recordatorio", "error");
    } finally {
      setReminding(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cobranzas"
        description="Cola de mora priorizada, promesas de pago y vencimientos próximos."
      />

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Cartera vencida" value={money(kpis.overduePortfolio)} />
        <Stat label="% de mora" value={percent(kpis.moraRate, 1)} hint="Sobre saldo activo" />
        <Stat label="Promesas para hoy" value={kpis.promisesToday} />
        <Stat label="Recuperado este mes" value={money(kpis.recoveredMonth)} />
      </div>

      {/* Distribución por tramos */}
      <Card>
        <CardHeader title="Distribución por tramos de mora" description="Exposición vencida según días de atraso." />
        <div className="space-y-3">
          {buckets.map((b) => {
            const width = b.amount > 0 ? Math.max(4, Math.round((b.amount / maxBucketAmount) * 100)) : 0;
            return (
              <div key={b.id} className="grid items-center gap-3 sm:grid-cols-12">
                <div className="text-[13px] text-zinc-600 sm:col-span-3">{b.label}</div>
                <div className="sm:col-span-6">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                    <div className="h-full rounded-full bg-red-500/80" style={{ width: `${width}%` }} />
                  </div>
                </div>
                <div className="num flex justify-end gap-3 text-[13px] sm:col-span-3">
                  <span className="text-zinc-400">{b.count} casos</span>
                  <span className="font-medium text-zinc-800">{money(b.amount)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Tabs + Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={tab}
          onChange={setTab}
          items={[
            { id: "cola", label: "Cola de mora", count: cases.length },
            { id: "promesas", label: "Promesas", count: promises.length },
            { id: "proximos", label: "Próximos vencimientos", count: upcoming.length },
          ]}
        />

        {tab === "cola" && (
          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={filters.bucket}
              onChange={(e) => updateParams({ bucket: e.target.value || null })}
              className="h-9 w-[170px] bg-white text-[13.5px]"
            >
              <option value="">Todos los tramos</option>
              {DELINQUENCY_BUCKETS.filter((b) => b.id !== "al_dia").map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </Select>

            <Select
              value={filters.ownerId}
              onChange={(e) => updateParams({ ownerId: e.target.value || null })}
              className="h-9 w-[170px] bg-white text-[13.5px]"
            >
              <option value="">Todos los gestores</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {/* Tab Cola de mora */}
      {tab === "cola" && (
        <Card padded={false} className={cn(isPending && "opacity-70")}>
          {cases.length === 0 ? (
            <EmptyState title="Sin casos en mora" description="No hay préstamos vencidos con los filtros actuales." />
          ) : (
            <Table>
              <THead>
                <Th>Cliente</Th>
                <Th>Préstamo</Th>
                <Th>Atraso</Th>
                <Th>Vencido</Th>
                <Th>Saldo total</Th>
                <Th>Última gestión</Th>
                <Th>Promesa vigente</Th>
              </THead>
              <TBody>
                {cases.map((c) => (
                  <Tr
                    key={c.loanId}
                    onClick={() => {
                      setSelectedId(c.loanId);
                      setPromiseAmount(c.overdueAmount.toFixed(2));
                    }}
                  >
                    <Td>
                      <div className="font-medium text-zinc-900">{c.clientName}</div>
                      <div className="num text-[12px] text-zinc-400">{formatPhone(c.clientPhone)}</div>
                    </Td>
                    <Td className="num font-medium">{c.loanCode}</Td>
                    <Td>
                      <Badge tone={c.daysPastDue > 30 ? "danger" : "warning"} dot>
                        {c.daysPastDue} días
                      </Badge>
                    </Td>
                    <Td className="num font-medium text-red-600">{money(c.overdueAmount)}</Td>
                    <Td className="num">{money(c.balance)}</Td>
                    <Td className="text-[13px] text-zinc-600">
                      {c.lastAction ? (
                        <div>
                          <span>{COLLECTION_ACTION_TYPES[c.lastAction.type] ?? c.lastAction.type}</span>
                          {c.lastAction.result && (
                            <span className="text-zinc-400"> · {COLLECTION_RESULTS[c.lastAction.result] ?? c.lastAction.result}</span>
                          )}
                          <div className="text-[11.5px] text-zinc-400">{dateTime(c.lastAction.createdAt)}</div>
                        </div>
                      ) : (
                        <span className="text-zinc-400">Sin gestiones</span>
                      )}
                    </Td>
                    <Td>
                      {c.activePromise ? (
                        <div className="text-[13px]">
                          <div className="num font-medium text-zinc-800">{money(c.activePromise.promiseAmount)}</div>
                          <div className="text-[11.5px] text-zinc-400">{date(c.activePromise.promiseDate)}</div>
                        </div>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {/* Tab Promesas */}
      {tab === "promesas" && (
        <Card padded={false}>
          {promises.length === 0 ? (
            <EmptyState title="Sin promesas pendientes" />
          ) : (
            <Table>
              <THead>
                <Th>Cliente</Th>
                <Th>Préstamo</Th>
                <Th>Fecha compromiso</Th>
                <Th>Monto</Th>
                <Th>Estado</Th>
                <Th>Gestor</Th>
              </THead>
              <TBody>
                {promises.map((p) => {
                  const tone: Tone =
                    p.promiseStatus === "cumplida"
                      ? "success"
                      : p.promiseStatus === "incumplida"
                        ? "danger"
                        : "warning";
                  return (
                    <Tr key={p.id}>
                      <Td>
                        <Link href={`/app/clientes/${p.clientId}`} className="font-medium text-zinc-900 hover:text-accent-700">
                          {p.clientName}
                        </Link>
                      </Td>
                      <Td>
                        <Link href={`/app/prestamos/${p.loanId}`} className="num font-medium text-zinc-800 hover:text-accent-700">
                          {p.loanCode}
                        </Link>
                      </Td>
                      <Td className="text-zinc-700">{date(p.promiseDate)}</Td>
                      <Td className="num font-medium">{money(p.promiseAmount)}</Td>
                      <Td>
                        <Badge tone={tone} dot>
                          {p.promiseStatus === "pendiente"
                            ? "Pendiente"
                            : p.promiseStatus === "cumplida"
                              ? "Cumplida"
                              : "Incumplida"}
                        </Badge>
                      </Td>
                      <Td className="text-zinc-500">{p.userName ?? "Sistema"}</Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {/* Tab Próximos vencimientos */}
      {tab === "proximos" && (
        <Card padded={false}>
          {upcoming.length === 0 ? (
            <EmptyState title="Sin vencimientos en los próximos 7 días" />
          ) : (
            <Table>
              <THead>
                <Th>Vencimiento</Th>
                <Th>Cliente</Th>
                <Th>Teléfono</Th>
                <Th>Préstamo</Th>
                <Th>Cuota</Th>
                <Th>Monto</Th>
              </THead>
              <TBody>
                {upcoming.map((u) => (
                  <Tr key={u.id}>
                    <Td className="text-zinc-700">{date(u.dueDate)}</Td>
                    <Td>
                      <Link href={`/app/clientes/${u.clientId}`} className="font-medium text-zinc-900 hover:text-accent-700">
                        {u.clientName}
                      </Link>
                    </Td>
                    <Td className="num text-zinc-500">{formatPhone(u.clientPhone)}</Td>
                    <Td>
                      <Link href={`/app/prestamos/${u.loanId}`} className="num font-medium text-zinc-800 hover:text-accent-700">
                        {u.loanCode}
                      </Link>
                    </Td>
                    <Td className="num text-zinc-500">#{u.number}</Td>
                    <Td className="num font-medium">{money(u.amountDue)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {/* Drawer de caso */}
      <Drawer
        open={Boolean(selectedCase)}
        onClose={() => setSelectedId(null)}
        title={selectedCase ? `${selectedCase.clientName} · ${selectedCase.loanCode}` : ""}
        width={560}
      >
        {selectedCase && (
          <div className="space-y-6">
            {/* Contacto y acciones rápidas */}
            <div className="rounded-xl bg-zinc-50 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="num text-[13.5px] font-medium text-zinc-900">
                    <Phone className="mr-1.5 inline h-3.5 w-3.5 text-zinc-500" />
                    {formatPhone(selectedCase.clientPhone)}
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-zinc-500">
                    DNI <span className="num">{selectedCase.clientDni}</span> ·{" "}
                    <Link href={`/app/clientes/${selectedCase.clientId}`} className="text-accent-600 hover:underline">
                      Ver cliente
                    </Link>{" "}
                    ·{" "}
                    <Link href={`/app/prestamos/${selectedCase.loanId}`} className="text-accent-600 hover:underline">
                      Ver préstamo
                    </Link>
                  </div>
                </div>
                <Badge tone="danger" dot>
                  {selectedCase.daysPastDue} días de atraso
                </Badge>
              </div>

              {canCollect && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button size="sm" onClick={() => setPayOpen(true)}>
                    <Coins className="h-4 w-4" strokeWidth={1.75} />
                    Registrar pago
                  </Button>
                  <Button size="sm" variant="secondary" loading={reminding} onClick={sendWhatsappReminder}>
                    <MessageCircle className="h-4 w-4 text-accent-600" strokeWidth={1.75} />
                    Enviar recordatorio por WhatsApp
                  </Button>
                </div>
              )}
            </div>

            {/* Cuotas vencidas */}
            <div>
              <h3 className="mb-2.5 text-[13.5px] font-medium text-zinc-900">
                Cuotas vencidas ({selectedCase.overdueInstallments.length})
              </h3>
              <div className="divide-y divide-zinc-100 rounded-xl bg-zinc-50 px-4">
                {selectedCase.overdueInstallments.map((inst) => {
                  const owed = Math.max(0, inst.amount + inst.lateFee - inst.paidAmount);
                  return (
                    <div key={inst.id} className="flex items-center justify-between py-2.5 text-[13px]">
                      <div>
                        <span className="num font-medium text-zinc-800">Cuota #{inst.number}</span>
                        <span className="ml-2 text-zinc-500">Venció {date(inst.dueDate)}</span>
                      </div>
                      <div className="text-right">
                        <div className="num font-medium text-red-600">{money(owed)}</div>
                        {inst.lateFee > 0 && (
                          <div className="num text-[11.5px] text-zinc-400">incl. mora {money(inst.lateFee)}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <Divider />

            {/* Formulario Registrar gestión */}
            {canCollect && (
              <form onSubmit={submitAction} className="space-y-3">
                <h3 className="text-[13.5px] font-medium text-zinc-900">Registrar gestión</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Canal">
                    <Select value={actionType} onChange={(e) => setActionType(e.target.value)}>
                      {Object.entries(COLLECTION_ACTION_TYPES).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Resultado">
                    <Select value={actionResult} onChange={(e) => setActionResult(e.target.value)}>
                      {Object.entries(COLLECTION_RESULTS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                {actionResult === "promesa" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Fecha de promesa">
                      <Input required type="date" value={promiseDate} onChange={(e) => setPromiseDate(e.target.value)} />
                    </Field>
                    <Field label="Monto comprometido (PEN)">
                      <Input
                        required
                        type="number"
                        step="0.01"
                        min="1"
                        value={promiseAmount}
                        onChange={(e) => setPromiseAmount(e.target.value)}
                      />
                    </Field>
                  </div>
                )}

                <Field label="Nota">
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Detalles de la conversación..." />
                </Field>

                <div className="flex justify-end">
                  <Button type="submit" size="sm" loading={savingAction}>
                    Guardar gestión
                  </Button>
                </div>
              </form>
            )}

            <Divider />

            {/* Historial de gestiones */}
            <div>
              <h3 className="mb-3 text-[13.5px] font-medium text-zinc-900">Historial de gestiones</h3>
              {selectedCase.actions.length === 0 ? (
                <p className="text-[13px] text-zinc-500">Sin gestiones previas.</p>
              ) : (
                <div className="space-y-3">
                  {selectedCase.actions.map((a) => (
                    <div key={a.id} className="rounded-xl bg-zinc-50 p-3 text-[13px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-zinc-800">
                          {COLLECTION_ACTION_TYPES[a.type] ?? a.type}
                          {a.result ? ` · ${COLLECTION_RESULTS[a.result] ?? a.result}` : ""}
                        </span>
                        <span className="text-[11.5px] text-zinc-400">{dateTime(a.createdAt)}</span>
                      </div>
                      {a.promiseDate && (
                        <div className="mt-1 text-[12.5px] text-amber-700">
                          Promesa: {money(a.promiseAmount)} para {date(a.promiseDate)} ({a.promiseStatus})
                        </div>
                      )}
                      {a.note && <p className="mt-1 text-zinc-600">{a.note}</p>}
                      <div className="mt-1 text-[11.5px] text-zinc-400">{a.userName ?? "Sistema"}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {selectedCase && (
        <PaymentModal
          open={payOpen}
          onClose={() => setPayOpen(false)}
          loanId={selectedCase.loanId}
          loanCode={selectedCase.loanCode}
          suggestedAmount={selectedCase.overdueAmount}
          nextDueDate={selectedCase.overdueInstallments[0]?.dueDate ?? null}
          nextInstallmentNumber={selectedCase.overdueInstallments[0]?.number ?? null}
        />
      )}
    </div>
  );
}
