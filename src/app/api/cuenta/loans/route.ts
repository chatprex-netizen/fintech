import { z } from "zod";
import { db } from "@/lib/db";
import { apiClientSession } from "@/lib/client-auth";
import { fail, ok, parseBody } from "@/lib/http";
import {
  effectiveMonthlyRate,
  eligiblePaidLoansForScaling,
  getCommercialLimits,
  isSinglePayment,
  maxAmountForPaidLoans,
} from "@/lib/loan";
import { createLoan, registerPayment, renewalRequirements } from "@/lib/lending";
import { getSettings, logActivity } from "@/lib/records";
import { checkDuplicatePaymentReference, checkInternalRiskBureau } from "@/lib/antifraud";
import { getOrCreateConversation } from "@/lib/messaging";
import { getWahaConfig, notifyTeamViaWaha } from "@/lib/waha";
import {
  buildClientLoanConfirmMessage,
  buildWhatsappConfirmUrl,
  resolveBusinessWhatsappPhone,
} from "@/lib/whatsapp-confirm";
import { PAYMENT_METHODS, PURPOSES } from "@/lib/constants";

const requestSchema = z.object({
  amount: z.coerce.number().positive("El monto debe ser mayor a 0"),
  frequency: z.enum(["unico_semanal", "unico_quincenal", "unico_mensual", "semanal", "quincenal", "mensual"]),
  installments: z.coerce.number().int().min(1).max(24),
  purpose: z.string().refine((v) => v in PURPOSES).optional(),
  // Campos de pago para renovación anticipada (intereses + 10 % capital)
  paymentAmount: z.coerce.number().min(0).optional(),
  paymentMethod: z.string().refine((v) => v in PAYMENT_METHODS).optional(),
  paymentReference: z.string().trim().max(80).optional(),
});

export async function POST(req: Request) {
  const session = await apiClientSession();
  if (session instanceof Response) return session;

  const parsed = await parseBody(req, requestSchema);
  if ("error" in parsed) return parsed.error;
  const d = parsed.data;

  const settings = await getSettings();
  const limits = getCommercialLimits(settings);
  if (d.amount < limits.minAmount) {
    return fail(`El monto mínimo es S/ ${limits.minAmount}.`, 422);
  }
  if (!isSinglePayment(d.frequency) && (d.installments < limits.minInstallments || d.installments > limits.maxInstallments)) {
    return fail(`El plazo para créditos en cuotas es de ${limits.minInstallments} a ${limits.maxInstallments} cuotas.`, 422);
  }

  const client = await db.client.findUnique({
    where: { dni: session.dni },
    include: {
      loans: {
        include: { schedule: { orderBy: { number: "asc" } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  // Si aún es solo Lead (en evaluación), actualiza su solicitud abierta
  if (!client) {
    const leadMax = maxAmountForPaidLoans(0);
    if (d.amount > leadMax) {
      return fail(`Para tu primer préstamo el monto máximo es S/ ${leadMax}.`, 422);
    }
    const lead = await db.lead.findFirst({
      where: { dni: session.dni, stage: { notIn: ["rechazado", "convertido"] } },
      orderBy: { createdAt: "desc" },
    });
    if (!lead) {
      return fail("No tienes una solicitud activa. Contacta a un asesor.", 404);
    }
    const inst = isSinglePayment(d.frequency) ? 1 : Math.max(2, d.installments);
    await db.lead.update({
      where: { id: lead.id },
      data: {
        amount: d.amount,
        installments: inst,
        ...(d.purpose ? { purpose: d.purpose } : {}),
      },
    });
    await logActivity({
      type: "sistema",
      description: `Solicitud actualizada desde Mi cuenta: S/ ${d.amount} (${inst} cuotas)`,
      leadId: lead.id,
    });
    return ok({ ok: true, mode: "lead_updated", code: lead.code });
  }

  // Antifraude: bloquear clientes reportados como "bloqueado" en Central de Riesgos Interna
  const riskCheck = await checkInternalRiskBureau(client.dni, client.phone);
  if (riskCheck.blocked || client.status === "bloqueado") {
    return fail("Tu cuenta presenta una restricción de seguridad. Comunícate con un asesor.", 403);
  }

  // Verificar si ya tiene un préstamo pendiente de aprobación/desembolso
  const pendingLoan = client.loans.find((l) => l.status === "pendiente");
  if (pendingLoan) {
    return fail(`Ya tienes una solicitud en revisión (${pendingLoan.code}).`, 409);
  }

  const punctualPaidLoans = eligiblePaidLoansForScaling(client.loans);
  const maxEligible = maxAmountForPaidLoans(punctualPaidLoans, client.creditLimit);
  if (d.amount > maxEligible) {
    return fail(`Según tu historial puntual (${punctualPaidLoans} préstamo(s) pagado(s) sin atraso grave), tu monto máximo actual es S/ ${maxEligible}.`, 422);
  }

  const activeLoan = client.loans.find((l) => ["vigente", "en_mora"].includes(l.status));
  const monthlyRate = effectiveMonthlyRate(d.frequency, undefined, d.amount);
  const instCount = isSinglePayment(d.frequency) ? 1 : Math.max(limits.minInstallments, Math.min(limits.maxInstallments, d.installments));

  // Caso 1: Renovación sobre préstamo vigente / en mora
  if (activeLoan) {
    const reqs = renewalRequirements(activeLoan);
    if (reqs.missingForRenewal > 0.01) {
      if (!d.paymentAmount || d.paymentAmount + 0.01 < reqs.missingForRenewal) {
        return fail(
          `Para renovar debes cubrir los intereses + 10 % del capital. Falta abonar S/ ${reqs.missingForRenewal.toFixed(2)}.`,
          422,
        );
      }
      if (!d.paymentMethod || !d.paymentReference) {
        return fail("Indica el medio de pago y el código de operación del abono.", 422);
      }
      const dupRef = await checkDuplicatePaymentReference(d.paymentReference, d.paymentAmount);
      if (dupRef.duplicate) {
        return fail(
          `El código de operación ${d.paymentReference} ya fue utilizado anteriormente. Verifica tu comprobante.`,
          409,
        );
      }
      await registerPayment({
        loanId: activeLoan.id,
        amount: d.paymentAmount,
        method: d.paymentMethod,
        reference: d.paymentReference,
        note: "Abono de intereses + 10 % capital para renovación desde Mi cuenta",
      });
    }

    const newLoan = await createLoan({
      clientId: client.id,
      principal: d.amount,
      monthlyRate,
      installments: instCount,
      frequency: d.frequency,
      parentLoanId: activeLoan.id,
      renewalNumber: activeLoan.renewalNumber + 1,
    });

    // Cerrar el préstamo anterior por renovación
    await db.loan.update({
      where: { id: activeLoan.id },
      data: { status: "pagado", closedAt: new Date() },
    });

    await logActivity({
      type: "sistema",
      description: `Renovación solicitada desde Mi cuenta: ${activeLoan.code} → ${newLoan.code}`,
      clientId: client.id,
    });

    await getOrCreateConversation(client.phone, {
      clientId: client.id,
      name: `${client.firstName} ${client.lastName}`,
    });

    const wahaCfg = await getWahaConfig();
    const whatsappSummaryText = buildClientLoanConfirmMessage({
      code: newLoan.code,
      fullName: `${client.firstName} ${client.lastName}`,
      dni: client.dni,
      phone: client.phone,
      email: client.email,
      amount: d.amount,
      frequency: d.frequency,
      installments: instCount,
      purpose: d.purpose,
      monthlyIncome: client.monthlyIncome,
      employment: client.employment,
      district: client.district,
      disbursementBank: client.disbursementBank,
      isRenewal: true,
    });
    const whatsappConfirmUrl = buildWhatsappConfirmUrl(
      resolveBusinessWhatsappPhone(settings, wahaCfg.adminNotifyPhone),
      whatsappSummaryText,
    );

    await notifyTeamViaWaha(
      `🔁 *Renovación solicitada desde Mi cuenta*\n• Cliente: ${client.firstName} ${client.lastName} (DNI ${client.dni})\n• Celular: ${client.phone}\n• Préstamo: ${activeLoan.code} → ${newLoan.code}\n• Monto: S/ ${d.amount.toFixed(2)}\n• Modalidad: ${d.frequency} (${instCount} cuota/s)`,
    );

    return ok(
      { ok: true, mode: "renewed", code: newLoan.code, loanId: newLoan.id, whatsappConfirmUrl, whatsappSummaryText },
      { status: 201 },
    );
  }

  // Caso 2: Sin préstamo activo (primer préstamo o ya canceló el anterior)
  const lastPaid = client.loans.find((l) => l.status === "pagado");
  const newLoan = await createLoan({
    clientId: client.id,
    principal: d.amount,
    monthlyRate,
    installments: instCount,
    frequency: d.frequency,
    parentLoanId: lastPaid?.id,
    renewalNumber: lastPaid ? lastPaid.renewalNumber + 1 : 0,
  });

  await logActivity({
    type: "sistema",
    description: lastPaid
      ? `Nueva renovación tras cancelación (${lastPaid.code} → ${newLoan.code})`
      : `Préstamo ${newLoan.code} solicitado desde Mi cuenta`,
    clientId: client.id,
  });

  await getOrCreateConversation(client.phone, {
    clientId: client.id,
    name: `${client.firstName} ${client.lastName}`,
  });

  const wahaCfg = await getWahaConfig();
  const whatsappSummaryText = buildClientLoanConfirmMessage({
    code: newLoan.code,
    fullName: `${client.firstName} ${client.lastName}`,
    dni: client.dni,
    phone: client.phone,
    email: client.email,
    amount: d.amount,
    frequency: d.frequency,
    installments: instCount,
    purpose: d.purpose,
    monthlyIncome: client.monthlyIncome,
    employment: client.employment,
    district: client.district,
    disbursementBank: client.disbursementBank,
    isRenewal: Boolean(lastPaid),
  });
  const whatsappConfirmUrl = buildWhatsappConfirmUrl(
    resolveBusinessWhatsappPhone(settings, wahaCfg.adminNotifyPhone),
    whatsappSummaryText,
  );

  await notifyTeamViaWaha(
    `🆕 *Solicitud de préstamo desde Mi cuenta (${newLoan.code})*\n• Cliente: ${client.firstName} ${client.lastName} (DNI ${client.dni})\n• Celular: ${client.phone}\n• Monto: S/ ${d.amount.toFixed(2)}\n• Modalidad: ${d.frequency} (${instCount} cuota/s)`,
  );

  return ok(
    { ok: true, mode: "created", code: newLoan.code, loanId: newLoan.id, whatsappConfirmUrl, whatsappSummaryText },
    { status: 201 },
  );
}
