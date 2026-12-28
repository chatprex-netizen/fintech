"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, ExternalLink, FileCheck2, MessageCircle, Pencil, ShieldCheck, Sparkles, Trash2, UserPlus, XCircle } from "lucide-react";
import { api } from "@/lib/api-client";
import { EMPLOYMENT, FREQUENCIES, LEAD_APPROVAL_NOTES, LEAD_REJECTION_REASONS, LEAD_SOURCES, LEAD_STAGES, PURPOSES, RISK_SEVERITIES, stageLabel, stageTone } from "@/lib/constants";
import type { InternalRiskSummary } from "@/lib/risk";
import { date, dateTime, fullName, money, phone as formatPhone } from "@/lib/format";
import { effectiveMonthlyRate, isSinglePayment, LENDING_DEFAULTS } from "@/lib/loan";
import { scoreTone } from "@/lib/scoring";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, DescriptionList, Divider, Dot, EmptyState } from "@/components/ui/primitives";
import { UnderlineTabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { ActivityPanel, TasksPanel, type ActivityItem, type SimpleUser, type TaskItem } from "./activity-tasks";

type LeadDoc = {
  id: string;
  type: string;
  mimeType: string;
  ocrData: string | null;
  createdAt: string;
};

export type LeadDetailData = {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  dni: string;
  birthDate: string | null;
  phone: string;
  phoneVerified: boolean;
  email: string | null;
  address: string | null;
  district: string | null;
  amount: number;
  installments: number;
  purpose: string | null;
  monthlyIncome: number | null;
  employment: string | null;
  workplace: string | null;
  workAddress: string | null;
  workPhone: string | null;
  stage: string;
  score: number | null;
  source: string;
  utmSource: string | null;
  utmCampaign: string | null;
  lostReason: string | null;
  termsVersion: string | null;
  termsAcceptedAt: string | null;
  ipAddress: string | null;
  ocrMatch: boolean | null;
  aiDocCheck: string | null;
  ownerId: string | null;
  clientId: string | null;
  createdAt: string;
};

const DOC_LABELS: Record<string, string> = {
  dni_anverso: "DNI anverso",
  dni_reverso: "DNI reverso",
  selfie: "Selfie",
  recibo_servicio: "Recibo de servicios",
  boleta_pago: "Boleta de pago",
  doc_negocio: "Documento de negocio",
  negocio_fachada: "Foto fachada del negocio",
  negocio_tienda: "Foto tienda / interior",
  negocio_solicitante: "Foto solicitante en negocio",
  contrato: "Contrato",
  otro: "Otro documento",
};

export function LeadDetail({
  lead,
  scoreReasons,
  documents,
  activities,
  tasks,
  users,
  userRole,
  defaultMonthlyRate,
  riskSummary,
}: {
  lead: LeadDetailData;
  scoreReasons: { label: string; points: number }[];
  documents: LeadDoc[];
  activities: ActivityItem[];
  tasks: TaskItem[];
  users: SimpleUser[];
  userRole: string;
  defaultMonthlyRate: number;
  riskSummary: InternalRiskSummary;
}) {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<"resumen" | "documentos" | "actividad" | "tareas">("resumen");
  const [updating, setUpdating] = useState(false);

  // Modales
  const [rejectOpen, setRejectOpen] = useState(false);
  const [lostReasonPreset, setLostReasonPreset] = useState<string>(LEAD_REJECTION_REASONS[0]);
  const [lostReason, setLostReason] = useState(lead.lostReason ?? LEAD_REJECTION_REASONS[0]);
  const [followUpNote, setFollowUpNote] = useState("");
  const [reportToRisk, setReportToRisk] = useState(true);
  const [approveOpen, setApproveOpen] = useState(false);
  const [approvePreset, setApprovePreset] = useState<string>(LEAD_APPROVAL_NOTES[0]);
  const [approveNote, setApproveNote] = useState("");
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editFirstName, setEditFirstName] = useState(lead.firstName);
  const [editLastName, setEditLastName] = useState(lead.lastName);
  const [editDni, setEditDni] = useState(lead.dni);
  const [editPhone, setEditPhone] = useState(lead.phone);
  const [editEmail, setEditEmail] = useState(lead.email ?? "");
  const [editAmount, setEditAmount] = useState(String(lead.amount));
  const [editInstallments, setEditInstallments] = useState(String(lead.installments));
  const [editAddress, setEditAddress] = useState(lead.address ?? "");
  const [editDistrict, setEditDistrict] = useState(lead.district ?? "");
  const [editWorkplace, setEditWorkplace] = useState(lead.workplace ?? "");
  const [editWorkAddress, setEditWorkAddress] = useState(lead.workAddress ?? "");
  const [editWorkPhone, setEditWorkPhone] = useState(lead.workPhone ?? "");
  const [convertOpen, setConvertOpen] = useState(false);
  const [creditLimit, setCreditLimit] = useState(String(lead.amount));
  const [createFirstLoan, setCreateFirstLoan] = useState(true);
  const [loanPrincipal, setLoanPrincipal] = useState(String(lead.amount));
  const [loanInstallments, setLoanInstallments] = useState(String(lead.installments));
  const [loanFrequency, setLoanFrequency] = useState<string>("mensual");
  const [loanRate, setLoanRate] = useState((LENDING_DEFAULTS.monthlyFrenchTem * 100).toFixed(2));
  const [loanChargeFee, setLoanChargeFee] = useState(true);
  const [loanFee, setLoanFee] = useState(String(LENDING_DEFAULTS.adminFee));
  const [loanChargeIgv, setLoanChargeIgv] = useState(true);
  const [loanIgvPct, setLoanIgvPct] = useState(String(Math.round(LENDING_DEFAULTS.igvRate * 100)));
  const [previewDoc, setPreviewDoc] = useState<LeadDoc | null>(null);
  const [analyzingDocs, setAnalyzingDocs] = useState(false);
  const [aiBrief, setAiBrief] = useState<{
    summary: string;
    recommendation: "aprobar" | "revisar" | "rechazar";
    suggestedLimit: number;
    nextAction: string;
    mode: string;
  } | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);

  async function generateAiBrief() {
    setLoadingBrief(true);
    try {
      const res = await api<{
        brief: {
          summary: string;
          recommendation: "aprobar" | "revisar" | "rechazar";
          suggestedLimit: number;
          nextAction: string;
          mode: string;
        };
      }>(`/api/leads/${lead.id}/ai-summary`, { method: "POST" });
      setAiBrief(res.brief);
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo generar el diagnóstico", "error");
    } finally {
      setLoadingBrief(false);
    }
  }

  const parsedAiDoc = (() => {
    if (!lead.aiDocCheck) return null;
    try {
      return JSON.parse(lead.aiDocCheck) as {
        legible: boolean;
        faceMatch: "si" | "duda" | "no";
        dataMatch: boolean;
        score: number;
        notes: string;
        mode: string;
      };
    } catch {
      return null;
    }
  })();

  async function runAiDocCheck() {
    setAnalyzingDocs(true);
    try {
      await api(`/api/leads/${lead.id}/analyze-docs`, { method: "POST" });
      toast("Validación documental IA completada");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudieron analizar los documentos", "error");
    } finally {
      setAnalyzingDocs(false);
    }
  }

  const canApproveReject = userRole === "analista" || userRole === "supervisor" || userRole === "admin";
  const canDeleteLead = userRole === "admin" || userRole === "supervisor";

  async function deleteLead() {
    setUpdating(true);
    try {
      await api(`/api/leads/${lead.id}`, { method: "DELETE" });
      toast("Lead eliminado");
      setDeleteOpen(false);
      router.push("/app/leads");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al eliminar lead", "error");
    } finally {
      setUpdating(false);
    }
  }

  async function updateLead(patch: {
    stage?: string;
    ownerId?: string | null;
    lostReason?: string;
    followUpNote?: string;
    reportToRisk?: boolean;
    firstName?: string;
    lastName?: string;
    dni?: string;
    phone?: string;
    email?: string | null;
    amount?: number;
    installments?: number;
    address?: string | null;
    district?: string | null;
    workplace?: string | null;
    workAddress?: string | null;
    workPhone?: string | null;
  }) {
    setUpdating(true);
    try {
      await api(`/api/leads/${lead.id}`, { method: "PATCH", json: patch });
      toast("Lead actualizado");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al actualizar", "error");
    } finally {
      setUpdating(false);
    }
  }

  async function handleStageChange(nextStage: string) {
    if (nextStage === lead.stage) return;
    if (nextStage === "rechazado") {
      setLostReasonPreset(LEAD_REJECTION_REASONS[0]);
      setLostReason(LEAD_REJECTION_REASONS[0]);
      setFollowUpNote("");
      setReportToRisk(true);
      setRejectOpen(true);
      return;
    }
    if (nextStage === "aprobado") {
      setApprovePreset(LEAD_APPROVAL_NOTES[0]);
      setApproveNote("");
      setApproveOpen(true);
      return;
    }
    await updateLead({ stage: nextStage });
  }

  async function confirmApprove(e: React.FormEvent) {
    e.preventDefault();
    const note =
      approvePreset === "Otro comentario"
        ? approveNote.trim()
        : [approvePreset, approveNote.trim()].filter(Boolean).join(" — ");
    await updateLead({ stage: "aprobado", followUpNote: note || undefined });
    setApproveOpen(false);
  }

  async function confirmReject(e: React.FormEvent) {
    e.preventDefault();
    const finalReason =
      lostReasonPreset === "Otro motivo" ? lostReason.trim() : lostReasonPreset;
    if (!finalReason) return;
    await updateLead({
      stage: "rechazado",
      lostReason: finalReason,
      followUpNote: followUpNote.trim() || undefined,
      reportToRisk,
    });
    setRejectOpen(false);
  }

  async function confirmConvert(e: React.FormEvent) {
    e.preventDefault();
    setUpdating(true);
    try {
      const res = await api<{ client: { id: string } }>(`/api/leads/${lead.id}/convert`, {
        method: "POST",
        json: {
          creditLimit: Number(creditLimit) || lead.amount,
          createFirstLoan,
          principal: Number(loanPrincipal) || lead.amount,
          installments: Number(loanInstallments) || lead.installments,
          frequency: loanFrequency,
          monthlyRate: (Number(loanRate) || 0) / 100,
          fee: loanChargeFee ? Math.max(0, Number(loanFee) || 0) : 0,
          igvRate: loanChargeIgv ? Math.max(0, (Number(loanIgvPct) || 0) / 100) : 0,
        },
      });
      toast("Lead convertido en cliente");
      setConvertOpen(false);
      router.push(`/app/clientes/${res.client.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al convertir", "error");
    } finally {
      setUpdating(false);
    }
  }

  // Parse OCR data from documents
  const parsedOcr = documents
    .map((d) => {
      if (!d.ocrData) return null;
      try {
        return { docType: DOC_LABELS[d.type] ?? d.type, data: JSON.parse(d.ocrData) as Record<string, string> };
      } catch {
        return null;
      }
    })
    .filter(Boolean) as { docType: string; data: Record<string, string> }[];

  return (
    <div className="space-y-6">
      {riskSummary.hasRisk && (
        <div className="rounded-xl bg-rose-50 p-4 text-[13.5px] text-rose-900">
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
              Si apruebas o creas un préstamo, requerirá autorización de supervisor para desembolsar.
            </span>
          </div>
          <ul className="mt-2 space-y-1 text-[12.5px] text-rose-800">
            {riskSummary.alerts.map((a) => (
              <li key={a.id}>
                • <strong>{a.reason}</strong>
                {a.notes ? ` — ${a.notes}` : ""} ({dateTime(a.createdAt)})
              </li>
            ))}
            {riskSummary.rejectedLeads.map((rl) => (
              <li key={rl.id}>
                • Rechazo previo ({rl.code}): {rl.lostReason ?? "Sin detalle"}
              </li>
            ))}
            {riskSummary.delinquentLoans.map((dl) => (
              <li key={dl.id}>
                • Crédito previo con problemas ({dl.code}): {dl.status} ({money(dl.principal)})
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Encabezado */}
      <div className="space-y-4">
        <Link href="/app/leads" className="inline-flex items-center gap-1.5 text-[13px] text-zinc-500 hover:text-zinc-900">
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
          Volver a leads
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-semibold tracking-tight text-zinc-900">{fullName(lead)}</h1>
              <span className="num rounded-md bg-zinc-100 px-2 py-0.5 text-[12.5px] text-zinc-600">{lead.code}</span>
              <Badge tone={stageTone(lead.stage)} dot>
                {stageLabel(lead.stage)}
              </Badge>
            </div>
            <p className="mt-1 text-[13.5px] text-zinc-500">
              Solicitó <span className="num font-medium text-zinc-800">{money(lead.amount)}</span> en{" "}
              <span className="num">{lead.installments}</span> cuotas · {LEAD_SOURCES[lead.source] ?? lead.source} · {dateTime(lead.createdAt)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="w-[170px]">
              <Select
                value={lead.stage}
                disabled={updating || lead.stage === "convertido"}
                onChange={(e) => handleStageChange(e.target.value)}
                className="h-9 bg-white text-[13.5px]"
                aria-label="Etapa"
              >
                {LEAD_STAGES.map((s) => (
                  <option
                    key={s.id}
                    value={s.id}
                    disabled={!canApproveReject && (s.id === "aprobado" || s.id === "rechazado")}
                  >
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-[190px]">
              <Select
                value={lead.ownerId ?? ""}
                disabled={updating}
                onChange={(e) => updateLead({ ownerId: e.target.value || null })}
                className="h-9 bg-white text-[13.5px]"
                aria-label="Responsable"
              >
                <option value="">Sin responsable</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </div>

            <Button size="sm" variant="secondary" onClick={() => setEditInfoOpen(true)}>
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
              Editar
            </Button>

            {canDeleteLead && (
              <Button size="sm" variant="danger" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                Eliminar
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Layout 2 columnas */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna principal */}
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <div className="mb-5 border-b border-zinc-100">
              <UnderlineTabs
                value={tab}
                onChange={setTab}
                items={[
                  { id: "resumen", label: "Resumen" },
                  { id: "documentos", label: "Documentos", count: documents.length },
                  { id: "actividad", label: "Actividad", count: activities.length },
                  { id: "tareas", label: "Tareas", count: tasks.filter((t) => !t.done).length },
                ]}
              />
            </div>

            {tab === "resumen" && (
              <div className="space-y-6">
                <div>
                  <h3 className="mb-3 text-[13.5px] font-medium text-zinc-900">Datos de solicitud</h3>
                  <DescriptionList
                    items={[
                      { label: "Monto solicitado", value: <span className="num font-medium">{money(lead.amount)}</span> },
                      { label: "Cuotas", value: <span className="num">{lead.installments} cuotas</span> },
                      { label: "Destino", value: lead.purpose ? PURPOSES[lead.purpose] ?? lead.purpose : "—" },
                      { label: "Origen", value: LEAD_SOURCES[lead.source] ?? lead.source },
                      { label: "Campaña / UTM", value: lead.utmSource || lead.utmCampaign ? `${lead.utmSource ?? ""} ${lead.utmCampaign ?? ""}`.trim() : "—" },
                      ...(lead.lostReason ? [{ label: "Motivo de rechazo", value: <span className="text-red-700">{lead.lostReason}</span> }] : []),
                    ]}
                  />
                </div>

                <Divider />

                <div>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h3 className="text-[13.5px] font-medium text-zinc-900">Datos personales y laborales</h3>
                    <Button size="sm" variant="secondary" onClick={() => setEditInfoOpen(true)}>
                      Editar datos
                    </Button>
                  </div>
                  <DescriptionList
                    items={[
                      { label: "DNI", value: <span className="num">{lead.dni}</span> },
                      {
                        label: "Teléfono",
                        value: (
                          <span className="num inline-flex items-center gap-2">
                            {formatPhone(lead.phone)}
                            {lead.phoneVerified ? (
                              <Badge tone="success">
                                <ShieldCheck className="h-3 w-3" /> Verificado
                              </Badge>
                            ) : (
                              <Badge tone="neutral">Sin verificar</Badge>
                            )}
                          </span>
                        ),
                      },
                      { label: "Correo", value: lead.email ?? "—" },
                      { label: "Fecha de nacimiento", value: date(lead.birthDate) },
                      { label: "Situación laboral", value: lead.employment ? EMPLOYMENT[lead.employment] ?? lead.employment : "—" },
                      { label: "Ingreso mensual", value: lead.monthlyIncome != null ? <span className="num">{money(lead.monthlyIncome)}</span> : "—" },
                      { label: "Dirección de domicilio", value: lead.address ?? "—" },
                      { label: "Distrito / Ciudad", value: lead.district ?? "—" },
                      { label: "Empresa / Negocio", value: lead.workplace ?? "—" },
                      { label: "Dirección laboral", value: lead.workAddress ?? "—" },
                      { label: "Teléfono laboral", value: lead.workPhone ?? "—" },
                    ]}
                  />
                </div>

                <Divider />

                <div>
                  <h3 className="mb-3 text-[13.5px] font-medium text-zinc-900">Consentimiento y trazabilidad</h3>
                  <DescriptionList
                    cols={3}
                    items={[
                      { label: "Versión términos", value: lead.termsVersion ?? "—" },
                      { label: "Aceptado el", value: dateTime(lead.termsAcceptedAt) },
                      { label: "Dirección IP", value: <span className="num">{lead.ipAddress ?? "—"}</span> },
                    ]}
                  />
                </div>
              </div>
            )}

            {tab === "documentos" && (
              <div className="space-y-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl bg-zinc-50 px-4 py-3">
                    <div className="flex items-center gap-2 text-[13.5px] text-zinc-700">
                      <FileCheck2 className="h-4 w-4 text-zinc-500" strokeWidth={1.75} />
                      <span>Validación OCR vs datos declarados</span>
                    </div>
                    {lead.ocrMatch === true ? (
                      <Badge tone="success">Coincide</Badge>
                    ) : lead.ocrMatch === false ? (
                      <Badge tone="danger">No coincide</Badge>
                    ) : (
                      <Badge tone="neutral">Pendiente</Badge>
                    )}
                  </div>

                  <div className="rounded-xl bg-zinc-50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-[13.5px] font-medium text-zinc-800">
                        <Sparkles className="h-4 w-4 text-accent-600" strokeWidth={1.75} />
                        <span>Validación IA (DNI + Selfie)</span>
                      </div>
                      <Button size="sm" variant="secondary" loading={analyzingDocs} onClick={runAiDocCheck} disabled={documents.length === 0}>
                        {parsedAiDoc ? "Re-analizar con IA" : "Validar con IA"}
                      </Button>
                    </div>
                    {parsedAiDoc ? (
                      <div className="mt-3 space-y-2 text-[13px] text-zinc-600">
                        <div className="flex flex-wrap gap-2">
                          <Badge tone={parsedAiDoc.score >= 75 ? "success" : parsedAiDoc.score >= 50 ? "warning" : "danger"}>
                            Puntaje IA: {parsedAiDoc.score}/100
                          </Badge>
                          <Badge tone={parsedAiDoc.legible ? "success" : "danger"}>
                            {parsedAiDoc.legible ? "DNI legible" : "DNI borroso"}
                          </Badge>
                          <Badge tone={parsedAiDoc.faceMatch === "si" ? "success" : parsedAiDoc.faceMatch === "duda" ? "warning" : "danger"}>
                            Rostro: {parsedAiDoc.faceMatch === "si" ? "Coincide" : parsedAiDoc.faceMatch === "duda" ? "Por confirmar" : "No coincide"}
                          </Badge>
                        </div>
                        <p className="text-[12.5px] text-zinc-500">{parsedAiDoc.notes}</p>
                      </div>
                    ) : (
                      <p className="mt-1.5 text-[12.5px] text-zinc-400">
                        Ejecuta la validación para verificar legibilidad del DNI y comparación facial con la selfie.
                      </p>
                    )}
                  </div>
                </div>

                {documents.length === 0 ? (
                  <EmptyState title="Sin documentos cargados" description="El solicitante aún no ha subido DNI o selfie." />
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
                              className="h-full w-full object-cover transition-transform group-hover:scale-[1.02]"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-[13px] text-zinc-500">
                              Archivo
                            </div>
                          )}
                        </div>
                        <div className="p-3">
                          <div className="text-[13px] font-medium text-zinc-900">{DOC_LABELS[doc.type] ?? doc.type}</div>
                          <div className="mt-0.5 text-[12px] text-zinc-400">{dateTime(doc.createdAt)}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {parsedOcr.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-[13.5px] font-medium text-zinc-900">Comparación OCR vs declarado</h4>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {parsedOcr.map((item, idx) => (
                        <div key={idx} className="rounded-xl bg-zinc-50 p-4 text-[13px]">
                          <div className="mb-2 font-medium text-zinc-800">{item.docType}</div>
                          <dl className="space-y-1.5">
                            {Object.entries(item.data).map(([k, v]) => (
                              <div key={k} className="flex justify-between gap-3">
                                <dt className="text-zinc-500">{k}</dt>
                                <dd className="num font-medium text-zinc-800">{String(v)}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "actividad" && <ActivityPanel activities={activities} leadId={lead.id} />}
            {tab === "tareas" && (
              <TasksPanel tasks={tasks} users={users} leadId={lead.id} defaultAssigneeId={lead.ownerId} />
            )}
          </Card>
        </div>

        {/* Columna lateral */}
        <div className="space-y-4">
          {/* Acciones rápidas */}
          <Card>
            <CardHeader title="Acciones rápidas" />
            <div className="space-y-2.5">
              <Link href={`/app/conversaciones?phone=${encodeURIComponent(lead.phone)}`} className="block">
                <Button variant="secondary" className="w-full justify-start">
                  <MessageCircle className="h-4 w-4 text-accent-600" strokeWidth={1.75} />
                  Escribir por WhatsApp
                </Button>
              </Link>

              {lead.clientId ? (
                <Link href={`/app/clientes/${lead.clientId}`} className="block">
                  <Button variant="primary" className="w-full justify-start">
                    <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
                    Ver ficha de cliente
                  </Button>
                </Link>
              ) : (
                <>
                  {canApproveReject && lead.stage !== "aprobado" && (
                    <Button
                      variant="secondary"
                      className="w-full justify-start text-emerald-700 hover:bg-emerald-50"
                      loading={updating}
                      onClick={() => updateLead({ stage: "aprobado" })}
                    >
                      <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                      Aprobar solicitud
                    </Button>
                  )}

                  {canApproveReject && lead.stage !== "rechazado" && (
                    <Button
                      variant="danger"
                      className="w-full justify-start"
                      onClick={() => setRejectOpen(true)}
                    >
                      <XCircle className="h-4 w-4" strokeWidth={1.75} />
                      Rechazar solicitud
                    </Button>
                  )}

                  <Button
                    variant="primary"
                    className="w-full justify-start"
                    onClick={() => setConvertOpen(true)}
                  >
                    <UserPlus className="h-4 w-4" strokeWidth={1.75} />
                    Convertir en cliente
                  </Button>
                </>
              )}
            </div>
          </Card>

          {/* Copiloto IA (ARM) */}
          <Card>
            <CardHeader
              title={
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-accent-600" strokeWidth={1.75} />
                  Copiloto IA (ARM)
                </span>
              }
              action={
                <Button size="sm" variant="secondary" loading={loadingBrief} onClick={generateAiBrief}>
                  {aiBrief ? "Actualizar" : "Analizar"}
                </Button>
              }
            />
            {aiBrief ? (
              <div className="space-y-2.5 text-[13px]">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      aiBrief.recommendation === "aprobar"
                        ? "success"
                        : aiBrief.recommendation === "revisar"
                          ? "warning"
                          : "danger"
                    }
                    dot
                  >
                    Sugerencia: {aiBrief.recommendation}
                  </Badge>
                  <Badge tone="neutral">Límite: {money(aiBrief.suggestedLimit)}</Badge>
                </div>
                <p className="text-zinc-600">{aiBrief.summary}</p>
                <p className="rounded-lg bg-zinc-50 px-3 py-2 text-[12.5px] text-zinc-700">
                  <strong className="font-medium text-zinc-900">Siguiente paso:</strong> {aiBrief.nextAction}
                </p>
              </div>
            ) : (
              <p className="text-[12.5px] text-zinc-400">
                Obtén una recomendación de aprobación, monto sugerido y siguiente paso.
              </p>
            )}
          </Card>

          {/* Score de precalificación */}
          <Card>
            <CardHeader
              title="Score de precalificación"
              action={
                <span className="num inline-flex items-center gap-1.5 text-[18px] font-semibold text-zinc-900">
                  <Dot tone={scoreTone(lead.score)} />
                  {lead.score ?? "—"}
                </span>
              }
            />
            {scoreReasons.length === 0 ? (
              <p className="text-[13px] text-zinc-500">Sin factores registrados.</p>
            ) : (
              <div className="space-y-2">
                {scoreReasons.map((r, i) => (
                  <div key={i} className="flex items-center justify-between text-[13px]">
                    <span className="text-zinc-600">{r.label}</span>
                    <span className={`num font-medium ${r.points >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                      {r.points >= 0 ? `+${r.points}` : r.points}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Modal Editar Datos del Lead */}
      <Modal
        open={editInfoOpen}
        onClose={() => setEditInfoOpen(false)}
        title="Editar datos del lead"
        description={`${fullName(lead)} · ${lead.code}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditInfoOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="edit-lead-info-form" loading={updating}>
              Guardar cambios
            </Button>
          </>
        }
      >
        <form
          id="edit-lead-info-form"
          onSubmit={async (e) => {
            e.preventDefault();
            await updateLead({
              firstName: editFirstName.trim(),
              lastName: editLastName.trim(),
              dni: editDni.trim(),
              phone: editPhone.trim(),
              email: editEmail.trim() || null,
              amount: Number(editAmount) || lead.amount,
              installments: Number(editInstallments) || lead.installments,
              address: editAddress.trim() || null,
              district: editDistrict.trim() || null,
              workplace: editWorkplace.trim() || null,
              workAddress: editWorkAddress.trim() || null,
              workPhone: editWorkPhone.trim() || null,
            });
            setEditInfoOpen(false);
          }}
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        >
          <Field label="Nombres">
            <Input required value={editFirstName} onChange={(e) => setEditFirstName(e.target.value)} />
          </Field>
          <Field label="Apellidos">
            <Input required value={editLastName} onChange={(e) => setEditLastName(e.target.value)} />
          </Field>
          <Field label="DNI">
            <Input required value={editDni} onChange={(e) => setEditDni(e.target.value)} />
          </Field>
          <Field label="Teléfono / WhatsApp">
            <Input required value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
          </Field>
          <Field label="Correo electrónico" className="sm:col-span-2">
            <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} />
          </Field>
          <Field label="Monto solicitado (PEN)">
            <Input type="number" min={50} step="10" required value={editAmount} onChange={(e) => setEditAmount(e.target.value)} />
          </Field>
          <Field label="Cuotas">
            <Input type="number" min={1} max={36} required value={editInstallments} onChange={(e) => setEditInstallments(e.target.value)} />
          </Field>
          <Field label="Dirección de domicilio">
            <Input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} />
          </Field>
          <Field label="Distrito / Ciudad">
            <Input value={editDistrict} onChange={(e) => setEditDistrict(e.target.value)} />
          </Field>
          <Field label="Empresa o negocio">
            <Input value={editWorkplace} onChange={(e) => setEditWorkplace(e.target.value)} />
          </Field>
          <Field label="Teléfono laboral">
            <Input value={editWorkPhone} onChange={(e) => setEditWorkPhone(e.target.value)} />
          </Field>
          <Field label="Dirección laboral o del negocio" className="sm:col-span-2">
            <Input value={editWorkAddress} onChange={(e) => setEditWorkAddress(e.target.value)} />
          </Field>
        </form>
      </Modal>

      {/* Modal Eliminar Lead */}
      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={`Eliminar lead ${lead.code}`}
        description="Esta acción es permanente y eliminará el lead junto con sus documentos, tareas y actividad."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button variant="danger" loading={updating} onClick={deleteLead}>
              Sí, eliminar lead
            </Button>
          </>
        }
      >
        <p className="text-[13.5px] text-zinc-600">
          ¿Confirmas que deseas eliminar permanentemente la solicitud de <strong>{fullName(lead)}</strong> ({lead.code})?
        </p>
      </Modal>

      {/* Modal Aprobar */}
      <Modal
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        title="Confirmar aprobación de solicitud"
        description={`Se aprobará la solicitud ${lead.code} de ${fullName(lead)} por ${money(lead.amount)}.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setApproveOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="approve-form" loading={updating}>
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
              Confirmar aprobación
            </Button>
          </>
        }
      >
        <form id="approve-form" onSubmit={confirmApprove} className="space-y-4">
          <Field label="Dictamen / observación rápida">
            <Select value={approvePreset} onChange={(e) => setApprovePreset(e.target.value)}>
              {LEAD_APPROVAL_NOTES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Mensaje o instrucción de seguimiento (opcional)">
            <Textarea
              rows={3}
              value={approveNote}
              onChange={(e) => setApproveNote(e.target.value)}
              placeholder="Ej. Confirmar cuenta BCP antes del desembolso o validar recibo de luz…"
            />
          </Field>
        </form>
      </Modal>

      {/* Modal Rechazar */}
      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Confirmar rechazo de solicitud"
        description="Selecciona el motivo del rechazo y agrega un mensaje de seguimiento para el equipo."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRejectOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="reject-form"
              variant="danger"
              loading={updating}
              disabled={lostReasonPreset === "Otro motivo" && !lostReason.trim()}
            >
              Confirmar rechazo
            </Button>
          </>
        }
      >
        <form id="reject-form" onSubmit={confirmReject} className="space-y-4">
          <Field label="Motivo predefinido">
            <Select
              value={lostReasonPreset}
              onChange={(e) => {
                setLostReasonPreset(e.target.value);
                if (e.target.value !== "Otro motivo") setLostReason(e.target.value);
                else setLostReason("");
              }}
            >
              {LEAD_REJECTION_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
          {lostReasonPreset === "Otro motivo" && (
            <Field label="Especifica el motivo">
              <Input
                required
                value={lostReason}
                onChange={(e) => setLostReason(e.target.value)}
                placeholder="Describe el motivo de rechazo"
              />
            </Field>
          )}
          <Field label="Mensaje de seguimiento para analistas / asesores">
            <Textarea
              rows={3}
              value={followUpNote}
              onChange={(e) => setFollowUpNote(e.target.value)}
              placeholder="Ej. Cliente presenta 3 entidades con atraso o dirección declarada no coincide…"
            />
          </Field>
          <Checkbox
            checked={reportToRisk}
            onChange={setReportToRisk}
            label="Registrar alerta en la Central de Riesgos Interna para alertar a otros analistas"
          />
        </form>
      </Modal>

      {/* Modal Convertir en cliente */}
      <Modal
        open={convertOpen}
        onClose={() => setConvertOpen(false)}
        title="Convertir en cliente"
        description="Se copiarán los datos y documentos del lead al nuevo expediente de cliente."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConvertOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="convert-form" loading={updating}>
              Crear cliente
            </Button>
          </>
        }
      >
        <form id="convert-form" onSubmit={confirmConvert} className="space-y-4">
          <Field label="Límite de crédito asignado (PEN)">
            <Input
              required
              type="number"
              min={0}
              step="50"
              value={creditLimit}
              onChange={(e) => setCreditLimit(e.target.value)}
            />
          </Field>

          <Checkbox
            checked={createFirstLoan}
            onChange={setCreateFirstLoan}
            label="Crear el primer préstamo automáticamente (por desembolsar)"
          />

          {createFirstLoan && (
            <div className="grid gap-3 rounded-xl bg-zinc-50 p-4 sm:grid-cols-2">
              <Field label="Monto (PEN)">
                <Input
                  type="number"
                  min={LENDING_DEFAULTS.minAmount}
                  max={LENDING_DEFAULTS.maxAmount}
                  step="50"
                  value={loanPrincipal}
                  onChange={(e) => setLoanPrincipal(e.target.value)}
                  className="bg-white"
                />
              </Field>
              <Field label="Cuotas">
                <Input
                  type="number"
                  min={1}
                  max={48}
                  value={isSinglePayment(loanFrequency) ? "1" : loanInstallments}
                  readOnly={isSinglePayment(loanFrequency)}
                  onChange={(e) => setLoanInstallments(e.target.value)}
                  className="bg-white"
                />
              </Field>
              <Field label="Modalidad">
                <Select
                  value={loanFrequency}
                  onChange={(e) => {
                    const next = e.target.value;
                    setLoanFrequency(next);
                    const rate = effectiveMonthlyRate(next, defaultMonthlyRate);
                    setLoanRate((rate * 100).toFixed(2));
                    if (isSinglePayment(next)) setLoanInstallments("1");
                  }}
                  className="bg-white"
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
              <Field label={loanFrequency === "mensual" ? "Tasa mensual (%)" : "Tasa (%)"}>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={loanRate}
                  onChange={(e) => setLoanRate(e.target.value)}
                  className="bg-white"
                />
              </Field>
              <div className="space-y-2">
                <Checkbox checked={loanChargeFee} onChange={setLoanChargeFee} label="Cobrar gastos adm." />
                {loanChargeFee && (
                  <Input
                    type="number"
                    min={0}
                    step="1"
                    value={loanFee}
                    onChange={(e) => setLoanFee(e.target.value)}
                    className="bg-white"
                  />
                )}
              </div>
              <div className="space-y-2">
                <Checkbox checked={loanChargeIgv} onChange={setLoanChargeIgv} label="Cobrar IGV (%)" />
                {loanChargeIgv && (
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={loanIgvPct}
                    onChange={(e) => setLoanIgvPct(e.target.value)}
                    className="bg-white"
                  />
                )}
              </div>
            </div>
          )}
        </form>
      </Modal>

      {/* Modal Visor de documento */}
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
    </div>
  );
}
