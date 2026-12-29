import test from "node:test";
import assert from "node:assert/strict";
import { scoreLead, scoreTone } from "../src/lib/scoring";

test("scoreLead gives high score to strong verified applicant", () => {
  const { score, reasons } = scoreLead({
    amount: 400,
    installments: 3,
    monthlyIncome: 2500,
    employment: "dependiente",
    birthDate: new Date("1992-05-15"),
    phoneVerified: true,
    hasDniFront: true,
    hasDniBack: true,
    hasSelfie: true,
    ocrMatch: true,
  });

  assert.ok(score >= 85 && score <= 100, `Expected high score, got ${score}`);
  assert.equal(scoreTone(score), "success");
  assert.ok(reasons.length >= 5);
});

test("scoreLead returns 0 for underage applicant", () => {
  const now = new Date();
  const underageBirth = new Date(now.getFullYear() - 16, now.getMonth(), now.getDate());
  const { score } = scoreLead({
    amount: 300,
    installments: 3,
    monthlyIncome: 2000,
    birthDate: underageBirth,
    phoneVerified: true,
  });

  assert.equal(score, 0);
  assert.equal(scoreTone(score), "danger");
});

test("scoreLead penalizes OCR mismatch and high debt-to-income ratio", () => {
  const good = scoreLead({
    amount: 400,
    installments: 4,
    monthlyIncome: 2000,
    ocrMatch: true,
  });
  const risky = scoreLead({
    amount: 900,
    installments: 1,
    monthlyIncome: 1000,
    ocrMatch: false,
  });

  assert.ok(risky.score < good.score);
  assert.equal(scoreTone(null), "neutral");
});
