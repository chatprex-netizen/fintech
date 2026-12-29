import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSchedule,
  calculateLoanSettlement,
  getCommercialLimits,
  maxAmountForPaidLoans,
  simulate,
  tieredMonthlyRate,
} from "../src/lib/loan";

test("buildSchedule: single payment 30d sums principal + interest + adminFee + IGV", () => {
  const start = new Date("2026-01-01T00:00:00.000Z");
  const rows = buildSchedule({
    principal: 400,
    monthlyRate: 0.18,
    installments: 1,
    frequency: "unico_mensual",
    fee: 20,
    igvRate: 0.18,
    startDate: start,
  });

  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.principal, 400);
  assert.equal(rows[0]!.interest, 72); // 400 * 0.18
  // extra = 20 + (72 + 20) * 0.18 = 20 + 16.56 = 36.56
  assert.equal(rows[0]!.extra, 36.56);
  assert.equal(rows[0]!.amount, 508.56);
  assert.equal(rows[0]!.balance, 0);
});

test("buildSchedule: monthly French schedule amortizes principal to 0", () => {
  const rows = buildSchedule({
    principal: 1000,
    monthlyRate: 0.067892,
    installments: 6,
    frequency: "mensual",
    fee: 20,
    igvRate: 0.18,
    startDate: new Date("2026-01-01T00:00:00.000Z"),
  });

  assert.equal(rows.length, 6);
  const sumPrincipal = Math.round(rows.reduce((s, r) => s + r.principal, 0) * 100) / 100;
  assert.equal(sumPrincipal, 1000);
  assert.equal(rows[rows.length - 1]!.balance, 0);
  assert.ok(rows[0]!.interest > rows[5]!.interest, "French method interest should decrease over time");
});

test("buildSchedule: weekly fixed schedule has exact principal conservation", () => {
  const rows = buildSchedule({
    principal: 600,
    monthlyRate: 0.12,
    installments: 4,
    frequency: "semanal",
    fee: 20,
    igvRate: 0.18,
    startDate: new Date("2026-01-01T00:00:00.000Z"),
  });

  assert.equal(rows.length, 4);
  const sumPrincipal = Math.round(rows.reduce((s, r) => s + r.principal, 0) * 100) / 100;
  assert.equal(sumPrincipal, 600);
});

test("calculateLoanSettlement: early payoff waives future interest and computes savings", () => {
  const start = new Date("2026-01-01T00:00:00.000Z");
  const schedule = buildSchedule({
    principal: 1000,
    monthlyRate: 0.067892,
    installments: 4,
    frequency: "mensual",
    fee: 20,
    igvRate: 0.18,
    startDate: start,
  }).map((r, idx) => ({
    id: `inst-${idx + 1}`,
    number: r.number,
    dueDate: r.dueDate,
    principal: r.principal,
    interest: r.interest,
    amount: r.amount,
    lateFee: 0,
    paidAmount: 0,
    status: "pendiente",
  }));

  // Settle 10 days after start: future installments' interest should be waived
  const settle = calculateLoanSettlement(
    { startDate: start, disbursedAt: start, igvRate: 0.18, schedule },
    new Date("2026-01-11T00:00:00.000Z"),
  );

  assert.equal(settle.pendingPrincipal, 1000);
  assert.equal(settle.lateFee, 0);
  assert.ok(settle.waivedInterest > 0, "Should waive future interest");
  assert.ok(settle.interestSavings > 0, "Should save money vs scheduled outstanding");
  assert.ok(settle.totalSettlement < settle.scheduledOutstanding);
});

test("tieredMonthlyRate and maxAmountForPaidLoans follow commercial progression", () => {
  assert.equal(tieredMonthlyRate(250, "unico_mensual"), 0.2);
  assert.equal(tieredMonthlyRate(450, "unico_quincenal"), 0.16);
  assert.equal(tieredMonthlyRate(900, "unico_semanal"), 0.1);

  assert.equal(maxAmountForPaidLoans(0), 400);
  assert.equal(maxAmountForPaidLoans(1), 600);
  assert.equal(maxAmountForPaidLoans(2), 800);
  assert.equal(maxAmountForPaidLoans(5), 1000);
  assert.equal(maxAmountForPaidLoans(0, 750), 750);
});

test("getCommercialLimits sanitizes settings and enforces 3-6 installment bounds", () => {
  const limits = getCommercialLimits({
    min_amount: "150",
    max_amount: "1200",
    min_installments: "1",
    max_installments: "12",
    monthly_rate: "0.14",
    disbursement_fee: "15",
    igv_rate: "0.18",
  });
  assert.equal(limits.minAmount, 150);
  assert.equal(limits.maxAmount, 1200);
  assert.equal(limits.minInstallments, 3);
  assert.equal(limits.maxInstallments, 6);
  assert.equal(limits.adminFee, 15);
});

test("simulate returns consistent total and TEA", () => {
  const sim = simulate(500, 1, undefined, "unico_mensual", 20, 0.18);
  assert.equal(sim.single, true);
  assert.ok(sim.total > 500);
  assert.ok(sim.tea > sim.monthlyRate);
});
