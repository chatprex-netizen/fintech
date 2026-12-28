import { z } from "zod";
import { apiPermission } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { rejectPendingPayment } from "@/lib/lending";

const schema = z.object({
  reason: z.string().trim().min(3, "Indica el motivo del rechazo").max(250),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("payments:verify");
  if (user instanceof Response) return user;

  const { id } = await params;
  const parsed = await parseBody(req, schema);
  if ("error" in parsed) return parsed.error;

  try {
    const payment = await rejectPendingPayment(id, user.id, parsed.data.reason);
    return ok({ payment });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo rechazar el pago", 400);
  }
}
