import test from "node:test";
import assert from "node:assert/strict";
import {
  extractWahaPhone,
  mapWahaAckToStatus,
  normalizeWahaPhone,
  pickRandomDelayMs,
  toWahaChatId,
} from "../src/lib/waha";

test("normalizeWahaPhone normalizes Peruvian mobile numbers and strips JID/device suffixes", () => {
  assert.equal(normalizeWahaPhone("987654321"), "51987654321");
  assert.equal(normalizeWahaPhone("+51 987 654 321"), "51987654321");
  assert.equal(normalizeWahaPhone("51987654321@c.us"), "51987654321");
  assert.equal(normalizeWahaPhone("51987654321:14@s.whatsapp.net"), "51987654321");
  assert.equal(toWahaChatId("987654321"), "51987654321@c.us");
});

test("extractWahaPhone prefers real phone JIDs over @lid and ignores groups", () => {
  assert.equal(
    extractWahaPhone({
      from: "123456789012345@lid",
      _data: { key: { remoteJidAlt: "51987654321@s.whatsapp.net" } },
    }),
    "51987654321",
  );

  assert.equal(
    extractWahaPhone({
      from: "9988776655@lid",
      _data: { Info: { SenderAlt: "51912345678@s.whatsapp.net" } },
    }),
    "51912345678",
  );

  assert.equal(
    extractWahaPhone({
      from: "51911223344@c.us",
    }),
    "51911223344",
  );
});

test("mapWahaAckToStatus maps WhatsApp ACK numbers to message statuses", () => {
  assert.equal(mapWahaAckToStatus(1), "enviado");
  assert.equal(mapWahaAckToStatus(2), "entregado");
  assert.equal(mapWahaAckToStatus(3), "leido");
  assert.equal(mapWahaAckToStatus(4), "leido");
  assert.equal(mapWahaAckToStatus(0), null);
  assert.equal(mapWahaAckToStatus(undefined), null);
});

test("pickRandomDelayMs stays strictly within [10s, 30s] bounds", () => {
  for (let i = 0; i < 50; i++) {
    const ms = pickRandomDelayMs(10, 30);
    assert.ok(ms >= 10_000 && ms <= 30_000, `Expected 10000..30000 ms, got ${ms}`);
  }
});
