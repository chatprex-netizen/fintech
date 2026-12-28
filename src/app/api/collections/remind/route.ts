import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { sendTemplate } from "@/lib/messaging";
import { date, money } from "@/lib/format";
import { overdueAmount } from "@/lib/lending";
import { logActivity } from "@/lib/records";

const remindSchema = z.object({
  loanId: z.string().min(1),
});

export async function POST(req: Request) {
  const user = await apiPermission("collections:manage");
  if (user instanceof Response) return user;

  const parsed = await parseBody(req, remindSchema);
  if ("error" in parsed) return parsed.error;

  const loan = await db.loan.findUnique({
    where: { id: parsed.data.loanId },
    include: {
      client: true,
      schedule: { orderBy: { number: "asc" } },
    },
  });
  if (!loan) return fail("Préstamo no encontrado", 404);

  const overdueInst = loan.schedule.find((i) => i.status === "vencida" || (i.status !== "pagada" && new Date(i.dueDate) < new Date()));
  const nextInst = loan.schedule.find((i) => i.status !== "pagada");
  const targetInst = overdueInst ?? nextInst;

  const monto = money(overdueAmount(loan.schedule) || (targetInst ? targetInst.amount + targetInst.lateFee - targetInst.paidAmount : 0));
  const fecha = targetInst ? date(targetInst.dueDate) : date(new Date());
  const nombre = loan.client.firstName;

  const res = await sendTemplate(
    loan.client.phone,
    "cuota_vencida",
    [nombre, monto, loan.code, fecha],
    { userId: user.id, clientId: loan.clientId, name: `${loan.client.firstName} ${loan.client.lastName}` },
  );

  const action = await db.collectionAction.create({
    data: {
      loanId: loan.id,
      clientId: loan.clientId,
      type: "whatsapp",
      result: res.ok ? "contactado" : "no_contesta",
      note: res.ok
        ? `Recordatorio enviado por WhatsApp (plantilla cuota_vencida · ${monto})`
        : `Error al enviar recordatorio WhatsApp: ${res.error ?? "desconocido"}`,
      userId: user.id,
    },
    include: { user: { select: { id: true, name: true } } },
  });

  await logActivity({
    type: "mensaje",
    description: `Recordatorio de cuota vencida enviado por WhatsApp (${loan.code})`,
    clientId: loan.clientId,
    userId: user.id,
  });

  return ok({ ok: res.ok, action, error: res.error });
}
