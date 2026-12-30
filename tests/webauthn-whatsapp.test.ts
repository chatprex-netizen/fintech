import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  toBase64Url,
  verifyPasskeyAssertion,
  verifyPasskeyRegistration,
} from "../src/lib/webauthn";
import {
  buildClientLoanConfirmMessage,
  buildWhatsappConfirmUrl,
} from "../src/lib/whatsapp-confirm";

function makeAuthData(rpId: string, counter: number): Buffer {
  const rpIdHash = crypto.createHash("sha256").update(rpId).digest();
  const flags = Buffer.from([0x05]); // UP (0x01) + UV (0x04)
  const signCount = Buffer.alloc(4);
  signCount.writeUInt32BE(counter, 0);
  return Buffer.concat([rpIdHash, flags, signCount]);
}

test("WebAuthn registration and assertion verify real ES256 signatures and reject tampering", () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const rpId = "fintech.example.com";
  const origin = "https://fintech.example.com";
  const regChallenge = toBase64Url(crypto.randomBytes(32));

  const regClientData = toBase64Url(
    Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: regChallenge, origin }), "utf8"),
  );
  const regAuthData = makeAuthData(rpId, 1);

  const reg = verifyPasskeyRegistration({
    clientDataJSON: regClientData,
    authenticatorData: toBase64Url(regAuthData),
    publicKeySpki: toBase64Url(spkiDer),
    expectedChallenge: regChallenge,
    expectedOrigin: origin,
    expectedRpId: rpId,
  });
  assert.equal(reg.counter, 1);

  // Now perform assertion login
  const loginChallenge = toBase64Url(crypto.randomBytes(32));
  const loginClientDataBuf = Buffer.from(
    JSON.stringify({ type: "webauthn.get", challenge: loginChallenge, origin }),
    "utf8",
  );
  const loginAuthData = makeAuthData(rpId, 2);
  const signedPayload = Buffer.concat([
    loginAuthData,
    crypto.createHash("sha256").update(loginClientDataBuf).digest(),
  ]);
  const signature = crypto.sign("sha256", signedPayload, privateKey);

  const auth = verifyPasskeyAssertion({
    clientDataJSON: toBase64Url(loginClientDataBuf),
    authenticatorData: toBase64Url(loginAuthData),
    signature: toBase64Url(signature),
    storedPublicKeySpkiBase64: reg.publicKeySpkiBase64,
    storedCounter: reg.counter,
    expectedChallenge: loginChallenge,
    expectedOrigin: origin,
    expectedRpId: rpId,
  });
  assert.equal(auth.valid, true);
  assert.equal(auth.newCounter, 2);

  // Wrong challenge must fail
  assert.throws(() => {
    verifyPasskeyAssertion({
      clientDataJSON: toBase64Url(loginClientDataBuf),
      authenticatorData: toBase64Url(loginAuthData),
      signature: toBase64Url(signature),
      storedPublicKeySpkiBase64: reg.publicKeySpkiBase64,
      storedCounter: reg.counter,
      expectedChallenge: "wrong-challenge",
      expectedOrigin: origin,
      expectedRpId: rpId,
    });
  }, /reto de seguridad/i);
});

test("buildClientLoanConfirmMessage and buildWhatsappConfirmUrl include client data, amount, and term", () => {
  const msg = buildClientLoanConfirmMessage({
    code: "L-000042",
    fullName: "María Quispe",
    dni: "45678912",
    phone: "51987654321",
    email: "maria@example.com",
    amount: 400,
    frequency: "unico_mensual",
    purpose: "negocio",
    monthlyIncome: 2500,
    employment: "dependiente",
    district: "Miraflores",
    disbursementBank: "BCP",
  });

  assert.match(msg, /L-000042/);
  assert.match(msg, /María Quispe/);
  assert.match(msg, /45678912/);
  assert.match(msg, /S\/ 400\.00/);
  assert.match(msg, /30 días/);
  assert.match(msg, /Miraflores/);
  assert.match(msg, /BCP/);

  const url = buildWhatsappConfirmUrl("987654321", msg);
  assert.ok(url?.startsWith("https://wa.me/51987654321?text="));
  assert.equal(buildWhatsappConfirmUrl("", msg), null);
});
