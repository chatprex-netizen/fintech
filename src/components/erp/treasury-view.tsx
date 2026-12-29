"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Lock, Plus, Unlock } from "lucide-react";
import { api } from "@/lib/api-client";
import { DISBURSEMENT_BANKS, TREASURY_CATEGORIES } from "@/lib/constants";
import { dateTime, money } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { UnderlineTabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";

export type BankAccountItem = {
  id: string;
  name: string;
  bank: string;
  accountNumber: string | null;
  balance: number;
};

export type TreasuryMoveItem = {
  id: string;
  accountId: string;
  accountName: string;
  type: string;
  category: string;
  amount: number;
  description: string;
  reference: string | null;
  movedAt: string;
};

export type CashSessionItem = {
  id: string;
  userName: string;
  openedAt: string;
  closedAt: string | null;
  openingBalance: number;
  expectedBalance: number;
  countedBalance: number | null;
  difference: number | null;
  totalInflows: number;
  totalOutflows: number;
  status: string;
  notes: string | null;
};

export function TreasuryView({
  accounts,
  moves,
  openSession,
  openSessionStats,
  sessions,
  canManage,
}: {
  accounts: BankAccountItem[];
  moves: TreasuryMoveItem[];
  openSession: CashSessionItem | null;
  openSessionStats: { inflows: number; outflows: number; expected: number } | null;
  sessions: CashSessionItem[];
  canManage: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"movimientos" | "caja" | "conciliacion">("movimientos");
  const [accountFilter, setAccountFilter] = useState("");

  // Modales
  const [accModal, setAccModal] = useState(false);
  const [accName, setAccName] = useState("");
  const [accBank, setAccBank] = useState<string>("BCP");
  const [accNum, setAccNum] = useState("");
  const [accBal, setAccBal] = useState("0");

  const [moveModal, setMoveModal] = useState(false);
  const [moveAccId, setMoveAccId] = useState(accounts[0]?.id ?? "");
  const [moveType, setMoveType] = useState<"ingreso" | "egreso">("ingreso");
  const [moveAmount, setMoveAmount] = useState("");
  const [moveDesc, setMoveDesc] = useState("");
  const [moveRef, setMoveRef] = useState("");

  // Caja
  const [openingBal, setOpeningBal] = useState(() =>
    String(accounts.reduce((s, a) => s + a.balance, 0).toFixed(2)),
  );
  const [countedBal, setCountedBal] = useState("");
  const [cashNotes, setCashNotes] = useState("");

  // Conciliación
  const [csvText, setCsvText] = useState("");
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [reconcileResult, setReconcileResult] = useState<{
    totalLines: number;
    matchedCount: number;
    unmatchedCount: number;
    matchedTotal: number;
    unmatchedTotal: number;
    pendingVerifyCount: number;
    results: {
      raw: string;
      amount: number | null;
      confidence: "high" | "medium" | "none";
      matchedPayment: {
        id: string;
        loanCode: string;
        clientName?: string;
        amount: number;
        reference: string | null;
        status: string;
      } | null;
    }[];
  } | null>(null);

  const [busy, setBusy] = useState(false);

  const totalLiquidity = accounts.reduce((s, a) => s + a.balance, 0);
  const filteredMoves = accountFilter ? moves.filter((m) => m.accountId === accountFilter) : moves;

  async function createAccount(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/erp/accounts", {
        method: "POST",
        json: { name: accName, bank: accBank, accountNumber: accNum, balance: Number(accBal) || 0 },
      });
      toast("Cuenta creada");
      setAccModal(false);
      setAccName("");
      setAccNum("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al crear cuenta", "error");
    } finally {
      setBusy(false);
    }
  }

  async function createMove(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/erp/moves", {
        method: "POST",
        json: {
          accountId: moveAccId,
          type: moveType,
          category: "ajuste",
          amount: Number(moveAmount),
          description: moveDesc,
          reference: moveRef || undefined,
        },
      });
      toast("Movimiento registrado");
      setMoveModal(false);
      setMoveAmount("");
      setMoveDesc("");
      setMoveRef("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al registrar", "error");
    } finally {
      setBusy(false);
    }
  }

  async function openCash(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/erp/cash-session", {
        method: "POST",
        json: { action: "open", openingBalance: Number(openingBal) || 0, notes: cashNotes },
      });
      toast("Caja abierta");
      setCashNotes("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al abrir caja", "error");
    } finally {
      setBusy(false);
    }
  }

  async function closeCash(e: React.FormEvent) {
    e.preventDefault();
    if (!openSession) return;
    setBusy(true);
    try {
      await api("/api/erp/cash-session", {
        method: "POST",
        json: {
          action: "close",
          sessionId: openSession.id,
          countedBalance: Number(countedBal) || 0,
          notes: cashNotes,
        },
      });
      toast("Cierre de caja registrado");
      setCountedBal("");
      setCashNotes("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al cerrar caja", "error");
    } finally {
      setBusy(false);
    }
  }

  async function verifyMatchedPayment(paymentId: string) {
    setVerifyingId(paymentId);
    try {
      await api(`/api/payments/${paymentId}/verify`, { method: "POST" });
      toast("Pago verificado y aplicado al cronograma");
      setReconcileResult((prev) =>
        prev
          ? {
              ...prev,
              pendingVerifyCount: Math.max(0, prev.pendingVerifyCount - 1),
              results: prev.results.map((r) =>
                r.matchedPayment?.id === paymentId
                  ? { ...r, matchedPayment: { ...r.matchedPayment, status: "verificado" } }
                  : r,
              ),
            }
          : null,
      );
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo verificar el pago", "error");
    } finally {
      setVerifyingId(null);
    }
  }

  async function handleCsvFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCsvText(text);
      toast(`Archivo ${file.name} cargado (${text.split(/\r?\n/).filter(Boolean).length} líneas)`);
    } catch {
      toast("No se pudo leer el archivo", "error");
    } finally {
      e.target.value = "";
    }
  }

  async function runReconcile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api<typeof reconcileResult>("/api/erp/reconcile", {
        method: "POST",
        json: { csvText },
      });
      setReconcileResult(res);
      toast(`Conciliación lista: ${res?.matchedCount ?? 0} de ${res?.totalLines ?? 0} coincidencias`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al conciliar", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tesorería y Caja"
        description="Saldos bancarios, movimientos automáticos por desembolsos/pagos, arqueo y conciliación."
        actions={
          canManage && (
            <>
              <Button variant="secondary" onClick={() => setAccModal(true)}>
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                Nueva cuenta
              </Button>
              <Button onClick={() => setMoveModal(true)} disabled={accounts.length === 0}>
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                Ajuste / movimiento
              </Button>
            </>
          )
        }
      />

      {/* Cuentas y liquidez total */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Liquidez total" value={money(totalLiquidity)} hint={`${accounts.length} cuentas activas`} />
        {accounts.map((a) => (
          <Stat
            key={a.id}
            label={`${a.name} (${a.bank})`}
            value={money(a.balance)}
            hint={a.accountNumber ?? "Sin número"}
          />
        ))}
      </div>

      <UnderlineTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: "movimientos", label: "Movimientos", count: moves.length },
          { id: "caja", label: "Arqueo y cierre de caja" },
          { id: "conciliacion", label: "Conciliación bancaria" },
        ]}
      />

      {tab === "movimientos" && (
        <Card padded={false}>
          <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
            <h3 className="text-[14.5px] font-medium text-zinc-900">Libro de movimientos</h3>
            <Select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className="h-9 !w-52 text-[13px]">
              <option value="">Todas las cuentas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </Select>
          </div>
          {filteredMoves.length === 0 ? (
            <EmptyState title="Sin movimientos" description="Los desembolsos, pagos verificados y gastos aparecen aquí." />
          ) : (
            <Table>
              <THead>
                <Th>Fecha</Th>
                <Th>Cuenta</Th>
                <Th>Categoría</Th>
                <Th>Descripción</Th>
                <Th>Referencia</Th>
                <Th className="text-right">Monto</Th>
              </THead>
              <TBody>
                {filteredMoves.map((m) => (
                  <Tr key={m.id}>
                    <Td className="text-zinc-500">{dateTime(m.movedAt)}</Td>
                    <Td className="font-medium text-zinc-800">{m.accountName}</Td>
                    <Td>
                      <Badge tone={m.type === "ingreso" ? "success" : "neutral"}>
                        {TREASURY_CATEGORIES[m.category] ?? m.category}
                      </Badge>
                    </Td>
                    <Td className="max-w-sm whitespace-normal text-zinc-700">{m.description}</Td>
                    <Td className="num text-zinc-500">{m.reference ?? "—"}</Td>
                    <Td className="num text-right font-medium">
                      <span className={m.type === "ingreso" ? "inline-flex items-center gap-1 text-emerald-700" : "inline-flex items-center gap-1 text-zinc-800"}>
                        {m.type === "ingreso" ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5 text-zinc-400" />
                        )}
                        {m.type === "ingreso" ? "+" : "-"}
                        {money(m.amount)}
                      </span>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {tab === "caja" && (
        <div className="space-y-5">
          <Card>
            {openSession && openSessionStats ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <Badge tone="success" dot>
                      Caja abierta
                    </Badge>
                    <h3 className="mt-2 text-[17px] font-semibold text-zinc-900">
                      Turno iniciado por {openSession.userName}
                    </h3>
                    <p className="text-[13px] text-zinc-500">Apertura: {dateTime(openSession.openedAt)}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-4 rounded-xl bg-zinc-50 p-4 text-[13px]">
                    <div>
                      <span className="block text-zinc-400">Inicial</span>
                      <span className="num font-medium text-zinc-900">{money(openSession.openingBalance)}</span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Ingresos / Salidas</span>
                      <span className="num font-medium text-zinc-900">
                        +{money(openSessionStats.inflows)} / -{money(openSessionStats.outflows)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-zinc-400">Saldo esperado</span>
                      <span className="num font-semibold text-accent-700">{money(openSessionStats.expected)}</span>
                    </div>
                  </div>
                </div>

                {canManage && (
                  <form onSubmit={closeCash} className="grid gap-4 rounded-xl bg-zinc-50 p-4 sm:grid-cols-3">
                    <Field label="Saldo real contado (S/)">
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        required
                        value={countedBal}
                        onChange={(e) => setCountedBal(e.target.value)}
                        placeholder={openSessionStats.expected.toFixed(2)}
                        className="bg-white"
                      />
                    </Field>
                    <Field label="Observaciones de cierre">
                      <Input
                        value={cashNotes}
                        onChange={(e) => setCashNotes(e.target.value)}
                        placeholder="Sin novedades…"
                        className="bg-white"
                      />
                    </Field>
                    <div className="flex items-end">
                      <Button type="submit" loading={busy} className="w-full justify-center">
                        <Lock className="h-4 w-4" strokeWidth={1.75} />
                        Cerrar y arquear caja
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <CardHeader
                  title="No hay turno de caja abierto"
                  description="Inicia un turno para controlar los ingresos y desembolsos del día."
                />
                {canManage && (
                  <form onSubmit={openCash} className="grid gap-4 rounded-xl bg-zinc-50 p-4 sm:grid-cols-3">
                    <Field label="Saldo inicial (S/)">
                      <Input
                        type="number"
                        step="0.01"
                        min={0}
                        required
                        value={openingBal}
                        onChange={(e) => setOpeningBal(e.target.value)}
                        className="bg-white"
                      />
                    </Field>
                    <Field label="Nota de apertura">
                      <Input value={cashNotes} onChange={(e) => setCashNotes(e.target.value)} className="bg-white" />
                    </Field>
                    <div className="flex items-end">
                      <Button type="submit" loading={busy} className="w-full justify-center">
                        <Unlock className="h-4 w-4" strokeWidth={1.75} />
                        Abrir caja
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </Card>

          <Card padded={false}>
            <div className="px-5 pt-5">
              <CardHeader title="Historial de cierres" />
            </div>
            {sessions.length === 0 ? (
              <EmptyState title="Sin cierres registrados" description="Los arqueos cerrados aparecerán aquí." />
            ) : (
              <Table>
                <THead>
                  <Th>Apertura</Th>
                  <Th>Cierre</Th>
                  <Th>Responsable</Th>
                  <Th>Inicial</Th>
                  <Th>Esperado</Th>
                  <Th>Contado</Th>
                  <Th>Diferencia</Th>
                </THead>
                <TBody>
                  {sessions.map((s) => (
                    <Tr key={s.id}>
                      <Td className="text-zinc-500">{dateTime(s.openedAt)}</Td>
                      <Td className="text-zinc-500">{s.closedAt ? dateTime(s.closedAt) : "Abierta"}</Td>
                      <Td className="font-medium text-zinc-900">{s.userName}</Td>
                      <Td className="num">{money(s.openingBalance)}</Td>
                      <Td className="num">{money(s.expectedBalance)}</Td>
                      <Td className="num">{s.countedBalance !== null ? money(s.countedBalance) : "—"}</Td>
                      <Td className="num">
                        {s.difference !== null ? (
                          <Badge tone={Math.abs(s.difference) < 0.01 ? "success" : "warning"}>
                            {money(s.difference)}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      )}

      {tab === "conciliacion" && (
        <Card>
          <CardHeader
            title="Conciliación de extracto bancario"
            description="Sube un archivo CSV/TXT de tu banco (BCP, Interbank, BBVA, Yape/Plin) o pega las líneas para cruzarlas automáticamente con los pagos."
          />
          <form onSubmit={runReconcile} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-[13px] font-medium text-zinc-700 hover:bg-zinc-100">
                <span>Subir archivo CSV / TXT</span>
                <input type="file" accept=".csv,.txt" onChange={handleCsvFileUpload} className="hidden" />
              </label>
              <span className="text-[12px] text-zinc-400">
                Soporta encabezados, separadores `;` / `,` y prefijos `S/`
              </span>
            </div>
            <Textarea
              rows={5}
              placeholder={"fecha;operacion;descripcion;monto\n19/12/2026;OP482910;YAPE MARIA QUISPE;S/ 180.00\n19/12/2026;OP991204;TRANSF BCP P-000012;250.00"}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              required
            />
            <Button type="submit" loading={busy}>
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
              Cruzar con pagos registrados
            </Button>
          </form>

          {reconcileResult && (
            <div className="mt-6 space-y-4">
              <div className="grid gap-3 rounded-xl bg-zinc-50 p-4 text-[13px] sm:grid-cols-4">
                <div>
                  <span className="block text-zinc-400">Coincidencias</span>
                  <span className="num mt-0.5 block font-semibold text-emerald-700">
                    {reconcileResult.matchedCount} / {reconcileResult.totalLines}
                  </span>
                </div>
                <div>
                  <span className="block text-zinc-400">Monto conciliado</span>
                  <span className="num mt-0.5 block font-semibold text-zinc-900">
                    {money(reconcileResult.matchedTotal)}
                  </span>
                </div>
                <div>
                  <span className="block text-zinc-400">Sin cruce</span>
                  <span className="num mt-0.5 block font-semibold text-amber-700">
                    {reconcileResult.unmatchedCount} ({money(reconcileResult.unmatchedTotal)})
                  </span>
                </div>
                <div>
                  <span className="block text-zinc-400">Pendientes por verificar</span>
                  <span className="num mt-0.5 block font-semibold text-accent-700">
                    {reconcileResult.pendingVerifyCount}
                  </span>
                </div>
              </div>
              <Table>
                <THead>
                  <Th>Línea del extracto</Th>
                  <Th>Monto</Th>
                  <Th>Cruce en Fintech</Th>
                  <Th className="text-right">Acción</Th>
                </THead>
                <TBody>
                  {reconcileResult.results.map((r, i) => (
                    <Tr key={i}>
                      <Td className="max-w-md whitespace-normal font-mono text-[12px] text-zinc-600">{r.raw}</Td>
                      <Td className="num">{r.amount !== null ? money(r.amount) : "—"}</Td>
                      <Td>
                        {r.matchedPayment ? (
                          <div className="space-y-1">
                            <Badge tone={r.matchedPayment.status === "verificado" ? "success" : "info"} dot>
                              {r.matchedPayment.loanCode} · {money(r.matchedPayment.amount)} ({r.matchedPayment.reference ?? "sin ref"})
                            </Badge>
                            {r.matchedPayment.clientName && (
                              <div className="text-[11.5px] text-zinc-500">
                                {r.matchedPayment.clientName} · {r.confidence === "high" ? "Ref. exacta" : "Monto + nombre/código"}
                              </div>
                            )}
                          </div>
                        ) : (
                          <Badge tone="warning">Sin coincidencia</Badge>
                        )}
                      </Td>
                      <Td className="text-right">
                        {r.matchedPayment && r.matchedPayment.status === "pendiente_verificacion" && canManage ? (
                          <Button
                            size="sm"
                            loading={verifyingId === r.matchedPayment.id}
                            onClick={() => verifyMatchedPayment(r.matchedPayment!.id)}
                          >
                            Verificar pago
                          </Button>
                        ) : r.matchedPayment ? (
                          <span className="text-[12px] text-emerald-700">Verificado</span>
                        ) : (
                          <span className="text-[12px] text-zinc-400">—</span>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </Card>
      )}

      {/* Modal nueva cuenta */}
      <Modal
        open={accModal}
        onClose={() => setAccModal(false)}
        title="Nueva cuenta de tesorería"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAccModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="new-acc-form" loading={busy}>
              Crear cuenta
            </Button>
          </>
        }
      >
        <form id="new-acc-form" onSubmit={createAccount} className="space-y-4">
          <Field label="Nombre visible">
            <Input required placeholder="Ej. BCP Soles o Yape Empresa" value={accName} onChange={(e) => setAccName(e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Banco / Billetera">
              <Select value={accBank} onChange={(e) => setAccBank(e.target.value)}>
                {DISBURSEMENT_BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                <option value="Efectivo">Efectivo</option>
              </Select>
            </Field>
            <Field label="Saldo inicial (S/)">
              <Input type="number" step="0.01" min={0} value={accBal} onChange={(e) => setAccBal(e.target.value)} />
            </Field>
          </div>
          <Field label="N.º de cuenta / CCI / Celular (opcional)">
            <Input value={accNum} onChange={(e) => setAccNum(e.target.value)} />
          </Field>
        </form>
      </Modal>

      {/* Modal movimiento manual */}
      <Modal
        open={moveModal}
        onClose={() => setMoveModal(false)}
        title="Registrar movimiento o ajuste"
        footer={
          <>
            <Button variant="ghost" onClick={() => setMoveModal(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="new-move-form" loading={busy}>
              Registrar
            </Button>
          </>
        }
      >
        <form id="new-move-form" onSubmit={createMove} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cuenta">
              <Select value={moveAccId} onChange={(e) => setMoveAccId(e.target.value)}>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tipo">
              <Select value={moveType} onChange={(e) => setMoveType(e.target.value as "ingreso" | "egreso")}>
                <option value="ingreso">Ingreso (+)</option>
                <option value="egreso">Egreso (-)</option>
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Monto (S/)">
              <Input required type="number" step="0.01" min="0.01" value={moveAmount} onChange={(e) => setMoveAmount(e.target.value)} />
            </Field>
            <Field label="Referencia (opcional)">
              <Input value={moveRef} onChange={(e) => setMoveRef(e.target.value)} />
            </Field>
          </div>
          <Field label="Descripción">
            <Input required value={moveDesc} onChange={(e) => setMoveDesc(e.target.value)} placeholder="Ej. Transferencia entre cuentas…" />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
