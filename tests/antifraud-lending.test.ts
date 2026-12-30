import test from "node:test";
import assert from "node:assert/strict";
import { eligiblePaidLoansForScaling, maxAmountForPaidLoans } from "../src/lib/loan";
import { normalizePaymentReference } from "../src/lib/antifraud";
import { buildElectronicSignatureSeal } from "../src/lib/legal-signature";
import { resolveBusinessWhatsappPhone } from "../src/lib/whatsapp-confirm";

test("eligiblePaidLoansForScaling excludes paid loans with severe late payments (>5 days)", () => {
  const loans = [
    // Punctual paid loan (paid 1 day early)
    {
      status: "pagado",
      schedule: [{ dueDate: "2026-02-01T00:00:00Z", paidAt: "2026-01-31T00:00:00Z" }],
    },
    // Late paid loan (paid 12 days late -> must NOT count toward scaling)
    {
      status: "pagado",
      schedule: [{ dueDate: "2026-03-01T00:00:00Z", paidAt: "2026-03-13T00:00:00Z" }],
    },
    // Still active loan -> must NOT count
    {
      status: "vigente",
      schedule: [{ dueDate: "2026-04-01T00:00:00Z", paidAt: null }],
    },
  ];

  const eligible = eligiblePaidLoansForScaling(loans, 5);
  assert.equal(eligible, 1);
  assert.equal(maxAmountForPaidLoans(eligible), 600);
});

test("normalizePaymentReference normalizes Yape/Plin/bank operation strings", () => {
  assert.equal(normalizePaymentReference("op-482 910"), "OP482910");
  assert.equal(normalizePaymentReference(" 00123456 "), "00123456");
  assert.equal(normalizePaymentReference(null), "");
});

test("buildElectronicSignatureSeal is deterministic and tamper-evident", () => {
  const base = {
    loanCode: "P-000123",
    clientDni: "45678912",
    principal: 400,
    totalAmount: 508.56,
    startDateIso: "2026-12-30T10:00:00.000Z",
    termsVersion: "2026-12",
    termsAcceptedAtIso: "2026-12-30T09:55:00.000Z",
    ipAddress: "190.232.10.5",
  };
  const s1 = buildElectronicSignatureSeal(base);
  const s2 = buildElectronicSignatureSeal(base);
  const tampered = buildElectronicSignatureSeal({ ...base, principal: 500 });

  assert.equal(s1.sealCode, s2.sealCode);
  assert.equal(s1.sha256, s2.sha256);
  assert.match(s1.sealCode, /^FINTECH-SIG-[A-F0-9]{12}$/);
  assert.notEqual(s1.sha256, tampered.sha256);
});

test("resolveBusinessWhatsappPhone falls back cleanly across settings", () => {
  assert.equal(
    resolveBusinessWhatsappPhone({ waha_connected_phone: "51987654321", payment_yape: "911222333" }),
    "51987654321",
  );
  assert.equal(
    resolveBusinessWhatsappPhone({ payment_yape: "911 222 333" }),
    "51911222333",
  );
  assert.equal(
    resolveBusinessWhatsappPhone({ company_phone: "999888777" }, "51900111222"),
    "51900111222",
  );
});
