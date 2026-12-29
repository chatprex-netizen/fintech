/**
 * Lógica pura de conciliación de extractos bancarios peruanos (BCP, Interbank, BBVA, Yape, Plin).
 * Soporta separadores `;`, `,` o tabulación, prefijos `S/` / `PEN`, y formatos de miles/decimales.
 */

export type ReconcilePaymentCandidate = {
  id: string;
  loanCode: string;
  clientName?: string;
  amount: number;
  reference: string | null;
  status: string;
};

export type ReconcileLineResult = {
  raw: string;
  amount: number | null;
  confidence: "high" | "medium" | "none";
  matchedPayment: ReconcilePaymentCandidate | null;
};

export type ReconcileSummary = {
  totalLines: number;
  matchedCount: number;
  unmatchedCount: number;
  matchedTotal: number;
  unmatchedTotal: number;
  pendingVerifyCount: number;
  results: ReconcileLineResult[];
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Extrae un monto numérico de una celda de extracto (soporta `S/ 1,250.50`, `250,00`, `-180.00`). */
export function parseBankAmount(cell: string): number | null {
  const cleaned = cell
    .replace(/S\/\.?/gi, "")
    .replace(/PEN/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned) return null;

  // Descartar fechas o códigos largos que no parecen montos
  if (/[/:]/.test(cleaned)) return null;

  // Formato con coma decimal y punto de miles: 1.250,50 -> 1250.50
  let normalized = cleaned;
  if (/^-?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(cleaned)) {
    // Formato con coma de miles y punto decimal: 1,250.50 -> 1250.50
    normalized = cleaned.replace(/,/g, "");
  } else if (/^-?\d+,\d{1,2}$/.test(cleaned)) {
    // Coma decimal simple: 180,50 -> 180.50
    normalized = cleaned.replace(",", ".");
  }

  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const val = Math.abs(Number(normalized));
  if (!Number.isFinite(val) || val <= 0 || val > 10_000_000) return null;
  return round2(val);
}

function isHeaderLine(line: string): boolean {
  const lower = line.toLowerCase();
  const headerKeywords = ["fecha", "operacion", "operación", "descripcion", "descripción", "monto", "importe", "saldo"];
  const hits = headerKeywords.filter((k) => lower.includes(k)).length;
  return hits >= 2;
}

/** Cruza las líneas del extracto contra pagos candidatos sin duplicar un mismo pago en dos líneas. */
export function reconcileBankLines(
  csvText: string,
  payments: ReconcilePaymentCandidate[],
): ReconcileSummary {
  const rawLines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !isHeaderLine(l));

  const usedPaymentIds = new Set<string>();

  const results: ReconcileLineResult[] = rawLines.map((line) => {
    const cols = line.split(/[;,\t]+/).map((c) => c.trim());
    // Buscar monto preferentemente desde las últimas columnas (estándar en extractos bancarios)
    let parsedAmount: number | null = null;
    for (let i = cols.length - 1; i >= 0; i--) {
      const candidate = parseBankAmount(cols[i]!);
      if (candidate !== null) {
        parsedAmount = candidate;
        break;
      }
    }

    const lineLower = line.toLowerCase();
    let matched: ReconcilePaymentCandidate | null = null;
    let confidence: "high" | "medium" | "none" = "none";

    // 1. Coincidencia de alta confianza: N.º de referencia/operación (y monto compatible si existe)
    for (const p of payments) {
      if (usedPaymentIds.has(p.id)) continue;
      const ref = p.reference?.trim();
      if (ref && ref.length >= 3 && lineLower.includes(ref.toLowerCase())) {
        const amtOk = parsedAmount === null || Math.abs(p.amount - parsedAmount) < 0.05;
        if (amtOk) {
          matched = p;
          confidence = "high";
          break;
        }
      }
    }

    // 2. Coincidencia media: código de préstamo + monto, o nombre del cliente + monto exacto
    if (!matched && parsedAmount !== null) {
      for (const p of payments) {
        if (usedPaymentIds.has(p.id)) continue;
        if (Math.abs(p.amount - parsedAmount) >= 0.05) continue;
        const codeHit = lineLower.includes(p.loanCode.toLowerCase());
        const nameTokens = (p.clientName ?? "")
          .toLowerCase()
          .split(/\s+/)
          .filter((t) => t.length >= 4);
        const nameHit = nameTokens.length > 0 && nameTokens.some((t) => lineLower.includes(t));
        if (codeHit || nameHit) {
          matched = p;
          confidence = "medium";
          break;
        }
      }
    }

    if (matched) usedPaymentIds.add(matched.id);

    return {
      raw: line,
      amount: parsedAmount,
      confidence,
      matchedPayment: matched,
    };
  });

  const matchedRows = results.filter((r) => r.matchedPayment !== null);
  const unmatchedRows = results.filter((r) => r.matchedPayment === null);

  return {
    totalLines: results.length,
    matchedCount: matchedRows.length,
    unmatchedCount: unmatchedRows.length,
    matchedTotal: round2(matchedRows.reduce((s, r) => s + (r.matchedPayment?.amount ?? 0), 0)),
    unmatchedTotal: round2(unmatchedRows.reduce((s, r) => s + (r.amount ?? 0), 0)),
    pendingVerifyCount: matchedRows.filter((r) => r.matchedPayment?.status === "pendiente_verificacion").length,
    results,
  };
}
