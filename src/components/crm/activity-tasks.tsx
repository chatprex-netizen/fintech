"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Circle, FileText, GitCommitHorizontal, MessageSquare, Phone, Plus, Receipt, Settings2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { date, dateTime } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Avatar, EmptyState } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

export type ActivityItem = {
  id: string;
  type: string;
  description: string;
  createdAt: string;
  user: { id: string; name: string } | null;
};

export type TaskItem = {
  id: string;
  title: string;
  dueAt: string | null;
  done: boolean;
  doneAt: string | null;
  assignee: { id: string; name: string } | null;
};

export type SimpleUser = {
  id: string;
  name: string;
  role: string;
};

const ACTIVITY_ICON: Record<string, typeof MessageSquare> = {
  nota: FileText,
  llamada: Phone,
  etapa: GitCommitHorizontal,
  mensaje: MessageSquare,
  pago: Receipt,
  tarea: Check,
  sistema: Settings2,
};

export function ActivityPanel({
  activities,
  leadId,
  clientId,
}: {
  activities: ActivityItem[];
  leadId?: string;
  clientId?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [type, setType] = useState<"nota" | "llamada">("nota");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!description.trim()) return;
    setSaving(true);
    try {
      await api("/api/activities", {
        method: "POST",
        json: { type, description: description.trim(), leadId, clientId },
      });
      setDescription("");
      toast("Actividad registrada");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al registrar", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-3 rounded-xl bg-zinc-50 p-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setType("nota")}
            className={cn(
              "rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors",
              type === "nota" ? "bg-white text-zinc-900" : "text-zinc-500 hover:text-zinc-800",
            )}
          >
            Nota interna
          </button>
          <button
            type="button"
            onClick={() => setType("llamada")}
            className={cn(
              "rounded-md px-2.5 py-1 text-[12.5px] font-medium transition-colors",
              type === "llamada" ? "bg-white text-zinc-900" : "text-zinc-500 hover:text-zinc-800",
            )}
          >
            Registrar llamada
          </button>
        </div>
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={type === "nota" ? "Escribe una nota sobre este expediente..." : "Resume el resultado de la llamada..."}
          className="bg-white"
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" loading={saving} disabled={!description.trim()}>
            Guardar
          </Button>
        </div>
      </form>

      {activities.length === 0 ? (
        <EmptyState title="Sin actividad registrada" description="Las notas, llamadas y cambios de estado aparecerán aquí." />
      ) : (
        <div className="space-y-4">
          {activities.map((a) => {
            const Icon = ACTIVITY_ICON[a.type] ?? Circle;
            return (
              <div key={a.id} className="flex gap-3">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] text-zinc-800 whitespace-pre-line">{a.description}</p>
                  <div className="mt-1 flex items-center gap-2 text-[12px] text-zinc-400">
                    <span>{a.user?.name ?? "Sistema"}</span>
                    <span>·</span>
                    <span>{dateTime(a.createdAt)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TasksPanel({
  tasks,
  users,
  leadId,
  clientId,
  defaultAssigneeId,
}: {
  tasks: TaskItem[];
  users: SimpleUser[];
  leadId?: string;
  clientId?: string;
  defaultAssigneeId?: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [assigneeId, setAssigneeId] = useState(defaultAssigneeId ?? "");
  const [saving, setSaving] = useState(false);

  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await api("/api/tasks", {
        method: "POST",
        json: {
          title: title.trim(),
          dueAt: dueAt || null,
          assigneeId: assigneeId || null,
          leadId,
          clientId,
        },
      });
      setTitle("");
      setDueAt("");
      toast("Tarea creada");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al crear tarea", "error");
    } finally {
      setSaving(false);
    }
  }

  async function toggleTask(task: TaskItem) {
    try {
      await api(`/api/tasks/${task.id}`, {
        method: "PATCH",
        json: { done: !task.done },
      });
      toast(task.done ? "Tarea reabierta" : "Tarea completada");
      router.refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error al actualizar tarea", "error");
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={addTask} className="grid gap-3 rounded-xl bg-zinc-50 p-4 sm:grid-cols-12">
        <div className="sm:col-span-5">
          <Field label="Nueva tarea">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Validar boleta de pago"
              className="bg-white"
            />
          </Field>
        </div>
        <div className="sm:col-span-3">
          <Field label="Fecha límite">
            <Input type="date" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="bg-white" />
          </Field>
        </div>
        <div className="sm:col-span-4">
          <Field label="Responsable">
            <Select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className="bg-white">
              <option value="">Sin asignar</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex justify-end sm:col-span-12">
          <Button type="submit" size="sm" loading={saving} disabled={!title.trim()}>
            <Plus className="h-4 w-4" strokeWidth={1.75} />
            Agregar tarea
          </Button>
        </div>
      </form>

      {tasks.length === 0 ? (
        <EmptyState title="Sin tareas pendientes" description="Crea recordatorios o seguimientos para este expediente." />
      ) : (
        <div className="divide-y divide-zinc-100">
          {tasks.map((t) => (
            <div key={t.id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0 flex-1">
                <Checkbox
                  checked={t.done}
                  onChange={() => toggleTask(t)}
                  label={
                    <span className={cn("text-[13.5px]", t.done ? "text-zinc-400 line-through" : "text-zinc-800")}>
                      {t.title}
                    </span>
                  }
                />
                <div className="ml-7 mt-1 flex items-center gap-2 text-[12px] text-zinc-400">
                  {t.dueAt && <span>Vence {date(t.dueAt)}</span>}
                  {t.dueAt && t.assignee && <span>·</span>}
                  {t.assignee && (
                    <span className="inline-flex items-center gap-1.5">
                      <Avatar name={t.assignee.name} size={16} />
                      {t.assignee.name}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
