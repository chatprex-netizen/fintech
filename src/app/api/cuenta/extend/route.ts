import { z } from "zod";
import { db } from "@/lib/db";
import { apiClientSession } from "@/lib/client-auth";
import { fail, ok } from "@/lib/http";
import { PAYMENT_METHODS } from "@/lib/constants";
import { createLoan, registerPayment, renewalRequirements } from "@/lib/lending";
import { chargeYapeViaCulqi } from "@/lib/culqi";
import { getWahaConfig, notifyTeamViaWaha } from "@/lib/waha";
import { getOrCreateConversation } from "@/lib/messaging";
import { getSettings, logActivity } from "@/lib/records";
import { checkDuplicatePaymentReference, checkInternalRiskBureau } from "@/lib/antifraud";
import { saveFile } from "@/lib/storage";
import { analyzeVoucherImage } from "@/lib/ai";
import {
  buildClientLoanConfirmMessage,
  buildWhatsappConfirmUrl,
  resolveBusinessWhatsappPhone,
} from "@/lib/whatsapp-confirm";

const extendSchema = z.object({
  loanId: z.string().min(1),
  instantYape: z.boolean().optional(),
  yapePhone: z.string().trim().max(20).optional(),
  yapeOtp: z.string().trim().max(10).optional(),
  paymentAmount: z.coerce.number().min(0).optional(),
  paymentMethod: z.string().refine((v) => v in PAYMENT_METHODS, "Medio de pago inválido").optional(),
  paymentReference: z.string().trim().max(80).optional(),
  bankName: z.string().trim().max(60).optional(),
});

export async function POST(req: Request) {
  const session = await apiClientSession();
  if (session instanceof Response) return session;

  let body: Record<string, unknown> = {};
  let voucherFile: File | null = null;
  const contentType = req.headers.get("content-type") || "";

  if (contentType.includes("multipart/form-data")) {
    const fd = await req.formData();
    body = {
      loanId: fd.get("loanId"),
      instantYape: fd.get("instantYape") === "true",
      yapePhone: fd.get("yapePhone") || undefined,
      yapeOtp: fd.get("yapeOtp") || undefined,
      paymentAmount: fd.get("paymentAmount") || undefined,
      paymentMethod: fd.get("paymentMethod") || undefined,
      paymentReference: fd.get("paymentReference") || undefined,
      bankName: fd.get("bankName") || undefined,
    };
    const vf = fd.get("voucher");
    if (vf instanceof File && vf.size > 0) voucherFile = vf;
  } else {
    try {
      body = await req.json();
    } catch {
      return fail("Formato de solicitud inválido", 400);
    }
  }

  const parsed = extendSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Datos inválidos", 422);
  }
  const d = parsed.data;

  const client = await db.client.findUnique({
    where: { dni: session.dni },
    include: {
      loans: {
        include: { schedule: { orderBy: { number: "asc" } } },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!client) return fail("Cliente no encontrado", 404);

  const riskCheck = await checkInternalRiskBureau(client.dni, client.phone);
  if (riskCheck.blocked || client.status === "bloqueado") {
    return fail("Tu cuenta presenta una restricción de seguridad. Comunícate con un asesor.", 403);
  }

  const pendingLoan = client.loans.find((l) => l.status === "pendiente");
  if (pendingLoan) {
    return fail(`Ya tienes una solicitud pendiente (${pendingLoan.code}).`, 409);
  }

  const activeLoan = client.loans.find(
    (l) => l.id === d.loanId && ["vigente", "en_mora"].includes(l.status),
  );
  if (!activeLoan) {
    return fail("Préstamo activo no encontrado", 404);
  }

  const reqs = renewalRequirements(activeLoan);
  let paidInstantly = false;
  let instantRef: string | null = null;

  if (reqs.missingForExtension > 0.01) {
    // Flujo 1: Pago instantáneo automático de gastos e intereses con Yape (Culqi)
    if (d.instantYape) {
      if (!d.yapePhone || !d.yapeOtp) {
        return fail("Ingresa tu celular Yape y el código de aprobación de 6 dígitos.", 422);
      }
      const charge = await chargeYapeViaCulqi({
        amountPen: reqs.missingForExtension,
        phone: d.yapePhone,
        otpCode: d.yapeOtp,
        email: client.email || "",
        loanId: activeLoan.id,
        loanCode: activeLoan.code,
        dni: client.dni,
      });
      if (!charge.ok) {
        return fail(charge.error, 402);
      }

      await registerPayment({
        loanId: activeLoan.id,
        amount: charge.amount,
        method: "yape",
        bank: charge.mode === "sandbox" ? "Yape (Culqi Sandbox)" : "Yape (Culqi)",
        reference: charge.reference,
        note: `Pago automático de gastos e intereses para extensión (${charge.chargeId})`,
      });
      paidInstantly = true;
      instantRef = charge.reference;
    } else {
      // Flujo 2: Pago directo Yape / Plin / Transferencia con comprobante
      if (!d.paymentAmount || d.paymentAmount + 0.01 < reqs.missingForExtension) {
        return fail(
          `Para extender bajo las mismas condiciones debes cubrir los costos e intereses pendientes (S/ ${reqs.missingForExtension.toFixed(2)}).`,
          422,
        );
      }
      if (!d.paymentMethod || !d.paymentReference) {
        return fail("Selecciona la plataforma de pago e ingresa el código de operación.", 422);
      }
      const dupRef = await checkDuplicatePaymentReference(d.paymentReference, d.paymentAmount);
      if (dupRef.duplicate) {
        return fail(
          `El código de operación ${d.paymentReference} ya fue registrado anteriormente. Verifica tu comprobante.`,
          409,
        );
      }

      if (voucherFile) {
        let savedVoucher: { path: string; mimeType: string; size: number };
        try {
          savedVoucher = await saveFile(voucherFile, `vouchers/${activeLoan.code}`);
        } catch (e) {
          return fail(e instanceof Error ? e.message : "No se pudo guardar el voucher", 422);
        }

        const doc = await db.document.create({
          data: {
            type: "voucher",
            path: savedVoucher.path,
            mimeType: savedVoucher.mimeType,
            size: savedVoucher.size,
            clientId: client.id,
          },
        });

        const buf = Buffer.from(await voucherFile.arrayBuffer());
        const ai = await analyzeVoucherImage(buf, voucherFile.type || "image/jpeg");

        await db.payment.create({
          data: {
            loanId: activeLoan.id,
            amount: d.paymentAmount,
            method: d.paymentMethod,
            bank: d.bankName || PAYMENT_METHODS[d.paymentMethod] || null,
            reference: d.paymentReference,
            note: "Pago de costos e intereses para extensión bajo mismas condiciones",
            voucherDocumentId: doc.id,
            status: "pendiente_verificacion",
            aiData: JSON.stringify(ai),
          },
        });
      } else {
        await registerPayment({
          loanId: activeLoan.id,
          amount: d.paymentAmount,
          method: d.paymentMethod,
          reference: d.paymentReference,
          note: "Pago de costos e intereses para extensión bajo mismas condiciones",
        });
        paidInstantly = true;
      }
    }
  } else {
    paidInstantly = true;
  }

  const extendedLoan = await createLoan({
    clientId: client.id,
    principal: activeLoan.principal,
    monthlyRate: activeLoan.monthlyRate,
    installments: activeLoan.installments,
    frequency: activeLoan.frequency,
    fee: activeLoan.fee,
    igvRate: activeLoan.igvRate,
    parentLoanId: activeLoan.id,
    renewalNumber: activeLoan.renewalNumber + 1,
  });

  // Si los gastos e intereses fueron cubiertos al instante, cerramos el préstamo anterior
  // y activamos la extensión de inmediato para mantener exactamente 1 préstamo vigente.
  if (paidInstantly) {
    await db.$transaction([
      db.loan.update({
        where: { id: activeLoan.id },
        data: { status: "pagado", closedAt: new Date() },
      }),
      db.loan.update({
        where: { id: extendedLoan.id },
        data: { status: "vigente", disbursedAt: new Date() },
      }),
    ]);
  }

  await logActivity({
    type: "sistema",
    description: paidInstantly
      ? `Extensión activada al instante: ${activeLoan.code} → ${extendedLoan.code} (Capital S/ ${activeLoan.principal}${instantRef ? ` · Op. ${instantRef}` : ""})`
      : `Extensión solicitada bajo mismas condiciones: ${activeLoan.code} → ${extendedLoan.code} (Capital S/ ${activeLoan.principal})`,
    clientId: client.id,
  });

  await getOrCreateConversation(client.phone, {
    clientId: client.id,
    name: `${client.firstName} ${client.lastName}`,
  });

  const [settings, wahaCfg] = await Promise.all([getSettings(), getWahaConfig()]);
  const whatsappSummaryText = buildClientLoanConfirmMessage({
    code: extendedLoan.code,
    fullName: `${client.firstName} ${client.lastName}`,
    dni: client.dni,
    phone: client.phone,
    email: client.email,
    amount: activeLoan.principal,
    frequency: activeLoan.frequency,
    installments: activeLoan.installments,
    address: client.address,
    district: client.district,
    disbursementBank: client.disbursementBank,
    isExtension: true,
  });
  const whatsappConfirmUrl = buildWhatsappConfirmUrl(
    resolveBusinessWhatsappPhone(settings, wahaCfg.adminNotifyPhone),
    whatsappSummaryText,
  );

  await notifyTeamViaWaha(
    `🔄 *Extensión de préstamo ${paidInstantly ? "(Activada al instante)" : "(Pendiente verificación)"}*\nCliente: ${client.firstName} ${client.lastName} (DNI ${client.dni})\nPréstamo: ${activeLoan.code} → ${extendedLoan.code}\nCapital: S/ ${activeLoan.principal.toFixed(2)}\nGastos/Intereses cubiertos: S/ ${reqs.missingForExtension.toFixed(2)}`,
  );

  return ok(
    {
      ok: true,
      loan: extendedLoan,
      activatedInstantly: paidInstantly,
      reference: instantRef,
      whatsappConfirmUrl,
      whatsappSummaryText,
    },
    { status: 201 },
  );
}
