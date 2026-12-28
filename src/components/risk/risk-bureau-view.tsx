"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Plus, Search, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api-client";
import { LEAD_REJECTION_REASONS, RISK_SEVERITIES } from "@/lib/constants";
import { dateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/overlay";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";

export type RiskAlertRow = {
  id: string;
  dni: string;
  phone: string | null;
  fullName: string;
  severity: string;
  reason: string;
  notes: string | null;
  active: boolean;
  createdAt: string;
  reportedByName: string | null;
};

export function RiskBureauView({
  alerts,
  userRole,
}: {
  alerts: RiskAlertRow[];
  userRole: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [dni, setDni] = useState("");
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [severity, setSeverity] = useState<"observado" | "alto" | "bloqueado">("alto");
  const [reason, setReason] = useState<string>(LEAD_REJECTION_REASONS[0]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const canResolve = userRole === "admin" || userRole === "supervisor";
  const activeCount = alerts.filter((a) => a.active).length;
  const blockedCount = alerts.filter((a) => a.active && a.severity === "bloqueado").length;

  const filtered = alerts.filter((a) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      a.dni.toLowerCase().includes(s) ||
      a.fullName.toLowerCase().includes(s) ||
      (a.phone ?? "").toLowerCase().includes(s) ||
      a.reason.toLowerCase().includes(s)
    );
  });

  async function createAlert(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/risk", {
        method: "POST",
        json: { dni, phone: phone || undefined, fullName, severity, reason, notes: notes || undefined },
      });
      toast("Alerta registrada en Central de Riesgos Interna");
      setCreateOpen(false);
      setDni("");
      setPhone("");
      setFullName("");
      setNotes("");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al registrar alerta", "error");
    } finally {
      setBusy(false);
    }
  }

  async function toggleAlert(a: RiskAlertRow) {
    setBusy(true);
    try {
      await api(`/api/risk/${a.id}`, {
        method: "PATCH",
        json: { active: !a.active },
      });
      toast(a.active ? "Alerta levantada" : "Alerta reactivada");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "No se pudo actualizar", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Central de Riesgos Interna"
        description="Alertas compartidas entre analistas y supervisores. Todo préstamo con alerta activa requiere autorización de supervisor para desembolsar."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Registrar alerta
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Stat label="Alertas activas" value={String(activeCount)} hint="Bloquean desembolso sin supervisor" />
        <Stat label="Nivel bloqueado" value={String(blockedCount)} hint="Riesgo crítico" />
        <Stat label="Total histórico" value={String(alerts.length)} hint="Registros en central interna" />
      </div>

      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3">
          <CardHeader
            title="Consultas y reportes"
            description="Busca por DNI, nombre, celular o motivo"
          />
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar DNI, nombre o motivo…"
              className="pl-9"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Sin alertas registradas"
            description="Las alertas por rechazo de riesgo o reportes manuales aparecerán aquí."
          />
        ) : (
          <Table>
            <THead>
              <Th>Titular / DNI</Th>
              <Th>Severidad</Th>
              <Th>Motivo y detalle</Th>
              <Th>Reportado por</Th>
              <Th>Estado</Th>
              <Th className="text-right">Acción</Th>
            </THead>
            <TBody>
              {filtered.map((a) => {
                const sev = RISK_SEVERITIES[a.severity] ?? { label: a.severity, tone: "danger" as const };
                return (
                  <Tr key={a.id}>
                    <Td>
                      <div className="font-medium text-zinc-900">{a.fullName}</div>
                      <div className="num text-[12px] text-zinc-500">
                        DNI {a.dni}
                        {a.phone ? ` · ${a.phone}` : ""}
                      </div>
                    </Td>
                    <Td>
                      <Badge tone={sev.tone} dot>
                        {sev.label}
                      </Badge>
                    </Td>
                    <Td>
                      <div className="font-medium text-zinc-800">{a.reason}</div>
                      {a.notes && <div className="text-[12px] text-zinc-500">{a.notes}</div>}
                    </Td>
                    <Td className="text-[12.5px] text-zinc-600">
                      <div>{a.reportedByName ?? "Sistema"}</div>
                      <div className="text-[11.5px] text-zinc-400">{dateTime(a.createdAt)}</div>
                    </Td>
                    <Td>
                      <Badge tone={a.active ? "danger" : "neutral"}>
                        {a.active ? "Activa" : "Levantada"}
                      </Badge>
                    </Td>
                    <Td className="text-right">
                      {canResolve ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => toggleAlert(a)}
                        >
                          {a.active ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Levantar
                            </>
                          ) : (
                            <>
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Reactivar
                            </>
                          )}
                        </Button>
                      ) : (
                        <span className="text-[12px] text-zinc-400">Solo supervisor</span>
                      )}
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Registrar alerta en Central de Riesgos"
        description="Alertará a cualquier analista o asesor que intente evaluar o desembolsar a este DNI."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" form="risk-create-form" loading={busy}>
              Guardar alerta
            </Button>
          </>
        }
      >
        <form id="risk-create-form" onSubmit={createAlert} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="DNI">
              <Input required value={dni} onChange={(e) => setDni(e.target.value)} maxLength={12} placeholder="8 dígitos" />
            </Field>
            <Field label="Celular (opcional)">
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="51999888777" />
            </Field>
          </div>
          <Field label="Nombre completo">
            <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Severidad">
              <Select value={severity} onChange={(e) => setSeverity(e.target.value as "observado" | "alto" | "bloqueado")}>
                <option value="observado">Observado</option>
                <option value="alto">Riesgo alto</option>
                <option value="bloqueado">Bloqueado</option>
              </Select>
            </Field>
            <Field label="Motivo">
              <Select value={reason} onChange={(e) => setReason(e.target.value)}>
                {LEAD_REJECTION_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Detalle / seguimiento">
            <Textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Presentó boleta adulterada o domicilio inexistente en visita…"
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
