"use client";

import { useEffect, useState } from "react";
import { Drawer } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";
import type { TemplateRecord } from "./types";

export function TemplateDrawer({
  open,
  onClose,
  template,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  template: TemplateRecord | null;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [language, setLanguage] = useState("es");
  const [category, setCategory] = useState("utility");
  const [status, setStatus] = useState("aprobada");
  const [body, setBody] = useState("");
  const [variables, setVariables] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (template) {
      setName(template.name);
      setLanguage(template.language);
      setCategory(template.category);
      setStatus(template.status);
      setBody(template.body);
      setVariables(template.variables);
    } else {
      setName("");
      setLanguage("es");
      setCategory("utility");
      setStatus("aprobada");
      setBody("");
      setVariables("");
    }
  }, [open, template]);

  async function handleSubmit() {
    if (!name.trim() || !body.trim()) {
      toast("Completa el nombre y el cuerpo de la plantilla", "error");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        language: language.trim() || "es",
        category,
        status,
        body: body.trim(),
        variables: variables.trim(),
      };
      if (template) {
        await api(`/api/templates/${template.id}`, { method: "PATCH", json: payload });
        toast("Plantilla actualizada");
      } else {
        await api("/api/templates", { method: "POST", json: payload });
        toast("Plantilla creada");
      }
      onSaved();
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : "No se pudo guardar", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={template ? "Editar plantilla" : "Nueva plantilla"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} loading={saving}>
            {template ? "Guardar cambios" : "Crear plantilla"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field
          label="Nombre exacto en Meta"
          hint="Solo minúsculas, números y guión bajo (ej. recordatorio_cuota)."
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
            placeholder="recordatorio_cuota"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoría">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="utility">Utility</option>
              <option value="marketing">Marketing</option>
              <option value="authentication">Authentication</option>
            </Select>
          </Field>
          <Field label="Idioma">
            <Input value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="es" />
          </Field>
        </div>

        <Field label="Estado">
          <Select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="aprobada">Aprobada</option>
            <option value="pendiente">Pendiente</option>
            <option value="rechazada">Rechazada</option>
          </Select>
        </Field>

        <Field label="Cuerpo" hint="Usa {{1}}, {{2}}, ... para las variables posicionales de Meta.">
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Hola {{1}}, tu cuota de {{2}} vence el {{3}}."
          />
        </Field>

        <Field
          label="Mapeo de variables (separadas por coma)"
          hint="En el orden de {{1}}, {{2}}...: nombre, monto, cuota, fecha, codigo, saldo, dias, enlace, etapa."
        >
          <Input
            value={variables}
            onChange={(e) => setVariables(e.target.value)}
            placeholder="nombre,cuota,fecha"
          />
        </Field>
      </div>
    </Drawer>
  );
}
