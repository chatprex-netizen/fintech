import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { ok, parseBody } from "@/lib/http";
import { logActivity } from "@/lib/records";

const createTaskSchema = z.object({
  title: z.string().trim().min(1, "El título es obligatorio").max(200),
  dueAt: z.string().optional().nullable(),
  leadId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
  assigneeId: z.string().optional().nullable(),
});

export async function POST(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, createTaskSchema);
  if ("error" in parsed) return parsed.error;

  const { title, dueAt, leadId, clientId, assigneeId } = parsed.data;
  const task = await db.task.create({
    data: {
      title,
      dueAt: dueAt ? new Date(dueAt) : null,
      leadId: leadId ?? null,
      clientId: clientId ?? null,
      assigneeId: assigneeId || user.id,
    },
    include: { assignee: { select: { id: true, name: true } } },
  });

  await logActivity({
    type: "tarea",
    description: `Tarea creada: ${title}`,
    leadId: leadId ?? null,
    clientId: clientId ?? null,
    userId: user.id,
  });

  return ok({ task }, { status: 201 });
}
