/**
 * Generación de constancia criptográfica SHA-256 para aceptación electrónica de contratos
 * (respaldo legal conforme a Ley N.º 29571 y Ley N.º 29733 en Perú).
 */
import crypto from "node:crypto";

export type ElectronicSealInput = {
  loanCode: string;
  clientDni: string;
  principal: number;
  totalAmount: number;
  startDateIso: string;
  termsVersion?: string | null;
  termsAcceptedAtIso?: string | null;
  ipAddress?: string | null;
};

export function buildElectronicSignatureSeal(input: ElectronicSealInput): {
  sealCode: string;
  sha256: string;
} {
  const canonical = [
    `loan=${input.loanCode}`,
    `dni=${input.clientDni}`,
    `principal=${input.principal.toFixed(2)}`,
    `total=${input.totalAmount.toFixed(2)}`,
    `start=${input.startDateIso}`,
    `terms=${input.termsVersion || "v1"}`,
    `accepted=${input.termsAcceptedAtIso || input.startDateIso}`,
    `ip=${input.ipAddress || "verified-portal"}`,
  ].join("|");

  const sha256 = crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
  const sealCode = `FINTECH-SIG-${sha256.slice(0, 12).toUpperCase()}`;
  return { sealCode, sha256 };
}
