import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { logActivity } from "@/lib/records";

const updateTaskSchema = z.object({
  done: z.boolean().optional(),
  title: z.string().trim().min(1).max(200).optional(),
  dueAt: z.string().optional().nullable(),
  assigneeId: z.string().optional().nullable(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { id } = await params;
  const existing = await db.task.findUnique({ where: { id } });
  if (!existing) return fail("Tarea no encontrada", 404);

  const parsed = await parseBody(req, updateTaskSchema);
  if ("error" in parsed) return parsed.error;

  const data: {
    done?: boolean;
    doneAt?: Date | null;
    title?: string;
    dueAt?: Date | null;
    assigneeId?: string | null;
  } = {};

  if (parsed.data.done !== undefined) {
    data.done = parsed.data.done;
    data.doneAt = parsed.data.done ? new Date() : null;
  }
  if (parsed.data.title !== undefined) data.title = parsed.data.title;
  if (parsed.data.dueAt !== undefined) data.dueAt = parsed.data.dueAt ? new Date(parsed.data.dueAt) : null;
  if (parsed.data.assigneeId !== undefined) data.assigneeId = parsed.data.assigneeId || null;

  const task = await db.task.update({
    where: { id },
    data,
    include: { assignee: { select: { id: true, name: true } } },
  });

  if (parsed.data.done !== undefined) {
    await logActivity({
      type: "tarea",
      description: `Tarea ${parsed.data.done ? "completada" : "reabierta"}: ${task.title}`,
      leadId: task.leadId,
      clientId: task.clientId,
      userId: user.id,
    });
  }

  return ok({ task });
}
