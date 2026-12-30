import { z } from "zod";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { DISBURSEMENT_BANKS, PAYMENT_METHODS } from "@/lib/constants";
import { outstanding } from "@/lib/lending";
import { getSettings, logActivity } from "@/lib/records";
import { getPaymentPlatformsConfig } from "@/lib/payment-config";
import { analyzeVoucherImage, type VoucherAnalysis } from "@/lib/ai";
import { checkDuplicatePaymentReference } from "@/lib/antifraud";
import { notifyTeamViaWaha } from "@/lib/waha";
import { saveFile } from "@/lib/storage";
import { checkRateLimit, getClientIp } from "../_lib/rate-limit";

function maskName(first: string, last: string) {
  const firstWord = first.split(" ")[0] || first;
  const lastInitial = last.trim()[0] ? `${last.trim()[0].toUpperCase()}.` : "";
  return `${firstWord} ${lastInitial}`.trim();
}

export async function GET(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`pay-lookup:${ip}`, 30, 5 * 60 * 1000);
  if (!rl.allowed) return fail("Demasiadas consultas. Intenta en unos minutos.", 429);

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() || "";
  if (!q) return fail("Ingresa tu DNI o código de préstamo", 400);

  const loans = await db.loan.findMany({
    where: {
      status: { in: ["vigente", "en_mora"] },
      OR: [{ code: q.toUpperCase() }, { client: { dni: q } }],
    },
    include: {
      client: { select: { id: true, firstName: true, lastName: true } },
      schedule: { orderBy: { number: "asc" } },
    },
    orderBy: { createdAt: "desc" },
  });

  if (loans.length === 0) {
    return fail("No encontramos préstamos vigentes o en mora con ese DNI o código.", 404);
  }

  const settings = await getSettings();

  return ok({
    loans: loans.map((l) => {
      const nextInst = l.schedule.find((s) => s.status !== "pagada");
      const suggestedAmount = nextInst
        ? Math.max(0, Math.round((nextInst.amount + nextInst.lateFee - nextInst.paidAmount) * 100) / 100)
        : 0;
      return {
        id: l.id,
        code: l.code,
        holder: maskName(l.client.firstName, l.client.lastName),
        status: l.status,
        balance: outstanding(l.schedule),
        suggestedAmount,
        nextDueDate: nextInst ? nextInst.dueDate.toISOString() : null,
        nextInstallmentNumber: nextInst ? nextInst.number : null,
        installments: l.installments,
      };
    }),
    paymentAccounts: {
      yape: settings.payment_yape || "",
      plin: settings.payment_plin || "",
      bank: settings.payment_bank || "",
      cci: settings.payment_cci || "",
    },
    platforms: getPaymentPlatformsConfig(settings),
  });
}

const reportSchema = z.object({
  loanId: z.string().min(1, "Selecciona un préstamo"),
  amount: z.coerce.number().positive("Ingresa un monto válido").max(50_000),
  method: z.string().refine((v) => v in PAYMENT_METHODS, "Medio de pago inválido"),
  bank: z.string().refine((v) => (DISBURSEMENT_BANKS as readonly string[]).includes(v), "Banco o billetera inválido"),
  reference: z.string().trim().min(2, "Ingresa el número de operación").max(60),
  note: z.string().trim().max(300).optional(),
});

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`pay-report:${ip}`, 15, 60 * 60 * 1000);
  if (!rl.allowed) return fail("Has enviado demasiados reportes. Intenta más tarde.", 429);

  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return fail("Formato inválido. Envía los datos como formulario con voucher.", 400);
  }

  const raw = {
    loanId: String(fd.get("loanId") ?? ""),
    amount: fd.get("amount"),
    method: String(fd.get("method") ?? ""),
    bank: String(fd.get("bank") ?? ""),
    reference: String(fd.get("reference") ?? ""),
    note: String(fd.get("note") ?? "").trim() || undefined,
  };

  const parsed = reportSchema.safeParse(raw);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Datos inválidos", 422);
  }

  const voucher = fd.get("voucher");
  if (!(voucher instanceof File) || voucher.size === 0) {
    return fail("Adjunta la imagen del voucher o constancia de pago.", 422);
  }

  const loan = await db.loan.findUnique({
    where: { id: parsed.data.loanId },
    select: { id: true, code: true, clientId: true, status: true },
  });
  if (!loan) return fail("Préstamo no encontrado", 404);
  if (!["vigente", "en_mora"].includes(loan.status)) {
    return fail("Este préstamo no admite nuevos pagos.", 400);
  }

  // Antifraude: evitar reutilización del mismo N.º de operación Yape/Plin/banco
  const dupRef = await checkDuplicatePaymentReference(parsed.data.reference, parsed.data.amount);
  if (dupRef.duplicate) {
    return fail(
      `Este número de operación (${parsed.data.reference}) ya fue registrado anteriormente${dupRef.existingLoanCode ? ` en el préstamo ${dupRef.existingLoanCode}` : ""}. Verifica tu comprobante.`,
      409,
    );
  }

  let saved: { path: string; mimeType: string; size: number };
  try {
    saved = await saveFile(voucher, `vouchers/${loan.code}`);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "No se pudo guardar el voucher", 422);
  }

  const doc = await db.document.create({
    data: {
      type: "voucher",
      path: saved.path,
      mimeType: saved.mimeType,
      size: saved.size,
      clientId: loan.clientId,
    },
  });

  const dupPayment = await db.payment.findFirst({
    where: {
      reference: parsed.data.reference,
      status: { in: ["verificado", "pendiente_verificacion"] },
    },
    select: { id: true },
  });

  let aiObj: (VoucherAnalysis & { duplicateReference?: boolean; amountMismatch?: boolean }) | null = null;
  const rawAi = fd.get("aiData");
  if (typeof rawAi === "string" && rawAi) {
    try {
      aiObj = JSON.parse(rawAi) as VoucherAnalysis;
    } catch {
      aiObj = null;
    }
  }
  if (!aiObj) {
    const buf = Buffer.from(await voucher.arrayBuffer());
    aiObj = await analyzeVoucherImage(buf, voucher.type || "image/jpeg");
  }
  aiObj.duplicateReference = Boolean(dupPayment);
  aiObj.amountMismatch =
    aiObj.amount !== null && Math.abs(aiObj.amount - parsed.data.amount) > 0.5;

  const payment = await db.payment.create({
    data: {
      loanId: loan.id,
      amount: parsed.data.amount,
      method: parsed.data.method,
      bank: parsed.data.bank,
      reference: parsed.data.reference,
      note: parsed.data.note,
      status: "pendiente_verificacion",
      voucherDocumentId: doc.id,
      aiData: JSON.stringify(aiObj),
    },
  });

  await logActivity({
    type: "pago",
    description: `Pago reportado con voucher por S/ ${parsed.data.amount.toFixed(2)} en ${loan.code} (${parsed.data.bank} · Op. ${parsed.data.reference}) — pendiente de verificación`,
    clientId: loan.clientId,
  });

  await notifyTeamViaWaha(
    `🧾 *Pago reportado con voucher*\nPréstamo: ${loan.code}\nMonto: S/ ${parsed.data.amount.toFixed(2)}\nCanal: ${parsed.data.bank}\nOperación: ${parsed.data.reference}\nEstado: Pendiente de verificación`,
  );

  return ok({ ok: true, paymentId: payment.id, loanCode: loan.code }, { status: 201 });
}
