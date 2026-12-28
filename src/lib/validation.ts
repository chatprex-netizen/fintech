import { z } from "zod";

/** Normaliza un celular peruano a 51XXXXXXXXX. Devuelve null si no es válido. */
export function normalizePhone(input: string): string | null {
  const d = (input || "").replace(/\D/g, "");
  if (/^9\d{8}$/.test(d)) return `51${d}`;
  if (/^519\d{8}$/.test(d)) return d;
  // Otros países: aceptar E.164 de 10 a 15 dígitos
  if (/^\d{10,15}$/.test(d) && !d.startsWith("0")) return d;
  return null;
}

export function isValidDni(dni: string) {
  return /^\d{8}$/.test(dni);
}

export const dniSchema = z.string().regex(/^\d{8}$/, "El DNI debe tener 8 dígitos");
export const phoneSchema = z
  .string()
  .transform((v, ctx) => {
    const p = normalizePhone(v);
    if (!p) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Número de celular inválido" });
      return z.NEVER;
    }
    return p;
  });

export function ageFrom(birth: Date) {
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
  return age;
}
