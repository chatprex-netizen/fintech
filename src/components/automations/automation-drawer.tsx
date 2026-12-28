"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Drawer } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { AUTOMATION_TRIGGERS, LEAD_STAGES } from "@/lib/constants";
import { useToast } from "@/components/ui/toast";
import type { AutomationItem, TemplateRecord } from "./types";

function parseCfg(raw: string): { days?: number; stage?: string; keywords?: string[] } {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}

export function AutomationDrawer({
  open,
  onClose,
  automation,
  templates,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  automation: AutomationItem | null;
  templates: TemplateRecord[];
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [trigger, setTrigger] = useState("cuota_por_vencer");
  const [days, setDays] = useState("3");
  const [stage, setStage] = useState("aprobado");
  const [keywords, setKeywords] = useState("");
  const [actionType, setActionType] = useState<"template" | "text">("template");
  const [templateId, setTemplateId] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (automation) {
      const cfg = parseCfg(automation.config);
      setName(automation.name);
      setDescription(automation.description ?? "");
      setTrigger(automation.trigger);
      setDays(String(cfg.days ?? 3));
      setStage(cfg.stage ?? "aprobado");
      setKeywords((cfg.keywords ?? []).join(", "));
      setActionType(automation.templateId ? "template" : "text");
      setTemplateId(automation.templateId ?? templates[0]?.id ?? "");
      setMessage(automation.message ?? "");
    } else {
      setName("");
      setDescription("");
      setTrigger("cuota_por_vencer");
      setDays("3");
      setStage("aprobado");
      setKeywords("");
      setActionType(templates.length > 0 ? "template" : "text");
      setTemplateId(templates[0]?.id ?? "");
      setMessage("");
    }
  }, [open, automation, templates]);

  const triggerMeta = AUTOMATION_TRIGGERS[trigger];
  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === templateId) ?? null,
    [templates, templateId],
  );

  async function handleSubmit() {
    if (!name.trim()) {
      toast("Ingresa un nombre para la automatización", "error");
      return;
    }
    if (actionType === "template" && !templateId) {
      toast("Selecciona una plantilla", "error");
      return;
    }
    if (actionType === "text" && !message.trim()) {
      toast("Escribe el mensaje de texto libre", "error");
      return;
    }

    const cfg: Record<string, unknown> = {};
    if (triggerMeta?.needsDays) cfg.days = Math.max(0, Number(days) || 0);
    if (triggerMeta?.needsStage) cfg.stage = stage;
    if (triggerMeta?.needsKeywords) {
      cfg.keywords = keywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
    }

    const payload = {
      name: name.trim(),
      description: description.trim() || null,
      trigger,
      config: JSON.stringify(cfg),
      templateId: actionType === "template" ? templateId : null,
      message: actionType === "text" ? message.trim() : null,
    };

    setSaving(true);
    try {
      if (automation) {
        await api(`/api/automations/${automation.id}`, { method: "PATCH", json: payload });
        toast("Automatización actualizada");
      } else {
        await api("/api/automations", { method: "POST", json: payload });
        toast("Automatización creada");
      }
      onSaved();
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al guardar", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={automation ? "Editar automatización" : "Nueva automatización"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} loading={saving}>
            {automation ? "Guardar cambios" : "Crear automatización"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Nombre">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Recordatorio 3 días antes"
          />
        </Field>

        <Field label="Descripción breve (opcional)">
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ej. Avisa al cliente antes del vencimiento de su cuota"
          />
        </Field>

        <Field label="Disparador" hint={triggerMeta?.description}>
          <Select value={trigger} onChange={(e) => setTrigger(e.target.value)}>
            {Object.entries(AUTOMATION_TRIGGERS).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </Select>
        </Field>

        {triggerMeta?.needsDays && (
          <Field
            label={trigger === "cuota_por_vencer" ? "Días antes del vencimiento" : "Días después del vencimiento"}
          >
            <Input
              type="number"
              min={0}
              max={180}
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </Field>
        )}

        {triggerMeta?.needsStage && (
          <Field label="Etapa destino">
            <Select value={stage} onChange={(e) => setStage(e.target.value)}>
              {LEAD_STAGES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
        )}

        {triggerMeta?.needsKeywords && (
          <Field
            label="Palabras clave (separadas por coma)"
            hint="Si lo dejas vacío, responde a cualquier mensaje entrante cuando el bot no esté pausado."
          >
            <Input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="hola, cuota, pago, yape"
            />
          </Field>
        )}

        <Field label="Tipo de acción">
          <Select value={actionType} onChange={(e) => setActionType(e.target.value as "template" | "text")}>
            <option value="template">Enviar plantilla aprobada</option>
            <option value="text">Enviar texto libre (solo ventana de 24 h)</option>
          </Select>
        </Field>

        {actionType === "template" ? (
          <div className="space-y-3">
            <Field label="Plantilla">
              <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {templates.length === 0 && <option value="">Sin plantillas disponibles</option>}
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.status})
                  </option>
                ))}
              </Select>
            </Field>

            {selectedTemplate && (
              <div className="space-y-2 rounded-xl bg-zinc-50 p-3.5 text-[13px]">
                <div className="text-[12px] text-zinc-500">Vista previa del cuerpo</div>
                <p className="whitespace-pre-wrap text-zinc-800">{selectedTemplate.body}</p>
                {selectedTemplate.variables && (
                  <div className="pt-1 text-[12px] text-zinc-500">
                    Variables en orden: <span className="font-medium text-zinc-700">{selectedTemplate.variables}</span>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl bg-zinc-50 p-3 text-[12px] leading-relaxed text-zinc-600">
              Variables disponibles para mapear automáticamente en{" "}
              <span className="font-medium text-zinc-800">Template.variables</span>:{" "}
              <code>nombre</code>, <code>monto</code>, <code>cuota</code>, <code>fecha</code>,{" "}
              <code>codigo</code>, <code>saldo</code>, <code>dias</code>, <code>enlace</code>, <code>etapa</code>.
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-start gap-2 rounded-xl bg-amber-50/80 p-3 text-[12.5px] text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" strokeWidth={1.75} />
              <span>
                Meta solo permite texto libre si el cliente escribió en las últimas 24 h. Para recordatorios o avisos fríos usa una plantilla.
              </span>
            </div>
            <Field
              label="Mensaje"
              hint="Puedes usar variables entre llaves: {nombre}, {monto}, {cuota}, {fecha}, {codigo}, {saldo}, {dias}, {enlace}, {etapa}."
            >
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Hola {nombre}, gracias por comunicarte con Prestia..."
              />
            </Field>
          </div>
        )}
      </div>
    </Drawer>
  );
}
