import crypto from "node:crypto";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { fail, ok } from "@/lib/http";
import { setClientCookie } from "@/lib/client-auth";
import { getCommercialLimits, LENDING_DEFAULTS } from "@/lib/loan";
import { EMPLOYMENT, PURPOSES, TERMS_VERSION } from "@/lib/constants";
import { ageFrom, dniSchema, phoneSchema } from "@/lib/validation";
import { saveFile } from "@/lib/storage";
import { scoreLead } from "@/lib/scoring";
import { checkInternalRiskBureau, detectCrossIdentityDuplicates } from "@/lib/antifraud";
import { getSettings, logActivity, nextCode } from "@/lib/records";
import { getOrCreateConversation } from "@/lib/messaging";
import { fireAutomation } from "@/lib/automations";
import { getWahaConfig, notifyTeamViaWaha } from "@/lib/waha";
import {
  buildClientLoanConfirmMessage,
  buildWhatsappConfirmUrl,
  resolveBusinessWhatsappPhone,
} from "@/lib/whatsapp-confirm";
import { notifyLeadReceived, notifyRegistrationConfirm } from "@/lib/notifications";
import { resolveSmtpConfig } from "@/lib/mailer";
import { checkRateLimit, getClientIp } from "../_lib/rate-limit";

const leadFieldsSchema = z.object({
  firstName: z.string().trim().min(2, "Ingresa tus nombres").max(80),
  lastName: z.string().trim().min(2, "Ingresa tus apellidos").max(80),
  dni: dniSchema,
  birthDate: z.string().refine((v) => {
    const d = new Date(v);
    return !Number.isNaN(d.getTime()) && ageFrom(d) >= 18;
  }, "Debes ser mayor de 18 años para solicitar un préstamo"),
  email: z
    .string()
    .trim()
    .min(1, "Ingresa tu correo electrónico para confirmar tu registro")
    .email("Correo electrónico inválido"),
  employment: z.string().refine((v) => v in EMPLOYMENT, "Situación laboral inválida"),
  monthlyIncome: z.coerce.number().positive("Ingresa un ingreso mensual válido").max(500_000),
  amount: z.coerce
    .number()
    .min(LENDING_DEFAULTS.minAmount, `El monto mínimo es S/ ${LENDING_DEFAULTS.minAmount}`)
    .max(LENDING_DEFAULTS.maxAmount, `El monto máximo es S/ ${LENDING_DEFAULTS.maxAmount}`),
  installments: z.coerce
    .number()
    .int()
    .min(1, "Mínimo 1 cuota")
    .max(LENDING_DEFAULTS.maxInstallments, `Máximo ${LENDING_DEFAULTS.maxInstallments} cuotas`),
  purpose: z.string().refine((v) => v in PURPOSES, "Propósito inválido"),
  phone: phoneSchema,
  verificationToken: z.string().trim().min(16, "Falta la verificación del teléfono"),
  termsAccepted: z.literal("true", { errorMap: () => ({ message: "Debes aceptar los términos y condiciones" }) }),
  dataPrivacyAccepted: z.literal("true", {
    errorMap: () => ({ message: "Debes autorizar el tratamiento de datos personales" }),
  }),
  whatsappAccepted: z.literal("true", {
    errorMap: () => ({ message: "Debes autorizar las comunicaciones por WhatsApp" }),
  }),
  marketingAccepted: z.string().optional(),
  utmSource: z.string().trim().max(100).optional(),
  utmCampaign: z.string().trim().max(150).optional(),
  ocrText: z.string().max(10_000).optional(),
  ocrData: z.string().max(4_000).optional(),
  ocrMatch: z.string().optional(),
  disbursementBank: z.string().trim().max(60).optional(),
  disbursementAccount: z.string().trim().max(60).optional(),
  address: z.string().trim().max(180).optional(),
  district: z.string().trim().max(80).optional(),
  workplace: z.string().trim().max(120).optional(),
  workAddress: z.string().trim().max(180).optional(),
  workPhone: z.string().trim().max(30).optional(),
  password: z.string().min(6, "La contraseña debe tener al menos 6 caracteres").max(80).optional(),
});

function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v : "";
}

function fileField(fd: FormData, key: string): File | null {
  const v = fd.get(key);
  if (v instanceof File && v.size > 0) return v;
  return null;
}

async function pickRoundRobinAsesor(): Promise<string | null> {
  const asesores = await db.user.findMany({
    where: { active: true, role: "asesor" },
    select: {
      id: true,
      createdAt: true,
      _count: {
        select: {
          leads: {
            where: { stage: { notIn: ["rechazado", "convertido"] } },
          },
        },
      },
    },
  });

  if (!asesores.length) return null;

  asesores.sort((a, b) => {
    const diff = a._count.leads - b._count.leads;
    if (diff !== 0) return diff;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  return asesores[0]?.id ?? null;
}

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const ipLimit = checkRateLimit(`leads:ip:${ip}`, 10, 60 * 60 * 1000);
  if (!ipLimit.allowed) {
    return fail("Has enviado demasiadas solicitudes. Intenta más tarde.", 429);
  }

  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return fail("Formato de envío inválido (se esperaba multipart/form-data)", 400);
  }

  const parsed = leadFieldsSchema.safeParse({
    firstName: str(fd, "firstName"),
    lastName: str(fd, "lastName"),
    dni: str(fd, "dni"),
    birthDate: str(fd, "birthDate"),
    email: str(fd, "email") || undefined,
    employment: str(fd, "employment"),
    monthlyIncome: str(fd, "monthlyIncome"),
    amount: str(fd, "amount"),
    installments: str(fd, "installments"),
    purpose: str(fd, "purpose"),
    phone: str(fd, "phone"),
    verificationToken: str(fd, "verificationToken"),
    termsAccepted: str(fd, "termsAccepted"),
    dataPrivacyAccepted: str(fd, "dataPrivacyAccepted"),
    whatsappAccepted: str(fd, "whatsappAccepted"),
    marketingAccepted: str(fd, "marketingAccepted") || undefined,
    utmSource: str(fd, "utmSource") || undefined,
    utmCampaign: str(fd, "utmCampaign") || undefined,
    ocrText: str(fd, "ocrText") || undefined,
    ocrData: str(fd, "ocrData") || undefined,
    ocrMatch: str(fd, "ocrMatch") || undefined,
    disbursementBank: str(fd, "disbursementBank") || undefined,
    disbursementAccount: str(fd, "disbursementAccount") || undefined,
    address: str(fd, "address") || undefined,
    district: str(fd, "district") || undefined,
    workplace: str(fd, "workplace") || undefined,
    workAddress: str(fd, "workAddress") || undefined,
    workPhone: str(fd, "workPhone") || undefined,
    password: str(fd, "password") || undefined,
  });

  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Datos inválidos", 422);
  }

  const data = parsed.data;
  const settings = await getSettings();
  const limits = getCommercialLimits(settings);
  const newClientMax = Math.min(limits.maxAmount, LENDING_DEFAULTS.newClientMaxAmount);
  if (data.amount < limits.minAmount || data.amount > newClientMax) {
    return fail(`Para tu primer préstamo el monto debe estar entre S/ ${limits.minAmount} y S/ ${newClientMax}.`, 422);
  }
  if (data.installments > 1 && (data.installments < limits.minInstallments || data.installments > limits.maxInstallments)) {
    return fail(`El plazo para créditos en cuotas es de ${limits.minInstallments} a ${limits.maxInstallments} cuotas.`, 422);
  }
  const dniFront = fileField(fd, "dniFront");
  const dniBack = fileField(fd, "dniBack");
  const selfie = fileField(fd, "selfie");

  if (!dniFront || !dniBack || !selfie) {
    return fail("Debes adjuntar las fotos del DNI (anverso y reverso) y tu selfie.", 422);
  }

  // Validar token OTP verificado del mismo teléfono en los últimos 30 min
  const thirtyMinAgo = new Date(Date.now() - 30 * 60 * 1000);
  const otp = await db.otpCode.findFirst({
    where: {
      token: data.verificationToken,
      phone: data.phone,
      verifiedAt: { gte: thirtyMinAgo },
    },
  });

  if (!otp) {
    return fail("La verificación de tu teléfono expiró. Vuelve a validar tu número.", 401);
  }

  // Invalidar el token tras verificarlo
  await db.otpCode.update({
    where: { id: otp.id },
    data: { token: null },
  });

  const birthDate = new Date(data.birthDate);
  const ocrMatch =
    data.ocrMatch === "true" ? true : data.ocrMatch === "false" ? false : null;

  // Antifraude: Central de Riesgos Interna + duplicidad cruzada (celular/cuenta/correo en otro DNI)
  const [riskCheck, crossCheck] = await Promise.all([
    checkInternalRiskBureau(data.dni, data.phone),
    detectCrossIdentityDuplicates({
      dni: data.dni,
      phone: data.phone,
      email: data.email,
      disbursementAccount: data.disbursementAccount,
    }),
  ]);

  if (riskCheck.blocked) {
    return fail(
      "No podemos procesar tu solicitud en este momento por políticas de seguridad. Comunícate con soporte para más información.",
      403,
    );
  }
  if (crossCheck.hardBlockReason) {
    return fail(crossCheck.hardBlockReason, 403);
  }

  const baseScore = scoreLead({
    amount: data.amount,
    installments: data.installments,
    monthlyIncome: data.monthlyIncome,
    employment: data.employment,
    birthDate,
    phoneVerified: true,
    hasDniFront: true,
    hasDniBack: true,
    hasSelfie: true,
    ocrMatch,
  }).score;
  const score = Math.max(0, baseScore - riskCheck.scorePenalty - crossCheck.scorePenalty);

  // Registro único: si ya tiene cuenta con contraseña en Client o Lead, debe iniciar sesión
  const [registeredClient, registeredLead] = await Promise.all([
    db.client.findUnique({ where: { dni: data.dni }, select: { id: true, passwordHash: true, emailVerifiedAt: true } }),
    db.lead.findFirst({ where: { dni: data.dni, passwordHash: { not: null } }, select: { id: true } }),
  ]);
  if (registeredClient?.passwordHash || registeredLead) {
    return fail(
      "Ya tienes una cuenta registrada con este DNI. Inicia sesión en Mi cuenta para actualizar tus datos o solicitar un préstamo.",
      409,
    );
  }
  if (registeredClient) {
    const existingLoan = await db.loan.findFirst({
      where: {
        clientId: registeredClient.id,
        status: { in: ["pendiente", "vigente", "en_mora"] },
      },
      select: { code: true },
    });
    if (existingLoan) {
      return fail(
        `Ya tienes un préstamo vigente o en revisión (${existingLoan.code}) con este DNI. Solo se permite un préstamo vigente a la vez. Ingresa a Mi cuenta para pagarlo o extenderlo.`,
        409,
      );
    }
  }

  const passwordHash = data.password ? await bcrypt.hash(data.password, 10) : null;

  // Verificar si existe un lead abierto con el mismo DNI en los últimos 15 días
  const fifteenDaysAgo = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000);
  const existingLead = await db.lead.findFirst({
    where: {
      dni: data.dni,
      stage: { notIn: ["rechazado", "convertido"] },
      createdAt: { gte: fifteenDaysAgo },
    },
    orderBy: { createdAt: "desc" },
  });

  const code = existingLead ? existingLead.code : await nextCode("lead");

  let savedFront: { path: string; mimeType: string; size: number };
  let savedBack: { path: string; mimeType: string; size: number };
  let savedSelfie: { path: string; mimeType: string; size: number };

  try {
    [savedFront, savedBack, savedSelfie] = await Promise.all([
      saveFile(dniFront, `leads/${code}`),
      saveFile(dniBack, `leads/${code}`),
      saveFile(selfie, `leads/${code}`),
    ]);
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Error al guardar las imágenes", 422);
  }

  const userAgent = req.headers.get("user-agent")?.slice(0, 300) || null;
  const source = data.utmSource?.toLowerCase() === "facebook" ? "facebook" : "portal";
  const now = new Date();
  const smtp = await resolveSmtpConfig();
  const alreadyEmailVerified =
    !smtp.configured || Boolean(existingLead?.emailVerifiedAt || registeredClient?.emailVerifiedAt);
  const emailVerifyToken = alreadyEmailVerified ? null : crypto.randomBytes(24).toString("hex");
  const emailVerifyExpiresAt = alreadyEmailVerified ? null : new Date(Date.now() + 24 * 60 * 60 * 1000);

  const lead = existingLead
    ? await db.lead.update({
        where: { id: existingLead.id },
        data: {
          firstName: data.firstName,
          lastName: data.lastName,
          birthDate,
          phone: data.phone,
          phoneVerified: true,
          email: data.email,
          ...(emailVerifyToken ? { emailVerifyToken, emailVerifyExpiresAt } : {}),
          amount: data.amount,
          installments: data.installments,
          purpose: data.purpose,
          monthlyIncome: data.monthlyIncome,
          employment: data.employment,
          address: data.address || null,
          district: data.district || null,
          workplace: data.workplace || null,
          workAddress: data.workAddress || null,
          workPhone: data.workPhone || null,
          disbursementBank: data.disbursementBank || null,
          disbursementAccount: data.disbursementAccount || null,
          score,
          utmSource: data.utmSource ?? existingLead.utmSource,
          utmCampaign: data.utmCampaign ?? existingLead.utmCampaign,
          termsVersion: TERMS_VERSION,
          termsAcceptedAt: now,
          ipAddress: ip,
          userAgent,
          ocrMatch,
          ...(passwordHash ? { passwordHash } : {}),
        },
      })
    : await db.lead.create({
        data: {
          code,
          firstName: data.firstName,
          lastName: data.lastName,
          dni: data.dni,
          birthDate,
          phone: data.phone,
          phoneVerified: true,
          email: data.email,
          emailVerifyToken,
          emailVerifyExpiresAt,
          amount: data.amount,
          installments: data.installments,
          purpose: data.purpose,
          monthlyIncome: data.monthlyIncome,
          employment: data.employment,
          address: data.address || null,
          district: data.district || null,
          workplace: data.workplace || null,
          workAddress: data.workAddress || null,
          workPhone: data.workPhone || null,
          disbursementBank: data.disbursementBank || null,
          disbursementAccount: data.disbursementAccount || null,
          stage: "nuevo",
          score,
          source,
          utmSource: data.utmSource || null,
          utmCampaign: data.utmCampaign || null,
          termsVersion: TERMS_VERSION,
          termsAcceptedAt: now,
          ipAddress: ip,
          userAgent,
          ocrMatch,
          passwordHash,
          ownerId: await pickRoundRobinAsesor(),
        },
      });

  const utilityBill = fileField(fd, "utilityBill");
  const incomeDoc = fileField(fd, "incomeDoc");
  const businessFacade = fileField(fd, "businessFacade");
  const businessInterior = fileField(fd, "businessInterior");
  const businessApplicant = fileField(fd, "businessApplicant");

  const extraDocs: { type: string; path: string; mimeType: string; size: number; leadId: string }[] = [];
  const optionalUploads: { file: File | null; type: string }[] = [
    { file: utilityBill, type: "recibo_servicio" },
    { file: incomeDoc, type: data.employment === "negocio_propio" ? "doc_negocio" : "boleta_pago" },
    { file: businessFacade, type: "negocio_fachada" },
    { file: businessInterior, type: "negocio_tienda" },
    { file: businessApplicant, type: "negocio_solicitante" },
  ];
  for (const item of optionalUploads) {
    if (!item.file) continue;
    try {
      const s = await saveFile(item.file, `leads/${code}`);
      extraDocs.push({ type: item.type, ...s, leadId: lead.id });
    } catch {
      // No bloquear solicitud por documento complementario inválido
    }
  }

  await db.document.createMany({
    data: [
      {
        type: "dni_anverso",
        path: savedFront.path,
        mimeType: savedFront.mimeType,
        size: savedFront.size,
        ocrText: data.ocrText ?? null,
        ocrData: data.ocrData ?? null,
        leadId: lead.id,
      },
      {
        type: "dni_reverso",
        path: savedBack.path,
        mimeType: savedBack.mimeType,
        size: savedBack.size,
        leadId: lead.id,
      },
      {
        type: "selfie",
        path: savedSelfie.path,
        mimeType: savedSelfie.mimeType,
        size: savedSelfie.size,
        leadId: lead.id,
      },
      ...extraDocs,
    ],
  });

  await logActivity({
    type: "sistema",
    description: existingLead
      ? "Solicitud actualizada desde el portal"
      : "Solicitud recibida desde el portal",
    leadId: lead.id,
    meta: {
      source,
      marketingAccepted: data.marketingAccepted === "true",
      ocrMatch,
    },
  });

  // Verificar si el DNI pertenece a un cliente con préstamo en mora
  const clientWithMora = await db.client.findUnique({
    where: { dni: data.dni },
    include: {
      loans: {
        where: { status: "en_mora" },
        select: { code: true },
      },
    },
  });

  if (clientWithMora && clientWithMora.loans.length > 0) {
    const loanCodes = clientWithMora.loans.map((l) => l.code).join(", ");
    await logActivity({
      type: "sistema",
      description: `Alerta: el DNI pertenece al cliente ${clientWithMora.code} con préstamo en mora (${loanCodes})`,
      leadId: lead.id,
      clientId: clientWithMora.id,
    });
  }

  await getOrCreateConversation(data.phone, {
    leadId: lead.id,
    name: `${lead.firstName} ${lead.lastName}`,
  });

  if (!existingLead) {
    await fireAutomation("lead_creado", { leadId: lead.id });
  }

  const wahaCfg = await getWahaConfig();
  const requestedFrequency = str(fd, "frequency") || undefined;
  const addressReference = str(fd, "addressReference") || undefined;
  const refName = str(fd, "referenceName") || "";
  const refRelation = str(fd, "referenceRelation") || "";
  const refPhone = str(fd, "referencePhone") || "";
  const referenceContact = refName && refPhone ? `${refName}${refRelation ? ` (${refRelation})` : ""} · ${refPhone}` : undefined;

  if (riskCheck.alerts.length > 0 || crossCheck.flags.length > 0) {
    const alertSummary = [
      ...riskCheck.alerts.map((a) => `[Central de Riesgos · ${a.severity}] ${a.reason}`),
      ...crossCheck.flags.map((f) => `[Antifraude] ${f}`),
    ].join(" | ");
    await logActivity({
      type: "sistema",
      description: `⚠️ Alertas antifraude detectadas: ${alertSummary}`,
      leadId: lead.id,
    });
  }

  if (referenceContact) {
    await logActivity({
      type: "sistema",
      description: `Referencia personal registrada: ${referenceContact}`,
      leadId: lead.id,
    });
  }

  if (addressReference) {
    const mergedAddress = [lead.address, `Ref: ${addressReference}`].filter(Boolean).join(" · ");
    await db.lead.update({ where: { id: lead.id }, data: { address: mergedAddress } }).catch(() => null);
  }
  const whatsappSummaryText = buildClientLoanConfirmMessage({
    code: lead.code,
    fullName: `${lead.firstName} ${lead.lastName}`,
    dni: lead.dni,
    phone: data.phone,
    email: data.email,
    amount: lead.amount,
    frequency: requestedFrequency,
    installments: lead.installments,
    purpose: data.purpose,
    monthlyIncome: data.monthlyIncome,
    employment: data.employment,
    address: data.address,
    addressReference,
    district: data.district,
    disbursementBank: data.disbursementBank,
    referenceContact,
  });
  const businessWhatsapp = resolveBusinessWhatsappPhone(settings, wahaCfg.adminNotifyPhone);
  const whatsappConfirmUrl = buildWhatsappConfirmUrl(businessWhatsapp, whatsappSummaryText);

  await notifyTeamViaWaha(
    `🆕 *Nueva solicitud de préstamo (${lead.code})*${riskCheck.alerts.length || crossCheck.flags.length ? " ⚠️ *ALERTA ANTIFRAUDE*" : ""}\n• Titular: ${lead.firstName} ${lead.lastName}\n• DNI: ${lead.dni}\n• Celular: ${data.phone}\n• Correo: ${data.email}\n• Monto: S/ ${lead.amount.toFixed(2)}\n• Plazo: ${requestedFrequency ? requestedFrequency.replace("_", " ") : `${lead.installments} cuota(s)`}\n• Domicilio: ${data.address || "—"}${addressReference ? `\n• Referencia: ${addressReference}` : ""}\n• Distrito: ${data.district || "—"}\n• Ingreso: ${data.monthlyIncome ? `S/ ${data.monthlyIncome.toFixed(2)}` : "—"}${referenceContact ? `\n• Ref. personal: ${referenceContact}` : ""}`,
  );

  // Enviar confirmación prioritaria por correo + notificación adicional por WhatsApp
  if (emailVerifyToken) {
    await notifyRegistrationConfirm({
      firstName: lead.firstName,
      email: data.email,
      phone: data.phone,
      verifyToken: emailVerifyToken,
      leadId: lead.id,
      clientId: registeredClient?.id,
      loanCodeOrLeadCode: lead.code,
    });
  } else {
    await notifyLeadReceived({
      firstName: lead.firstName,
      email: data.email,
      phone: data.phone,
      leadCode: lead.code,
      amount: lead.amount,
      leadId: lead.id,
    });
  }

  // Dejar la sesión del cliente iniciada automáticamente en el navegador/celular hasta que cierre sesión
  await setClientCookie({
    dni: lead.dni,
    leadId: lead.id,
    clientId: registeredClient?.id ?? null,
    name: `${lead.firstName} ${lead.lastName}`,
  });

  return ok({
    code: lead.code,
    leadId: lead.id,
    updated: Boolean(existingLead),
    requiresEmailConfirmation: Boolean(emailVerifyToken),
    email: data.email,
    whatsappConfirmUrl,
    whatsappSummaryText,
  });
}
