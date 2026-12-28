"use client";

import { useEffect, useMemo, useState } from "react";
import { Modal } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/primitives";
import { api } from "@/lib/api-client";
import { useToast } from "@/components/ui/toast";
import type { MessageItem, TemplateItem } from "./types";

function previewTemplate(body: string, params: string[]) {
  return body.replace(/\{\{(\d+)\}\}/g, (_m, i: string) => params[Number(i) - 1] || `{{${i}}}`);
}

export function TemplateModal({
  open,
  onClose,
  templates,
  conversationId,
  defaultName,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  templates: TemplateItem[];
  conversationId: string;
  defaultName?: string;
  onSent: (msg: MessageItem) => void;
}) {
  const toast = useToast();
  const approved = useMemo(() => templates.filter((t) => t.status === "aprobada"), [templates]);
  const [selectedId, setSelectedId] = useState<string>(approved[0]?.id ?? "");
  const [params, setParams] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const selected = useMemo(() => approved.find((t) => t.id === selectedId) ?? approved[0] ?? null, [approved, selectedId]);

  const varNames = useMemo(() => {
    if (!selected) return [];
    const fromMeta = selected.variables
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (fromMeta.length > 0) return fromMeta;
    const matches = [...selected.body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]));
    const max = matches.length ? Math.max(...matches) : 0;
    return Array.from({ length: max }, (_, idx) => `Variable ${idx + 1}`);
  }, [selected]);

  useEffect(() => {
    if (!open) return;
    if (!selected && approved[0]) setSelectedId(approved[0].id);
  }, [open, selected, approved]);

  useEffect(() => {
    setParams(
      varNames.map((v) => {
        if (v.toLowerCase() === "nombre" && defaultName) return defaultName.split(" ")[0] ?? "";
        return "";
      }),
    );
  }, [selectedId, varNames.join(","), defaultName]);

  async function handleSend() {
    if (!selected) return;
    setSending(true);
    try {
      const res = await api<{ ok: boolean; message: MessageItem; error?: string }>("/api/whatsapp/send", {
        method: "POST",
        json: {
          conversationId,
          type: "template",
          templateName: selected.name,
          params,
        },
      });
      onSent(res.message);
      if (res.ok) {
        toast("Plantilla enviada");
        onClose();
      } else {
        toast(res.error || "No se pudo enviar la plantilla", "error");
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error al enviar", "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Enviar plantilla de WhatsApp"
      description="Las plantillas aprobadas permiten iniciar o retomar conversaciones fuera de la ventana de 24 h."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={handleSend} loading={sending} disabled={!selected}>
            Enviar plantilla
          </Button>
        </>
      }
    >
      {approved.length === 0 ? (
        <p className="py-4 text-[13.5px] text-zinc-500">No hay plantillas aprobadas disponibles.</p>
      ) : (
        <div className="space-y-4">
          <Field label="Plantilla">
            <Select value={selected?.id ?? ""} onChange={(e) => setSelectedId(e.target.value)}>
              {approved.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.category})
                </option>
              ))}
            </Select>
          </Field>

          {selected && (
            <>
              <div className="flex items-center gap-2 text-[12.5px] text-zinc-500">
                <Badge tone="neutral">{selected.category}</Badge>
                <span>Idioma: {selected.language}</span>
              </div>

              {varNames.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[13px] font-medium text-zinc-700">Variables</div>
                  {varNames.map((vName, idx) => (
                    <Field key={`${vName}-${idx}`} label={`${idx + 1}. ${vName}`}>
                      <Input
                        value={params[idx] ?? ""}
                        onChange={(e) => {
                          const next = [...params];
                          next[idx] = e.target.value;
                          setParams(next);
                        }}
                        placeholder={`Valor para ${vName}`}
                      />
                    </Field>
                  ))}
                </div>
              )}

              <div className="rounded-xl bg-zinc-50 p-3.5">
                <div className="mb-1 text-[12px] text-zinc-500">Vista previa</div>
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-zinc-800">
                  {previewTemplate(selected.body, params)}
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
