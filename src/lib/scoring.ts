import { ageFrom } from "./validation";

/**
 * Score de precalificación 0-100 (heurístico, explicable).
 * No reemplaza la evaluación del analista; sirve para priorizar el pipeline.
 */
export function scoreLead(lead: {
  amount: number;
  installments: number;
  monthlyIncome?: number | null;
  employment?: string | null;
  birthDate?: Date | null;
  phoneVerified?: boolean;
  hasDniFront?: boolean;
  hasDniBack?: boolean;
  hasSelfie?: boolean;
  ocrMatch?: boolean | null;
}) {
  const reasons: { label: string; points: number }[] = [];
  let score = 30;

  if (lead.phoneVerified) {
    score += 10;
    reasons.push({ label: "Teléfono verificado", points: 10 });
  }
  const docs = [lead.hasDniFront, lead.hasDniBack, lead.hasSelfie].filter(Boolean).length;
  if (docs) {
    score += docs * 5;
    reasons.push({ label: `${docs} documento(s) cargados`, points: docs * 5 });
  }
  if (lead.ocrMatch === true) {
    score += 10;
    reasons.push({ label: "Datos del DNI coinciden", points: 10 });
  } else if (lead.ocrMatch === false) {
    score -= 10;
    reasons.push({ label: "Datos del DNI no coinciden", points: -10 });
  }

  if (lead.monthlyIncome && lead.monthlyIncome > 0) {
    const approxPayment = lead.amount / Math.max(1, lead.installments) * 1.15;
    const ratio = approxPayment / lead.monthlyIncome;
    let pts = 0;
    if (ratio <= 0.15) pts = 20;
    else if (ratio <= 0.25) pts = 12;
    else if (ratio <= 0.35) pts = 4;
    else pts = -10;
    score += pts;
    reasons.push({ label: `Cuota ≈ ${(ratio * 100).toFixed(0)} % del ingreso`, points: pts });
  }

  const emp: Record<string, number> = { dependiente: 8, negocio_propio: 6, independiente: 4, otro: 0 };
  if (lead.employment && emp[lead.employment] !== undefined) {
    score += emp[lead.employment]!;
    if (emp[lead.employment]) reasons.push({ label: "Situación laboral", points: emp[lead.employment]! });
  }

  if (lead.birthDate) {
    const age = ageFrom(lead.birthDate);
    if (age < 18) {
      score = 0;
      reasons.push({ label: "Menor de edad", points: -100 });
    } else if (age >= 25 && age <= 60) {
      score += 5;
      reasons.push({ label: "Rango de edad", points: 5 });
    }
  }

  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons };
}

export function scoreTone(score: number | null | undefined) {
  if (score == null) return "neutral" as const;
  if (score >= 70) return "success" as const;
  if (score >= 45) return "warning" as const;
  return "danger" as const;
}
