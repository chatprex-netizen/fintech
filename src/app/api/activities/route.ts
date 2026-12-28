import { z } from "zod";
import { db } from "@/lib/db";
import { apiUser } from "@/lib/auth";
import { ok, parseBody } from "@/lib/http";
import { logActivity } from "@/lib/records";

const createActivitySchema = z.object({
  type: z.enum(["nota", "llamada"]).default("nota"),
  description: z.string().trim().min(1, "La descripción es obligatoria").max(2000),
  leadId: z.string().optional().nullable(),
  clientId: z.string().optional().nullable(),
});

export async function POST(req: Request) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, createActivitySchema);
  if ("error" in parsed) return parsed.error;

  const { type = "nota", description, leadId, clientId } = parsed.data;
  const activity = await logActivity({
    type,
    description,
    leadId: leadId ?? null,
    clientId: clientId ?? null,
    userId: user.id,
  });

  return ok({ activity }, { status: 201 });
}
