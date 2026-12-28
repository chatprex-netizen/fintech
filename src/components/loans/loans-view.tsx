"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Plus, Search } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { FREQUENCIES, LOAN_STATUS, type Tone } from "@/lib/constants";
import { date, fullName, money, percent } from "@/lib/format";
import { annualRate, buildSchedule, effectiveMonthlyRate, isSinglePayment, LENDING_DEFAULTS } from "@/lib/loan";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

export type LoanRow = {
  id: string;
  code: string;
  clientId: string;
  clientName: string;
  clientDni: string;
  principal: number;
  installments: number;
  frequency: string;
  balance: number;
  nextDueDate: string | null;
  nextAmount: number | null;
  status: string;
};

export type SimpleClient = {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  dni: string;
  chargeAdminFee: boolean;
  chargeIgv: boolean;
};

export function LoansView({
  loans,
  total,
  page,
  pageSize,
  statusCounts,
  filters,
  clients,
  defaultMonthlyRate,
  defaultFee = LENDING_DEFAULTS.adminFee,
  defaultIgvRate = LENDING_DEFAULTS.igvRate,
  initialNewOpen,
  initialClientId,
}: {
  loans: LoanRow[];
  total: number;
  page: number;
  pageSize: number;
  statusCounts: Record<string, number>;
  filters: { status: string; q: string };
  clients: SimpleClient[];
  defaultMonthlyRate: number;
  defaultFee?: number;
  defaultIgvRate?: number;
  initialNewOpen: boolean;
  initialClientId: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);

  // Modal nuevo préstamo
  const [newOpen, setNewOpen] = useState(initialNewOpen);
  const [clientSearch, setClientSearch] = useState("");
  const [clientId, setClientId] = useState(initialClientId);
  const initialClient = clients.find((c) => c.id === initialClientId);
  const [principal, setPrincipal] = useState("500");
  const [frequency, setFrequency] = useState<string>("mensual");
  const [temPct, setTemPct] = useState((LENDING_DEFAULTS.monthlyFrenchTem * 100).toFixed(2));
  const [installments, setInstallments] = useState("6");
  const [chargeAdminFee, setChargeAdminFee] = useState(initialClient ? initialClient.chargeAdminFee : true);
  const [fee, setFee] = useState(String(defaultFee));
  const [chargeIgv, setChargeIgv] = useState(initialClient ? initialClient.chargeIgv : true);
  const [igvPct, setIgvPct] = useState(String(Math.round(defaultIgvRate * 100)));
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") params.delete(k);
      else params.set(k, v);
    }
    params.delete("nuevo");
    params.delete("clientId");
    if (patch.page === undefined) params.delete("page");
    startTransition(() => {
      router.push(`/app/prestamos?${params.toString()}`);
    });
  }

  const filteredClients = useMemo(() => {
    const term = clientSearch.trim().toLowerCase();
    if (!term) return clients.slice(0, 40);
    return clients
      .filter(
        (c) =>
          `${c.firstName} ${c.lastName}`.toLowerCase().includes(term) ||
          c.dni.includes(term) ||
          c.code.toLowerCase().includes(term),
      )
      .slice(0, 40);
  }, [clients, clientSearch]);

  const preview = useMemo(() => {
    const p = Math.max(0, Number(principal) || 0);
    const n = isSinglePayment(frequency) ? 1 : Math.max(1, Math.min(60, Math.round(Number(installments) || 1)));
    const r = Math.max(0, (Number(temPct) || 0) / 100);
    const f = chargeAdminFee ? Math.max(0, Number(fee) || 0) : 0;
    const igv = chargeIgv ? Math.max(0, (Number(igvPct) || 0) / 100) : 0;
    const d = startDate ? new Date(`${startDate}T12:00:00`) : new Date();
    if (p <= 0) return { rows: [], tea: 0, total: 0 };
    const rows = buildSchedule({ principal: p, monthlyRate: r, installments: n, frequency, fee: f, igvRate: igv, startDate: d });
    return {
      rows,
      tea: annualRate(r),
      total: rows.reduce((s, row) => s + row.amount, 0),
    };
  }, [principal, installments, temPct, frequency, chargeAdminFee, fee, chargeIgv, igvPct, startDate]);

  async function createLoan(e: React.FormEvent) {
    e.preventDefault();
    if (!clientId) {
      toast("Selecciona un cliente", "error");
      return;
    }
    setSaving(true);
    try {
      const res = await api<{ loan: { id: string } }>("/api/loans", {
        method: "POST",
        json: {
          clientId,
          principal: Number(principal),
          monthlyRate: (Number(temPct) || 0) / 100,
          installments: Number(installments),
          frequency,
          fee: chargeAdminFee ? Math.max(0, Number(fee) || 0) : 0,
          igvRate: chargeIgv ? Math.max(0, (Number(igvPct) || 0) / 100) : 0,
          startDate,
        },
      });
      toast("Préstamo creado");
      setNewOpen(false);
      router.push(`/app/prestamos/${res.loan.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al crear préstamo", "error");
    } finally {
      setSaving(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const allCount = Object.values(statusCounts).reduce((s, n) => s + n, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Préstamos"
        description="Gestión de cartera, desembolsos y cronogramas."
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Nuevo préstamo
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs
          value={filters.status || "todos"}
          onChange={(v) => updateParams({ status: v === "todos" ? null : v })}
          items={[
            { id: "todos", label: "Todos", count: allCount },
            { id: "pendiente", label: "Por desembolsar", count: statusCounts.pendiente ?? 0 },
            { id: "vigente", label: "Vigentes", count: statusCounts.vigente ?? 0 },
            { id: "en_mora", label: "En mora", count: statusCounts.en_mora ?? 0 },
            { id: "pagado", label: "Pagados", count: statusCounts.pagado ?? 0 },
            { id: "anulado", label: "Anulados", count: statusCounts.anulado ?? 0 },
          ]}
        />

        <form
          className="relative w-full sm:w-[280px]"
          onSubmit={(e) => {
            e.preventDefault();
            updateParams({ q: q.trim() || null });
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" strokeWidth={1.75} />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar código, cliente o DNI..."
            className="h-9 bg-white pl-9 text-[13.5px]"
          />
        </form>
      </div>

      <Card padded={false} className={cn(isPending && "opacity-70")}>
        {loans.length === 0 ? (
          <EmptyState title="No hay préstamos en esta vista" description="Crea un nuevo préstamo o ajusta los filtros." />
        ) : (
          <Table>
            <THead>
              <Th>Código</Th>
              <Th>Cliente</Th>
              <Th>Monto</Th>
              <Th>Cuotas</Th>
              <Th>Frecuencia</Th>
              <Th>Saldo</Th>
              <Th>Próxima cuota</Th>
              <Th>Estado</Th>
            </THead>
            <TBody>
              {loans.map((l) => {
                const st = LOAN_STATUS[l.status] ?? { label: l.status, tone: "neutral" as Tone };
                return (
                  <Tr key={l.id} onClick={() => router.push(`/app/prestamos/${l.id}`)}>
                    <Td>
                      <Link href={`/app/prestamos/${l.id}`} className="num font-medium text-zinc-900 hover:text-accent-700" onClick={(e) => e.stopPropagation()}>
                        {l.code}
                      </Link>
                    </Td>
                    <Td>
                      <div className="font-medium text-zinc-900">{l.clientName}</div>
                      <div className="num text-[12px] text-zinc-400">{l.clientDni}</div>
                    </Td>
                    <Td className="num">{money(l.principal)}</Td>
                    <Td className="num">{l.installments}</Td>
                    <Td className="text-zinc-500">{FREQUENCIES[l.frequency]?.label ?? l.frequency}</Td>
                    <Td className="num font-medium">{money(l.balance)}</Td>
                    <Td>
                      {l.nextDueDate ? (
                        <div>
                          <div className="num text-zinc-800">{money(l.nextAmount)}</div>
                          <div className="text-[12px] text-zinc-400">{date(l.nextDueDate)}</div>
                        </div>
                      ) : (
                        <span className="text-zinc-400">—</span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={st.tone} dot>
                        {st.label}
                      </Badge>
                    </Td>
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
            Página {page} de {totalPages} · {total} préstamos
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

      {/* Modal Nuevo Préstamo con vista previa */}
      <Modal
        open={newOpen}
        onClose={() => setNewOpen(false)}
        title="Nuevo préstamo"
        description="Configura las condiciones y revisa el cronograma antes de emitir."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setNewOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="new-loan-form" loading={saving}>
              Crear préstamo
            </Button>
          </>
        }
      >
        <form id="new-loan-form" onSubmit={createLoan} className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Buscar cliente" className="sm:col-span-2">
              <div className="space-y-2">
                <Input
                  value={clientSearch}
                  onChange={(e) => setClientSearch(e.target.value)}
                  placeholder="Filtrar por nombre, DNI o código..."
                />
                <Select
                  required
                  value={clientId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setClientId(id);
                    const sel = clients.find((c) => c.id === id);
                    if (sel) {
                      setChargeAdminFee(sel.chargeAdminFee);
                      setChargeIgv(sel.chargeIgv);
                    }
                  }}
                >
                  <option value="">Selecciona un cliente...</option>
                  {filteredClients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {fullName(c)} · {c.dni} ({c.code})
                    </option>
                  ))}
                </Select>
              </div>
            </Field>

            <Field label="Monto capital (PEN)">
              <Input
                required
                type="number"
                min={LENDING_DEFAULTS.minAmount}
                max={LENDING_DEFAULTS.maxAmount}
                step="50"
                value={principal}
                onChange={(e) => setPrincipal(e.target.value)}
              />
            </Field>
            <Field
              label={
                frequency === "mensual"
                  ? "Tasa mensual (%)"
                  : isSinglePayment(frequency)
                    ? "Tasa al vencimiento (%)"
                    : "Interés mensual (%)"
              }
              hint={`TEA equivalente: ${percent(preview.tea, 2)}`}
            >
              <Input
                required
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={temPct}
                onChange={(e) => setTemPct(e.target.value)}
              />
            </Field>
            <Field label="Cuotas">
              <Input
                required
                type="number"
                min={1}
                max={60}
                value={isSinglePayment(frequency) ? "1" : installments}
                readOnly={isSinglePayment(frequency)}
                onChange={(e) => setInstallments(e.target.value)}
              />
            </Field>
            <Field label="Modalidad">
              <Select
                value={frequency}
                onChange={(e) => {
                  const next = e.target.value;
                  setFrequency(next);
                  const rate = effectiveMonthlyRate(next, defaultMonthlyRate);
                  setTemPct((rate * 100).toFixed(2));
                  if (isSinglePayment(next)) setInstallments("1");
                }}
              >
                {Object.entries(FREQUENCIES)
                  .filter(([k]) => k !== "unico")
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
              </Select>
            </Field>
            <div className="space-y-2 rounded-xl bg-zinc-50 p-3">
              <Checkbox
                checked={chargeAdminFee}
                onChange={setChargeAdminFee}
                label="Cobrar gastos administrativos"
              />
              {chargeAdminFee && (
                <Field label="Monto gastos adm. (PEN)">
                  <Input type="number" min={0} step="1" value={fee} onChange={(e) => setFee(e.target.value)} className="bg-white" />
                </Field>
              )}
            </div>
            <div className="space-y-2 rounded-xl bg-zinc-50 p-3">
              <Checkbox
                checked={chargeIgv}
                onChange={setChargeIgv}
                label="Cobrar IGV"
              />
              {chargeIgv && (
                <Field label="Porcentaje IGV (%)">
                  <Input type="number" min={0} max={100} step="0.5" value={igvPct} onChange={(e) => setIgvPct(e.target.value)} className="bg-white" />
                </Field>
              )}
            </div>
            <Field label="Fecha de inicio" className="sm:col-span-2">
              <Input required type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
          </div>

          {/* Vista previa cronograma */}
          {preview.rows.length > 0 && (
            <div className="space-y-2 rounded-xl bg-zinc-50 p-4">
              <div className="flex items-center justify-between text-[13px]">
                <span className="font-medium text-zinc-800">Vista previa del cronograma</span>
                <span className="num text-zinc-600">
                  Total a pagar: <strong className="text-zinc-900">{money(preview.total)}</strong>
                </span>
              </div>
              <div className="max-h-[210px] overflow-y-auto rounded-lg bg-white">
                <Table>
                  <THead>
                    <Th>#</Th>
                    <Th>Vencimiento</Th>
                    <Th>Capital</Th>
                    <Th>Interés</Th>
                    <Th>Gastos + IGV</Th>
                    <Th>Cuota</Th>
                    <Th>Saldo</Th>
                  </THead>
                  <TBody>
                    {preview.rows.map((r) => (
                      <Tr key={r.number}>
                        <Td className="num text-zinc-500">{r.number}</Td>
                        <Td className="text-zinc-600">{date(r.dueDate)}</Td>
                        <Td className="num">{money(r.principal)}</Td>
                        <Td className="num">{money(r.interest)}</Td>
                        <Td className="num text-zinc-500">{money(r.extra)}</Td>
                        <Td className="num font-medium">{money(r.amount)}</Td>
                        <Td className="num text-zinc-500">{money(r.balance)}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </div>
            </div>
          )}
        </form>
      </Modal>
    </div>
  );
}
