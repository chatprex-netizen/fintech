"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Plus } from "lucide-react";
import { api } from "@/lib/api-client";
import { EXPENSE_CATEGORIES, ROLES, type Role } from "@/lib/constants";
import { date, money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { Tabs, UnderlineTabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

export type AccountingData = {
  liquidityTotal: number;
  portfolioBalance: number;
  accounts: { id: string; name: string; bank: string; balance: number }[];
  pnl: {
    collectedTotal: number;
    principalRecovered: number;
    interestAndFees: number;
    operatingExpenses: number;
    provisions: number;
    netProfit: number;
  };
  igv: {
    debit: number;
    credit: number;
    netPayable: number;
  };
  projectedCashflow: {
    next7: number;
    next15: number;
    next30: number;
    pendingExpenses: number;
  };
  totalCapitalContributed: number;
  expenses: {
    id: string;
    category: string;
    supplier: string;
    ruc: string | null;
    documentNumber: string | null;
    description: string;
    subtotal: number;
    igvAmount: number;
    amount: number;
    hasIgvCredit: boolean;
    accountName: string;
    status: string;
    expenseDate: string;
  }[];
  capitalMoves: {
    id: string;
    type: string;
    partnerName: string;
    amount: number;
    accountName: string;
    note: string | null;
    movedAt: string;
  }[];
  commissions: {
    userId: string;
    name: string;
    role: string;
    placed: number;
    recovered: number;
    actions: number;
    estimatedBonus: number;
  }[];
};

export function AccountingView({
  data,
  period,
  canEdit,
}: {
  data: AccountingData;
  period: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const [tab, setTab] = useState<"resultados" | "gastos" | "capital" | "comisiones">("resultados");
  const [busy, setBusy] = useState(false);

  // Modal nuevo gasto
  const [expModal, setExpModal] = useState(false);
  const [expCat, setExpCat] = useState("tecnologia");
  const [expSupplier, setExpSupplier] = useState("");
  const [expRuc, setExpRuc] = useState("");
  const [expDoc, setExpDoc] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expHasIgv, setExpHasIgv] = useState(true);
  const [expStatus, setExpStatus] = useState<"pagado" | "pendiente">("pagado");
  const [expAccId, setExpAccId] = useState(data.accounts[0]?.id ?? "");

  // Modal capital
  const [capModal, setCapModal] = useState(false);
  const [capType, setCapType] = useState<"aporte" | "retiro">("aporte");
  const [capPartner, setCapPartner] = useState("");
  const [capAmount, setCapAmount] = useState("");
  const [capAccId, setCapAccId] = useState(data.accounts[0]?.id ?? "");
  const [capNote, setCapNote] = useState("");

  function changePeriod(p: string) {
    const params = new URLSearchParams(sp.toString());
    params.set("periodo", p);
    router.push(`/app/contabilidad?${params.toString()}`);
  }

  async function createExpense(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/erp/expenses", {
        method: "POST",
        json: {
          category: expCat,
          supplier: expSupplier,
          ruc: expRuc || undefined,
          documentNumber: expDoc || undefined,
          description: expDesc,
          amount: Number(expAmount),
          hasIgvCredit: expHasIgv,
          status: expStatus,
          accountId: expStatus === "pagado" ? expAccId : undefined,
        },
      });
      toast("Gasto registrado");
      setExpModal(false);
      setExpSupplier("");
      setExpRuc("");
      setExpDoc("");
      setExpDesc("");
      setExpAmount("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al registrar gasto", "error");
    } finally {
      setBusy(false);
    }
  }

  async function markExpensePaid(id: string) {
    if (!data.accounts[0]) {
      toast("Crea una cuenta de tesorería primero", "error");
      return;
    }
    setBusy(true);
    try {
      await api("/api/erp/expenses", {
        method: "PATCH",
        json: { id, accountId: data.accounts[0].id },
      });
      toast("Gasto pagado y descontado de tesorería");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al pagar gasto", "error");
    } finally {
      setBusy(false);
    }
  }

  async function createCapital(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/erp/capital", {
        method: "POST",
        json: {
          type: capType,
          partnerName: capPartner,
          amount: Number(capAmount),
          accountId: capAccId,
          note: capNote || undefined,
        },
      });
      toast("Movimiento de capital registrado");
      setCapModal(false);
      setCapPartner("");
      setCapAmount("");
      setCapNote("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al registrar capital", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Contabilidad, Gastos e IGV"
        description="Estado de resultados, liquidación tributaria (SUNAT), flujo proyectado y comisiones."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              value={period}
              onChange={changePeriod}
              items={[
                { id: "mes", label: "Este mes" },
                { id: "anterior", label: "Mes anterior" },
                { id: "trimestre", label: "Últimos 90 d" },
              ]}
            />
            {canEdit && (
              <Button onClick={() => setExpModal(true)}>
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                Registrar gasto
              </Button>
            )}
          </div>
        }
      />

      {/* KPIs principales */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Liquidez en bancos" value={money(data.liquidityTotal)} hint={`Cartera activa: ${money(data.portfolioBalance)}`} />
        <Stat
          label="Utilidad neta del periodo"
          value={money(data.pnl.netProfit)}
          hint="Ingresos − gastos − provisiones"
        />
        <Stat
          label="IGV neto por pagar (SUNAT)"
          value={money(data.igv.netPayable)}
          hint={`Débito ${money(data.igv.debit)} − Crédito ${money(data.igv.credit)}`}
        />
        <Stat label="Capital neto aportado" value={money(data.totalCapitalContributed)} />
      </div>

      <UnderlineTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: "resultados", label: "Resultados, IGV y flujo" },
          { id: "gastos", label: "Gastos y proveedores", count: data.expenses.length },
          { id: "capital", label: "Capital y socios", count: data.capitalMoves.length },
          { id: "comisiones", label: "Comisiones del equipo" },
        ]}
      />

      {tab === "resultados" && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Estado de resultados (P&L)" description="Ingresos netos sin IGV ni capital recuperado" />
            <div className="space-y-3 text-[13.5px]">
              <div className="flex justify-between">
                <span className="text-zinc-500">Total recaudado (pagos verificados)</span>
                <span className="num font-medium text-zinc-900">{money(data.pnl.collectedTotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">(-) Capital recuperado</span>
                <span className="num text-zinc-600">{money(data.pnl.principalRecovered)}</span>
              </div>
              <div className="h-px bg-zinc-100" />
              <div className="flex justify-between font-medium">
                <span className="text-zinc-800">Ingresos por intereses y gastos adm. (sin IGV)</span>
                <span className="num text-emerald-700">{money(data.pnl.interestAndFees)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">(-) Gastos operativos (subtotal)</span>
                <span className="num text-zinc-800">-{money(data.pnl.operatingExpenses)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">(-) Provisiones por mora</span>
                <span className="num text-zinc-800">-{money(data.pnl.provisions)}</span>
              </div>
              <div className="h-px bg-zinc-100" />
              <div className="flex justify-between text-[15px] font-semibold">
                <span className="text-zinc-900">Utilidad neta operativa</span>
                <span className={data.pnl.netProfit >= 0 ? "num text-accent-700" : "num text-red-600"}>
                  {money(data.pnl.netProfit)}
                </span>
              </div>
            </div>
          </Card>

          <div className="space-y-5">
            <Card>
              <CardHeader title="Liquidación mensual de IGV (18 %)" description="Control tributario SUNAT" />
              <div className="space-y-3 text-[13.5px]">
                <div className="flex justify-between">
                  <span className="text-zinc-500">IGV Débito Fiscal (cobrado en cuotas)</span>
                  <span className="num font-medium text-zinc-900">{money(data.igv.debit)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-500">(-) IGV Crédito Fiscal (facturas de gastos)</span>
                  <span className="num text-emerald-700">-{money(data.igv.credit)}</span>
                </div>
                <div className="h-px bg-zinc-100" />
                <div className="flex justify-between text-[15px] font-semibold">
                  <span className="text-zinc-900">
                    {data.igv.netPayable >= 0 ? "IGV neto por pagar" : "Saldo a favor IGV"}
                  </span>
                  <span className="num text-zinc-900">{money(Math.abs(data.igv.netPayable))}</span>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader title="Flujo de caja proyectado" description="Cuotas por vencer vs. gastos pendientes" />
              <div className="grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
                <div className="rounded-xl bg-zinc-50 p-3">
                  <span className="block text-zinc-400">Próx. 7 días</span>
                  <span className="num mt-0.5 block font-semibold text-zinc-900">{money(data.projectedCashflow.next7)}</span>
                </div>
                <div className="rounded-xl bg-zinc-50 p-3">
                  <span className="block text-zinc-400">Próx. 15 días</span>
                  <span className="num mt-0.5 block font-semibold text-zinc-900">{money(data.projectedCashflow.next15)}</span>
                </div>
                <div className="rounded-xl bg-zinc-50 p-3">
                  <span className="block text-zinc-400">Próx. 30 días</span>
                  <span className="num mt-0.5 block font-semibold text-accent-700">{money(data.projectedCashflow.next30)}</span>
                </div>
                <div className="rounded-xl bg-zinc-50 p-3">
                  <span className="block text-zinc-400">Por pagar</span>
                  <span className="num mt-0.5 block font-semibold text-red-600">{money(data.projectedCashflow.pendingExpenses)}</span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "gastos" && (
        <Card padded={false}>
          {data.expenses.length === 0 ? (
            <EmptyState title="Sin gastos en el periodo" description="Registra facturas, servicios o planilla para calcular tu utilidad real y crédito fiscal." />
          ) : (
            <Table>
              <THead>
                <Th>Fecha</Th>
                <Th>Categoría</Th>
                <Th>Proveedor / RUC</Th>
                <Th>Comprobante</Th>
                <Th>Subtotal</Th>
                <Th>IGV</Th>
                <Th>Total</Th>
                <Th>Estado</Th>
                <Th className="text-right">Acción</Th>
              </THead>
              <TBody>
                {data.expenses.map((e) => (
                  <Tr key={e.id}>
                    <Td className="text-zinc-500">{date(e.expenseDate)}</Td>
                    <Td>{EXPENSE_CATEGORIES[e.category] ?? e.category}</Td>
                    <Td>
                      <div className="font-medium text-zinc-900">{e.supplier}</div>
                      <div className="num text-[12px] text-zinc-400">{e.ruc || e.description}</div>
                    </Td>
                    <Td className="num text-zinc-600">{e.documentNumber ?? "—"}</Td>
                    <Td className="num">{money(e.subtotal)}</Td>
                    <Td className="num text-zinc-500">{e.hasIgvCredit ? money(e.igvAmount) : "—"}</Td>
                    <Td className="num font-medium">{money(e.amount)}</Td>
                    <Td>
                      <Badge tone={e.status === "pagado" ? "success" : "warning"} dot>
                        {e.status === "pagado" ? "Pagado" : "Por pagar"}
                      </Badge>
                    </Td>
                    <Td className="text-right">
                      {e.status === "pendiente" && canEdit ? (
                        <Button size="sm" variant="secondary" loading={busy} onClick={() => markExpensePaid(e.id)}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Pagar
                        </Button>
                      ) : (
                        <span className="text-[12.5px] text-zinc-400">{e.accountName}</span>
                      )}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {tab === "capital" && (
        <Card padded={false}>
          <div className="flex items-center justify-between p-5 pb-3">
            <div>
              <h3 className="text-[14.5px] font-medium text-zinc-900">Aportes y retiros de capital</h3>
              <p className="text-[13px] text-zinc-500">Fondeo de socios disponible para colocación.</p>
            </div>
            {canEdit && (
              <Button size="sm" onClick={() => setCapModal(true)} disabled={data.accounts.length === 0}>
                <Plus className="h-3.5 w-3.5" />
                Nuevo movimiento
              </Button>
            )}
          </div>
          {data.capitalMoves.length === 0 ? (
            <EmptyState title="Sin aportes registrados" description="Registra el capital inicial de socios para controlar el retorno." />
          ) : (
            <Table>
              <THead>
                <Th>Fecha</Th>
                <Th>Tipo</Th>
                <Th>Socio / Fondeador</Th>
                <Th>Cuenta</Th>
                <Th>Nota</Th>
                <Th className="text-right">Monto</Th>
              </THead>
              <TBody>
                {data.capitalMoves.map((m) => (
                  <Tr key={m.id}>
                    <Td className="text-zinc-500">{date(m.movedAt)}</Td>
                    <Td>
                      <Badge tone={m.type === "aporte" ? "success" : "warning"}>
                        {m.type === "aporte" ? "Aporte" : "Retiro"}
                      </Badge>
                    </Td>
                    <Td className="font-medium text-zinc-900">{m.partnerName}</Td>
                    <Td className="text-zinc-600">{m.accountName}</Td>
                    <Td className="text-zinc-500">{m.note ?? "—"}</Td>
                    <Td className="num text-right font-medium">
                      {m.type === "aporte" ? "+" : "-"}
                      {money(m.amount)}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {tab === "comisiones" && (
        <Card padded={false}>
          <div className="p-5 pb-3">
            <h3 className="text-[14.5px] font-medium text-zinc-900">Comisiones y metas del periodo</h3>
            <p className="text-[13px] text-zinc-500">
              Referencia automática: 2 % por colocación sana (Analistas) y 2.5 % por recuperación (Cobranzas).
            </p>
          </div>
          <Table>
            <THead>
              <Th>Colaborador</Th>
              <Th>Rol</Th>
              <Th>Colocado sano</Th>
              <Th>Recuperado</Th>
              <Th>Gestiones</Th>
              <Th className="text-right">Bono estimado</Th>
            </THead>
            <TBody>
              {data.commissions.map((c) => (
                <Tr key={c.userId}>
                  <Td className="font-medium text-zinc-900">{c.name}</Td>
                  <Td className="text-zinc-500">{ROLES[c.role as Role] ?? c.role}</Td>
                  <Td className="num">{money(c.placed)}</Td>
                  <Td className="num">{money(c.recovered)}</Td>
                  <Td className="num">{c.actions}</Td>
                  <Td className="num text-right font-semibold text-accent-700">{money(c.estimatedBonus)}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </Card>
      )}

      {/* Modal nuevo gasto */}
      <Modal
        open={expModal}
        onClose={() => setExpModal(false)}
        title="Registrar gasto operativo"
        footer={
          <>
            <Button variant="ghost" onClick={() => setExpModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="new-exp-form" loading={busy}>
              Guardar gasto
            </Button>
          </>
        }
      >
        <form id="new-exp-form" onSubmit={createExpense} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Categoría">
              <Select value={expCat} onChange={(e) => setExpCat(e.target.value)}>
                {Object.entries(EXPENSE_CATEGORIES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Monto total (S/)">
              <Input required type="number" step="0.01" min="0.01" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} />
            </Field>
            <Field label="Proveedor">
              <Input required placeholder="Ej. Meta / AWS / Estudio Contable" value={expSupplier} onChange={(e) => setExpSupplier(e.target.value)} />
            </Field>
            <Field label="RUC (opcional)">
              <Input value={expRuc} onChange={(e) => setExpRuc(e.target.value)} />
            </Field>
            <Field label="N.º Factura / Recibo">
              <Input placeholder="Ej. F001-00421" value={expDoc} onChange={(e) => setExpDoc(e.target.value)} />
            </Field>
            <Field label="Estado">
              <Select value={expStatus} onChange={(e) => setExpStatus(e.target.value as "pagado" | "pendiente")}>
                <option value="pagado">Pagado</option>
                <option value="pendiente">Por pagar</option>
              </Select>
            </Field>
          </div>
          {expStatus === "pagado" && data.accounts.length > 0 && (
            <Field label="Cuenta de pago">
              <Select value={expAccId} onChange={(e) => setExpAccId(e.target.value)}>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({money(a.balance)})
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Descripción">
            <Input required value={expDesc} onChange={(e) => setExpDesc(e.target.value)} placeholder="Ej. Campaña de leads diciembre…" />
          </Field>
          <Checkbox
            checked={expHasIgv}
            onChange={setExpHasIgv}
            label="Tiene factura con IGV (18 % crédito fiscal)"
          />
        </form>
      </Modal>

      {/* Modal aporte/retiro de capital */}
      <Modal
        open={capModal}
        onClose={() => setCapModal(false)}
        title="Movimiento de capital"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCapModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="new-cap-form" loading={busy}>
              Confirmar
            </Button>
          </>
        }
      >
        <form id="new-cap-form" onSubmit={createCapital} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo">
              <Select value={capType} onChange={(e) => setCapType(e.target.value as "aporte" | "retiro")}>
                <option value="aporte">Aporte de capital (+)</option>
                <option value="retiro">Retiro de capital (-)</option>
              </Select>
            </Field>
            <Field label="Cuenta destino / origen">
              <Select value={capAccId} onChange={(e) => setCapAccId(e.target.value)}>
                {data.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Socio o fondeador">
              <Input required value={capPartner} onChange={(e) => setCapPartner(e.target.value)} />
            </Field>
            <Field label="Monto (S/)">
              <Input required type="number" step="0.01" min="1" value={capAmount} onChange={(e) => setCapAmount(e.target.value)} />
            </Field>
          </div>
          <Field label="Nota (opcional)">
            <Input value={capNote} onChange={(e) => setCapNote(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
