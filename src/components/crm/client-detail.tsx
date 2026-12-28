"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, MessageCircle, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import {
  COLLECTION_ACTION_TYPES,
  COLLECTION_RESULTS,
  DISBURSEMENT_BANKS,
  EMPLOYMENT,
  FREQUENCIES,
  LOAN_STATUS,
  PAYMENT_METHODS,
  RISK_SEVERITIES,
  type Tone,
} from "@/lib/constants";
import type { InternalRiskSummary } from "@/lib/risk";
import { date, dateTime, fullName, money, percent, phone as formatPhone } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, EmptyState, Progress, Stat } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { UnderlineTabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { ActivityPanel, TasksPanel, type ActivityItem, type SimpleUser, type TaskItem } from "./activity-tasks";

export type ClientDetailData = {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  dni: string;
  phone: string;
  email: string | null;
  address: string | null;
  district: string | null;
  employment: string | null;
  monthlyIncome: number | null;
  workplace: string | null;
  workAddress: string | null;
  workPhone: string | null;
  creditLimit: number;
  chargeAdminFee: boolean;
  chargeIgv: boolean;
  riskLevel: string;
  status: string;
  tags: string;
  ownerId: string | null;
  disbursementBank: string | null;
  disbursementAccount: string | null;
};

type ClientLoan = {
  id: string;
  code: string;
  principal: number;
  totalAmount: number;
  installments: number;
  frequency: string;
  status: string;
  balance: number;
  paidCount: number;
  nextDueDate: string | null;
  nextInstallmentNumber: number | null;
  createdAt: string;
};

type ClientPayment = {
  id: string;
  loanId: string;
  loanCode: string;
  amount: number;
  method: string;
  reference: string | null;
  paidAt: string;
  userName: string | null;
};

type ClientAction = {
  id: string;
  loanCode: string;
  type: string;
  result: string | null;
  promiseDate: string | null;
  promiseAmount: number | null;
  promiseStatus: string | null;
  note: string | null;
  createdAt: string;
  userName: string | null;
};

type ClientDoc = {
  id: string;
  type: string;
  mimeType: string;
  createdAt: string;
};

const RISK_BADGE: Record<string, { label: string; tone: Tone }> = {
  bajo: { label: "Riesgo bajo", tone: "success" },
  medio: { label: "Riesgo medio", tone: "warning" },
  alto: { label: "Riesgo alto", tone: "danger" },
};

const STATUS_BADGE: Record<string, { label: string; tone: Tone }> = {
  activo: { label: "Activo", tone: "success" },
  inactivo: { label: "Inactivo", tone: "neutral" },
  bloqueado: { label: "Bloqueado", tone: "danger" },
};

const DOC_LABELS: Record<string, string> = {
  dni_anverso: "DNI anverso",
  dni_reverso: "DNI reverso",
  selfie: "Selfie",
  contrato: "Contrato",
  documents: "Documento",
  recibo_servicio: "Recibo de servicios",
  boleta_pago: "Boleta de pago",
  doc_negocio: "Documento de negocio",
  negocio_fachada: "Foto fachada del negocio",
  negocio_tienda: "Foto tienda / interior",
  negocio_solicitante: "Foto solicitante en negocio",
  voucher: "Voucher de pago",
  otro: "Otro documento",
};

export function ClientDetail({
  client,
  kpis,
  loans,
  payments,
  actions,
  activities,
  tasks,
  documents,
  users,
  userRole,
  riskSummary,
}: {
  client: ClientDetailData;
  kpis: { balance: number; totalPaid: number; loanCount: number; punctuality: number | null };
  loans: ClientLoan[];
  payments: ClientPayment[];
  actions: ClientAction[];
  activities: ActivityItem[];
  tasks: TaskItem[];
  documents: ClientDoc[];
  users: SimpleUser[];
  userRole: string;
  riskSummary: InternalRiskSummary;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"prestamos" | "pagos" | "cobranzas" | "actividad" | "tareas" | "documentos" | "datos">("prestamos");
  const [previewDoc, setPreviewDoc] = useState<ClientDoc | null>(null);
  const [aiBrief, setAiBrief] = useState<{
    summary: string;
    riskAssessment: "bajo" | "medio" | "alto";
    suggestedLimit: number;
    nextAction: string;
    mode: string;
  } | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);

  async function generateBrief() {
    setLoadingBrief(true);
    try {
      const res = await api<{
        brief: {
          summary: string;
          riskAssessment: "bajo" | "medio" | "alto";
          suggestedLimit: number;
          nextAction: string;
          mode: string;
        };
      }>(`/api/clients/${client.id}/ai-summary`, { method: "POST" });
      setAiBrief(res.brief);
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo generar el diagnóstico", "error");
    } finally {
      setLoadingBrief(false);
    }
  }

  const [savingData, setSavingData] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [form, setForm] = useState({
    firstName: client.firstName,
    lastName: client.lastName,
    dni: client.dni,
    phone: client.phone,
    email: client.email ?? "",
    address: client.address ?? "",
    district: client.district ?? "",
    employment: client.employment ?? "dependiente",
    monthlyIncome: client.monthlyIncome != null ? String(client.monthlyIncome) : "",
    workplace: client.workplace ?? "",
    workAddress: client.workAddress ?? "",
    workPhone: client.workPhone ?? "",
    disbursementBank: client.disbursementBank ?? "",
    disbursementAccount: client.disbursementAccount ?? "",
    creditLimit: String(client.creditLimit),
    chargeAdminFee: client.chargeAdminFee,
    chargeIgv: client.chargeIgv,
    riskLevel: client.riskLevel,
    status: client.status,
    tags: client.tags,
    ownerId: client.ownerId ?? "",
  });

  async function deleteClient() {
    setDeleting(true);
    try {
      await api(`/api/clients/${client.id}`, { method: "DELETE" });
      toast("Cliente eliminado");
      setDeleteOpen(false);
      router.push("/app/clientes");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo eliminar el cliente", "error");
    } finally {
      setDeleting(false);
    }
  }

  async function saveData(e: React.FormEvent) {
    e.preventDefault();
    setSavingData(true);
    try {
      await api(`/api/clients/${client.id}`, {
        method: "PATCH",
        json: {
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          dni: form.dni.trim(),
          phone: form.phone.trim(),
          email: form.email || null,
          address: form.address || null,
          district: form.district || null,
          employment: form.employment || null,
          monthlyIncome: form.monthlyIncome ? Number(form.monthlyIncome) : null,
          workplace: form.workplace || null,
          workAddress: form.workAddress || null,
          workPhone: form.workPhone || null,
          disbursementBank: form.disbursementBank || null,
          disbursementAccount: form.disbursementAccount || null,
          creditLimit: Number(form.creditLimit) || 0,
          chargeAdminFee: form.chargeAdminFee,
          chargeIgv: form.chargeIgv,
          riskLevel: form.riskLevel,
          status: form.status,
          tags: form.tags,
          ownerId: form.ownerId || null,
        },
      });
      toast("Datos actualizados");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al guardar", "error");
    } finally {
      setSavingData(false);
    }
  }

  const risk = RISK_BADGE[client.riskLevel] ?? { label: client.riskLevel, tone: "neutral" as Tone };
  const status = STATUS_BADGE[client.status] ?? { label: client.status, tone: "neutral" as Tone };

  return (
    <div className="space-y-5">
      {riskSummary.hasRisk && (
        <div className="rounded-xl bg-rose-50 p-3.5 text-[13px] text-rose-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Alerta de Central de Riesgos Interna
              {riskSummary.highestSeverity && (
                <Badge tone={RISK_SEVERITIES[riskSummary.highestSeverity]?.tone ?? "danger"}>
                  {RISK_SEVERITIES[riskSummary.highestSeverity]?.label ?? riskSummary.highestSeverity}
                </Badge>
              )}
            </div>
            <span className="text-[12px] text-rose-700">
              Nuevos préstamos requerirán autorización de supervisor para desembolsar.
            </span>
          </div>
          {riskSummary.alerts.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-[12.5px] text-rose-800">
              {riskSummary.alerts.map((a) => (
                <li key={a.id}>
                  • <strong>{a.reason}</strong>
                  {a.notes ? ` — ${a.notes}` : ""} ({dateTime(a.createdAt)})
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Encabezado */}
      <div className="space-y-4">
        <Link href="/app/clientes" className="inline-flex items-center gap-1.5 text-[13px] text-zinc-500 hover:text-zinc-900">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          Volver a clientes
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">{fullName(client)}</h1>
              <span className="num rounded-md bg-zinc-100 px-2 py-0.5 text-[12.5px] text-zinc-600">{client.code}</span>
              <Badge tone={risk.tone} dot>
                {risk.label}
              </Badge>
              <Badge tone={status.tone}>{status.label}</Badge>
            </div>
            <p className="mt-1 text-[13.5px] text-zinc-500">
              DNI <span className="num">{client.dni}</span> · {formatPhone(client.phone)} · Límite{" "}
              <span className="num font-medium text-zinc-800">{money(client.creditLimit)}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setTab("datos")}>
              <Pencil className="h-4 w-4" strokeWidth={1.75} />
              Editar datos
            </Button>
            {userRole === "admin" && (
              <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                Eliminar
              </Button>
            )}
            <Link href={`/app/conversaciones?phone=${encodeURIComponent(client.phone)}`}>
              <Button variant="secondary">
                <MessageCircle className="h-4 w-4 text-accent-600" strokeWidth={1.75} />
                WhatsApp
              </Button>
            </Link>
            <Link href={`/app/prestamos?nuevo=1&clientId=${client.id}`}>
              <Button>
                <Plus className="h-4 w-4" strokeWidth={1.75} />
                Nuevo préstamo
              </Button>
            </Link>
          </div>
        </div>
      </div>

      {/* KPIs pequeños */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Saldo vigente" value={money(kpis.balance)} />
        <Stat label="Total pagado" value={money(kpis.totalPaid)} />
        <Stat label="Préstamos" value={kpis.loanCount} />
        <Stat
          label="Puntualidad"
          value={kpis.punctuality !== null ? percent(kpis.punctuality, 0) : "—"}
          hint="Cuotas pagadas a tiempo"
        />
      </div>

      {/* Diagnóstico 360° IA */}
      <Card>
        <CardHeader
          title={
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-accent-600" strokeWidth={1.75} />
              Diagnóstico 360° y Cobranza IA
            </span>
          }
          action={
            <Button size="sm" variant="secondary" loading={loadingBrief} onClick={generateBrief}>
              {aiBrief ? "Actualizar" : "Generar diagnóstico"}
            </Button>
          }
        />
        {aiBrief ? (
          <div className="space-y-2.5 text-[13.5px]">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={
                  aiBrief.riskAssessment === "bajo"
                    ? "success"
                    : aiBrief.riskAssessment === "medio"
                      ? "warning"
                      : "danger"
                }
                dot
              >
                Riesgo IA: {aiBrief.riskAssessment}
              </Badge>
              <Badge tone="neutral">Límite recomendado: {money(aiBrief.suggestedLimit)}</Badge>
            </div>
            <p className="text-zinc-600">{aiBrief.summary}</p>
            <p className="rounded-lg bg-zinc-50 px-3.5 py-2 text-[13px] text-zinc-700">
              <strong className="font-medium text-zinc-900">Siguiente mejor acción:</strong> {aiBrief.nextAction}
            </p>
          </div>
        ) : (
          <p className="text-[13px] text-zinc-400">
            Resume el historial crediticio, evalúa el riesgo de cobranza y sugiere el límite o renovación óptima.
          </p>
        )}
      </Card>

      {/* Tabs */}
      <Card>
        <div className="mb-5 border-b border-zinc-100">
          <UnderlineTabs
            value={tab}
            onChange={setTab}
            items={[
              { id: "prestamos", label: "Préstamos", count: loans.length },
              { id: "pagos", label: "Pagos", count: payments.length },
              { id: "cobranzas", label: "Gestiones", count: actions.length },
              { id: "actividad", label: "Actividad", count: activities.length },
              { id: "tareas", label: "Tareas", count: tasks.filter((t) => !t.done).length },
              { id: "documentos", label: "Documentos", count: documents.length },
              { id: "datos", label: "Datos" },
            ]}
          />
        </div>

        {tab === "prestamos" && (
          loans.length === 0 ? (
            <EmptyState
              title="Sin préstamos registrados"
              description="Crea el primer crédito para este cliente."
              action={
                <Link href={`/app/prestamos?nuevo=1&clientId=${client.id}`}>
                  <Button size="sm">Nuevo préstamo</Button>
                </Link>
              }
            />
          ) : (
            <Table>
              <THead>
                <Th>Código</Th>
                <Th>Capital</Th>
                <Th>Saldo</Th>
                <Th>Frecuencia</Th>
                <Th>Progreso</Th>
                <Th>Próx. vencimiento</Th>
                <Th>Estado</Th>
                <Th>Fecha</Th>
              </THead>
              <TBody>
                {loans.map((l) => {
                  const st = LOAN_STATUS[l.status] ?? { label: l.status, tone: "neutral" as Tone };
                  const pct = l.installments > 0 ? Math.round((l.paidCount / l.installments) * 100) : 0;
                  return (
                    <Tr key={l.id} onClick={() => router.push(`/app/prestamos/${l.id}`)}>
                      <Td>
                        <Link href={`/app/prestamos/${l.id}`} className="num font-medium text-zinc-900 hover:text-accent-700" onClick={(e) => e.stopPropagation()}>
                          {l.code}
                        </Link>
                      </Td>
                      <Td className="num">{money(l.principal)}</Td>
                      <Td className="num font-medium">{money(l.balance)}</Td>
                      <Td className="text-zinc-500">{FREQUENCIES[l.frequency]?.label ?? l.frequency}</Td>
                      <Td className="w-[160px]">
                        <div className="space-y-1">
                          <Progress value={pct} tone={l.status === "en_mora" ? "danger" : "accent"} />
                          <div className="num text-[11.5px] text-zinc-400">
                            {l.paidCount}/{l.installments} cuotas
                          </div>
                        </div>
                      </Td>
                      <Td>
                        {l.nextDueDate && ["vigente", "en_mora", "pendiente"].includes(l.status) ? (
                          <div>
                            <div className="text-[13px] text-zinc-800">{date(l.nextDueDate)}</div>
                            {l.nextInstallmentNumber && (
                              <div className="num text-[11.5px] text-zinc-400">Cuota #{l.nextInstallmentNumber}</div>
                            )}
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
                      <Td className="text-zinc-500">{date(l.createdAt)}</Td>
                    </Tr>
                  );
                })}
              </TBody>
            </Table>
          )
        )}

        {tab === "pagos" && (
          payments.length === 0 ? (
            <EmptyState title="Sin pagos registrados" />
          ) : (
            <Table>
              <THead>
                <Th>Fecha</Th>
                <Th>Préstamo</Th>
                <Th>Monto</Th>
                <Th>Método</Th>
                <Th>Referencia</Th>
                <Th>Registrado por</Th>
              </THead>
              <TBody>
                {payments.map((p) => (
                  <Tr key={p.id}>
                    <Td className="text-zinc-500">{dateTime(p.paidAt)}</Td>
                    <Td>
                      <Link href={`/app/prestamos/${p.loanId}`} className="num font-medium text-zinc-900 hover:text-accent-700">
                        {p.loanCode}
                      </Link>
                    </Td>
                    <Td className="num font-medium text-emerald-700">{money(p.amount)}</Td>
                    <Td>{PAYMENT_METHODS[p.method] ?? p.method}</Td>
                    <Td className="num text-zinc-500">{p.reference ?? "—"}</Td>
                    <Td className="text-zinc-500">{p.userName ?? "Sistema"}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )
        )}

        {tab === "cobranzas" && (
          actions.length === 0 ? (
            <EmptyState title="Sin gestiones de cobranza" />
          ) : (
            <Table>
              <THead>
                <Th>Fecha</Th>
                <Th>Préstamo</Th>
                <Th>Canal</Th>
                <Th>Resultado</Th>
                <Th>Promesa / Nota</Th>
                <Th>Gestor</Th>
              </THead>
              <TBody>
                {actions.map((a) => (
                  <Tr key={a.id}>
                    <Td className="text-zinc-500">{dateTime(a.createdAt)}</Td>
                    <Td className="num font-medium">{a.loanCode}</Td>
                    <Td>{COLLECTION_ACTION_TYPES[a.type] ?? a.type}</Td>
                    <Td>{a.result ? COLLECTION_RESULTS[a.result] ?? a.result : "—"}</Td>
                    <Td className="max-w-[280px] whitespace-normal text-[13px] text-zinc-600">
                      {a.promiseDate && (
                        <span className="mr-1.5 font-medium text-zinc-800">
                          Promesa {money(a.promiseAmount)} para {date(a.promiseDate)}
                        </span>
                      )}
                      {a.note}
                    </Td>
                    <Td className="text-zinc-500">{a.userName ?? "Sistema"}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )
        )}

        {tab === "actividad" && <ActivityPanel activities={activities} clientId={client.id} />}
        {tab === "tareas" && (
          <TasksPanel tasks={tasks} users={users} clientId={client.id} defaultAssigneeId={client.ownerId} />
        )}

        {tab === "documentos" && (
          documents.length === 0 ? (
            <EmptyState title="Sin documentos adjuntos" />
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              {documents.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setPreviewDoc(doc)}
                  className="group overflow-hidden rounded-xl bg-zinc-50 text-left transition-colors hover:bg-zinc-100"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-zinc-200/60">
                    {doc.mimeType.startsWith("image/") ? (
                      <img
                        src={`/api/files/${doc.id}`}
                        alt={DOC_LABELS[doc.type] ?? doc.type}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[13px] text-zinc-500">Archivo</div>
                    )}
                  </div>
                  <div className="p-3">
                    <div className="text-[13px] font-medium text-zinc-900">{DOC_LABELS[doc.type] ?? doc.type}</div>
                    <div className="mt-0.5 text-[12px] text-zinc-400">{dateTime(doc.createdAt)}</div>
                  </div>
                </button>
              ))}
            </div>
          )
        )}

        {tab === "datos" && (
          <form onSubmit={saveData} className="grid gap-4 sm:grid-cols-2">
            <Field label="Nombres">
              <Input required value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
            </Field>
            <Field label="Apellidos">
              <Input required value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
            </Field>
            <Field label="DNI">
              <Input required value={form.dni} onChange={(e) => setForm({ ...form, dni: e.target.value })} />
            </Field>
            <Field label="Teléfono">
              <Input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="Correo electrónico">
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </Field>
            <Field label="Banco / Billetera de desembolso">
              <Select value={form.disbursementBank} onChange={(e) => setForm({ ...form, disbursementBank: e.target.value })}>
                <option value="">Sin especificar</option>
                {DISBURSEMENT_BANKS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Cuenta / CCI / Celular de desembolso" className="sm:col-span-2">
              <Input
                value={form.disbursementAccount}
                onChange={(e) => setForm({ ...form, disbursementAccount: e.target.value })}
                placeholder="Número de cuenta, CCI o celular Yape/Plin"
              />
            </Field>
            <Field label="Dirección">
              <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </Field>
            <Field label="Distrito">
              <Input value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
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
            <Field label="Empresa o nombre del negocio">
              <Input value={form.workplace} onChange={(e) => setForm({ ...form, workplace: e.target.value })} />
            </Field>
            <Field label="Teléfono laboral">
              <Input value={form.workPhone} onChange={(e) => setForm({ ...form, workPhone: e.target.value })} />
            </Field>
            <Field label="Dirección laboral o del negocio" className="sm:col-span-2">
              <Input value={form.workAddress} onChange={(e) => setForm({ ...form, workAddress: e.target.value })} />
            </Field>
            <Field label="Límite de crédito (PEN)">
              <Input type="number" min={0} value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} />
            </Field>
            <Field label="Nivel de riesgo">
              <Select value={form.riskLevel} onChange={(e) => setForm({ ...form, riskLevel: e.target.value })}>
                <option value="bajo">Bajo</option>
                <option value="medio">Medio</option>
                <option value="alto">Alto</option>
              </Select>
            </Field>
            <Field label="Estado">
              <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="activo">Activo</option>
                <option value="inactivo">Inactivo</option>
                <option value="bloqueado">Bloqueado</option>
              </Select>
            </Field>
            <Field label="Responsable">
              <Select value={form.ownerId} onChange={(e) => setForm({ ...form, ownerId: e.target.value })}>
                <option value="">Sin asignar</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Etiquetas (separadas por coma)" className="sm:col-span-2">
              <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="recurrente, puntual, vip" />
            </Field>
            <div className="space-y-2.5 rounded-xl bg-zinc-50 p-4 sm:col-span-2">
              <span className="block text-[13px] font-medium text-zinc-700">Configuración de cobro para este cliente</span>
              <Checkbox
                checked={form.chargeAdminFee}
                onChange={(v) => setForm({ ...form, chargeAdminFee: v })}
                label="Cobrar gastos administrativos (S/ 10.00 por defecto)"
              />
              <Checkbox
                checked={form.chargeIgv}
                onChange={(v) => setForm({ ...form, chargeIgv: v })}
                label="Cobrar IGV (18 %) sobre intereses y gastos administrativos"
              />
            </div>
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" loading={savingData}>
                Guardar cambios
              </Button>
            </div>
          </form>
        )}
      </Card>

      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc ? DOC_LABELS[previewDoc.type] ?? previewDoc.type : ""}
        size="lg"
      >
        {previewDoc && (
          <div className="space-y-3">
            <div className="flex justify-center rounded-xl bg-zinc-100 p-2">
              {previewDoc.mimeType.startsWith("image/") ? (
                <img
                  src={`/api/files/${previewDoc.id}`}
                  alt={DOC_LABELS[previewDoc.type] ?? previewDoc.type}
                  className="max-h-[70vh] rounded-lg object-contain"
                />
              ) : (
                <iframe
                  src={`/api/files/${previewDoc.id}`}
                  title={DOC_LABELS[previewDoc.type] ?? previewDoc.type}
                  className="h-[70vh] w-full rounded-lg bg-white"
                />
              )}
            </div>
            <div className="flex justify-end">
              <a
                href={`/api/files/${previewDoc.id}`}
                target="_blank"
                rel="noreferrer"
                className="text-[12.5px] font-medium text-accent-700 hover:underline"
              >
                Abrir archivo en nueva pestaña
              </a>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Eliminar cliente ${client.code}`}
        description="Esta acción es irreversible y eliminará al cliente junto con su historial."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={deleting} onClick={deleteClient}>
              Sí, eliminar cliente
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-zinc-600">
          ¿Confirmas que deseas eliminar permanentemente a <strong>{fullName(client)}</strong> (DNI {client.dni})?
          Si tiene préstamos vigentes o en mora, el sistema bloqueará la eliminación por seguridad.
        </p>
      </Modal>
    </div>
  );
}
