import test from "node:test";
import assert from "node:assert/strict";
import { parseBankAmount, reconcileBankLines } from "../src/lib/reconcile";

test("parseBankAmount parses Peruvian bank and Yape/Plin currency strings", () => {
  assert.equal(parseBankAmount("S/ 180.00"), 180);
  assert.equal(parseBankAmount("PEN 1,250.50"), 1250.5);
  assert.equal(parseBankAmount("1.250,50"), 1250.5);
  assert.equal(parseBankAmount("-250,75"), 250.75);
  assert.equal(parseBankAmount("19/12/2026"), null);
  assert.equal(parseBankAmount("YAPE MARIA"), null);
});

test("reconcileBankLines skips headers, matches by reference and client+amount without duplicating", () => {
  const csv = [
    "fecha;operacion;descripcion;monto",
    "19/12/2026;OP482910;YAPE MARIA QUISPE;S/ 180.00",
    "19/12/2026;991204;TRANSF BCP CARLOS LOPEZ;250.00",
    "19/12/2026;UNMATCHED;DEPOSITO DESCONOCIDO;99.00",
  ].join("\n");

  const summary = reconcileBankLines(csv, [
    {
      id: "pay-1",
      loanCode: "P-000010",
      clientName: "Maria Quispe",
      amount: 180,
      reference: "OP482910",
      status: "pendiente_verificacion",
    },
    {
      id: "pay-2",
      loanCode: "P-000011",
      clientName: "Carlos Lopez",
      amount: 250,
      reference: null,
      status: "verificado",
    },
  ]);

  assert.equal(summary.totalLines, 3);
  assert.equal(summary.matchedCount, 2);
  assert.equal(summary.unmatchedCount, 1);
  assert.equal(summary.matchedTotal, 430);
  assert.equal(summary.unmatchedTotal, 99);
  assert.equal(summary.pendingVerifyCount, 1);
  assert.equal(summary.results[0]!.confidence, "high");
  assert.equal(summary.results[1]!.confidence, "medium");
  assert.equal(summary.results[2]!.matchedPayment, null);
});
