/**
 * Integración Culqi (Perú) para cobro automático con Yape (código de aprobación 6 dígitos).
 * Soporta modo Sandbox/Simulación local y modo Live con llaves reales de Culqi.
 */
import { getSettings } from "./records";

export type CulqiConfig = {
  mode: "sandbox" | "live";
  publicKey: string;
  secretKey: string;
  hasLiveKeys: boolean;
};

export async function getCulqiConfig(): Promise<CulqiConfig> {
  const settings = await getSettings();
  const publicKey = (settings.culqi_public_key || process.env.CULQI_PUBLIC_KEY || "").trim();
  const secretKey = (settings.culqi_secret_key || process.env.CULQI_SECRET_KEY || "").trim();
  const hasLiveKeys = Boolean(publicKey && secretKey);
  const configuredMode = settings.culqi_mode || process.env.CULQI_MODE || "sandbox";
  const mode: "sandbox" | "live" = configuredMode === "live" && hasLiveKeys ? "live" : "sandbox";
  return { mode, publicKey, secretKey, hasLiveKeys };
}

export type YapeChargeResult = {
  ok: true;
  mode: "sandbox" | "live";
  chargeId: string;
  reference: string;
  amount: number;
  message: string;
} | {
  ok: false;
  error: string;
};

export async function chargeYapeViaCulqi(input: {
  amountPen: number;
  phone: string;
  otpCode: string;
  email: string;
  loanId: string;
  loanCode: string;
  dni: string;
}): Promise<YapeChargeResult> {
  const cleanPhone = input.phone.replace(/\D/g, "").slice(-9);
  const cleanOtp = input.otpCode.replace(/\D/g, "");

  if (!/^9\d{8}$/.test(cleanPhone)) {
    return { ok: false, error: "Ingresa un número de celular Yape válido (9 dígitos, empieza con 9)." };
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    return { ok: false, error: "El código de aprobación de Yape debe tener exactamente 6 dígitos." };
  }
  if (!Number.isFinite(input.amountPen) || input.amountPen < 1) {
    return { ok: false, error: "El monto mínimo de pago es S/ 1.00." };
  }

  const amountCents = Math.round(input.amountPen * 100);
  const cfg = await getCulqiConfig();

  // Modo Sandbox / Pruebas locales
  if (cfg.mode === "sandbox") {
    if (cleanOtp === "000000") {
      return {
        ok: false,
        error: "Código de aprobación Yape expirado o rechazado (simulación Sandbox con 000000).",
      };
    }
    const suffix = `${Date.now().toString(36).toUpperCase().slice(-6)}`;
    const chargeId = `chr_sandbox_yape_${suffix}`;
    return {
      ok: true,
      mode: "sandbox",
      chargeId,
      reference: `YAPE-${suffix}`,
      amount: input.amountPen,
      message: "Pago con Yape aprobado al instante (Modo Sandbox Culqi).",
    };
  }

  // Modo Live con API oficial de Culqi v2
  try {
    // 1. Generar token Yape
    const tokenRes = await fetch("https://secure.culqi.com/v2/tokens/yape", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.publicKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        otp: cleanOtp,
        number_phone: cleanPhone,
        amount: amountCents,
      }),
    });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData?.id) {
      return {
        ok: false,
        error:
          tokenData?.user_message ||
          tokenData?.merchant_message ||
          "No se pudo validar el código de aprobación Yape. Verifica que esté vigente.",
      };
    }

    // 2. Crear cargo en Culqi
    const chargeRes = await fetch("https://api.culqi.com/v2/charges", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountCents,
        currency_code: "PEN",
        email: input.email || `cliente-${input.dni}@fintech.pe`,
        source_id: tokenData.id,
        description: `Pago préstamo ${input.loanCode} - Fintech`,
        metadata: {
          loanId: input.loanId,
          loanCode: input.loanCode,
          dni: input.dni,
        },
      }),
    });
    const chargeData = await chargeRes.json().catch(() => ({}));
    if (!chargeRes.ok || !chargeData?.id) {
      return {
        ok: false,
        error:
          chargeData?.user_message ||
          chargeData?.merchant_message ||
          "El cargo con Yape fue rechazado. Intenta con un nuevo código de aprobación.",
      };
    }

    return {
      ok: true,
      mode: "live",
      chargeId: String(chargeData.id),
      reference: String(chargeData.reference_code || chargeData.id),
      amount: input.amountPen,
      message: "Pago con Yape procesado y conciliado al instante.",
    };
  } catch (err) {
    console.error("Culqi Yape charge error:", err);
    return {
      ok: false,
      error: "Error de comunicación con la pasarela Culqi. Intenta nuevamente.",
    };
  }
}
