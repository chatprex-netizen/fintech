export type PaymentPlatformId =
  | "yape"
  | "plin"
  | "transferencia"
  | "ligo"
  | "pagoefectivo"
  | "deposito";

export type PaymentPlatformConfig = {
  id: PaymentPlatformId;
  name: string;
  subtitle: string;
  enabled: boolean;
  accountLabel: string;
  accountValue: string;
  secondaryValue?: string;
};

export function isSettingEnabled(val: string | undefined, defaultVal = true): boolean {
  if (val === undefined || val === "") return defaultVal;
  return val === "true" || val === "1";
}

export function getPaymentPlatformsConfig(settings: Record<string, string>): PaymentPlatformConfig[] {
  const company = settings.company_name || "Fintech";
  const yape = settings.payment_yape || "999 888 777";
  const plin = settings.payment_plin || "999 888 777";
  const bank = settings.payment_bank || "BCP Soles 193-1234567-0-01";
  const cci = settings.payment_cci || "002-193-001234567001-12";
  const ligo = settings.payment_ligo || `CCI ${cci} · Cel. ${yape}`;
  const pagoefectivo =
    settings.payment_pagoefectivo || `Código CIP generado por tu asesor o recaudo ${company}`;
  const deposito = settings.payment_deposito || bank;

  return [
    {
      id: "yape",
      name: "Yape",
      subtitle: "Pago inmediato sin comisiones",
      enabled: isSettingEnabled(settings.payment_yape_enabled, true),
      accountLabel: `Yape ${company}`,
      accountValue: yape,
    },
    {
      id: "plin",
      name: "Plin",
      subtitle: "Transferencia al instante",
      enabled: isSettingEnabled(settings.payment_plin_enabled, true),
      accountLabel: `Plin ${company}`,
      accountValue: plin,
    },
    {
      id: "transferencia",
      name: "Transferencia bancaria",
      subtitle: "BCP, Interbank, BBVA, Scotiabank",
      enabled: isSettingEnabled(settings.payment_transferencia_enabled, true),
      accountLabel: "Cuenta bancaria",
      accountValue: bank,
      secondaryValue: cci,
    },
    {
      id: "ligo",
      name: "Ligo",
      subtitle: "Tarjeta o cuenta digital vía CCI",
      enabled: isSettingEnabled(settings.payment_ligo_enabled, true),
      accountLabel: "Cuenta / CCI Ligo",
      accountValue: ligo,
    },
    {
      id: "pagoefectivo",
      name: "PagoEfectivo",
      subtitle: "Código CIP en agentes y banca",
      enabled: isSettingEnabled(settings.payment_pagoefectivo_enabled, true),
      accountLabel: "Instrucciones PagoEfectivo",
      accountValue: pagoefectivo,
    },
    {
      id: "deposito",
      name: "Depósito en agente",
      subtitle: "Ventanilla o agente autorizado",
      enabled: isSettingEnabled(settings.payment_deposito_enabled, true),
      accountLabel: "Cuenta para depósito",
      accountValue: deposito,
    },
  ];
}
