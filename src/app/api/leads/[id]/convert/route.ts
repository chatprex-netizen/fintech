import { z } from "zod";
import { db } from "@/lib/db";
import { apiPermission } from "@/lib/auth";
import { fail, ok, parseBody } from "@/lib/http";
import { getSetting, logActivity, nextCode } from "@/lib/records";
import { createLoan } from "@/lib/lending";
import { effectiveMonthlyRate, isSinglePayment, LENDING_DEFAULTS } from "@/lib/loan";
import { fireAutomation } from "@/lib/automations";
import { notifyCreditApproved } from "@/lib/notifications";

const convertSchema = z.object({
  creditLimit: z.coerce.number().min(0).default(0),
  createFirstLoan: z.boolean().default(false),
  principal: z.coerce.number().min(LENDING_DEFAULTS.minAmount).max(LENDING_DEFAULTS.maxAmount).optional(),
  installments: z.coerce.number().int().min(1).max(48).optional(),
  frequency: z.enum(["unico_semanal", "unico_quincenal", "unico_mensual", "unico", "semanal", "quincenal", "mensual"]).default("mensual"),
  monthlyRate: z.coerce.number().min(0).max(1).optional(),
  fee: z.coerce.number().min(0).optional(),
  igvRate: z.coerce.number().min(0).max(1).optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await apiPermission("leads:approve");
  if (user instanceof Response) return user;

  const { id } = await params;
  const lead = await db.lead.findUnique({ where: { id } });
  if (!lead) return fail("Lead no encontrado", 404);
  if (lead.clientId) return fail("Este lead ya fue convertido en cliente", 409);

  const existingClient = await db.client.findUnique({ where: { dni: lead.dni } });
  if (existingClient) {
    return fail(`Ya existe un cliente registrado con el DNI ${lead.dni} (${existingClient.code})`, 409);
  }

  const parsed = await parseBody(req, convertSchema);
  if ("error" in parsed) return parsed.error;

  const { creditLimit = 0, createFirstLoan = false, principal, installments, frequency = "mensual", monthlyRate, fee, igvRate } = parsed.data;
  const clientCode = await nextCode("client");

  const client = await db.$transaction(async (tx) => {
    const c = await tx.client.create({
      data: {
        code: clientCode,
        firstName: lead.firstName,
        lastName: lead.lastName,
        dni: lead.dni,
        birthDate: lead.birthDate,
        phone: lead.phone,
        email: lead.email,
        emailVerifiedAt: lead.emailVerifiedAt,
        emailVerifyToken: lead.emailVerifyToken,
        emailVerifyExpiresAt: lead.emailVerifyExpiresAt,
        address: lead.address,
        district: lead.district,
        employment: lead.employment,
        monthlyIncome: lead.monthlyIncome,
        workplace: lead.workplace,
        workAddress: lead.workAddress,
        workPhone: lead.workPhone,
        disbursementBank: lead.disbursementBank,
        disbursementAccount: lead.disbursementAccount,
        creditLimit: creditLimit || lead.amount,
        riskLevel: lead.score !== null && lead.score >= 70 ? "bajo" : lead.score !== null && lead.score < 45 ? "alto" : "medio",
        status: "activo",
        passwordHash: lead.passwordHash,
        ownerId: lead.ownerId ?? user.id,
      },
    });

    await tx.document.updateMany({
      where: { leadId: lead.id },
      data: { clientId: c.id },
    });

    await tx.conversation.updateMany({
      where: { leadId: lead.id, clientId: null },
      data: { clientId: c.id },
    });

    const now = new Date();
    await tx.lead.update({
      where: { id: lead.id },
      data: {
        stage: "convertido",
        clientId: c.id,
        firstContactAt: lead.firstContactAt ?? now,
        approvedAt: lead.approvedAt ?? now,
      },
    });

    return c;
  });

  await logActivity({
    type: "etapa",
    description: `Lead convertido en cliente ${client.code}`,
    leadId: lead.id,
    clientId: client.id,
    userId: user.id,
  });

  await fireAutomation("lead_etapa", { leadId: lead.id, stage: "convertido" });

  await notifyCreditApproved({
    firstName: client.firstName,
    email: client.email,
    phone: client.phone,
    amount: principal ?? lead.amount,
    leadId: lead.id,
    clientId: client.id,
  });

  let loan = null;
  if (createFirstLoan) {
    const defaultRate = Number(await getSetting("monthly_rate", String(LENDING_DEFAULTS.monthlyRate)));
    loan = await createLoan({
      clientId: client.id,
      principal: principal ?? lead.amount,
      installments: isSinglePayment(frequency) ? 1 : (installments ?? lead.installments),
      frequency,
      fee,
      igvRate,
      monthlyRate: effectiveMonthlyRate(
        frequency,
        monthlyRate ?? (Number.isFinite(defaultRate) ? defaultRate : LENDING_DEFAULTS.monthlyRate),
      ),
      userId: user.id,
    });
  }

  return ok({ client, loan }, { status: 201 });
}
