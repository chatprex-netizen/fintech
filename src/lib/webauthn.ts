/**
 * Autenticación biométrica WebAuthn / Passkeys (Huella digital en Android, Face ID / Touch ID en iOS)
 * sin dependencias externas, usando `node:crypto` + `jose` para retos firmados.
 */
import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

export const WEBAUTHN_CHALLENGE_COOKIE = "fintech_webauthn_challenge";
const CHALLENGE_TTL_SEC = 300; // 5 minutos

function jwtSecret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET debe tener al menos 32 caracteres");
  return new TextEncoder().encode(s);
}

export function toBase64Url(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function fromBase64Url(str: string): Buffer {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(padded, "base64");
}

export function generateChallenge(): string {
  return toBase64Url(crypto.randomBytes(32));
}

export function resolveRpConfig(req: Request): { rpId: string; origin: string; rpName: string } {
  const appUrl = process.env.APP_URL?.trim();
  const reqOrigin = req.headers.get("origin");
  const candidate = reqOrigin || appUrl || req.url;
  const parsed = new URL(candidate);
  return {
    rpId: parsed.hostname,
    origin: parsed.origin,
    rpName: "Fintech",
  };
}

export async function setChallengeCookie(payload: { challenge: string; type: "register" | "login"; dni?: string }) {
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${CHALLENGE_TTL_SEC}s`)
    .sign(jwtSecret());

  const jar = await cookies();
  jar.set(WEBAUTHN_CHALLENGE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/",
    maxAge: CHALLENGE_TTL_SEC,
  });
}

export async function consumeChallengeCookie(): Promise<{
  challenge: string;
  type: "register" | "login";
  dni?: string;
} | null> {
  const jar = await cookies();
  const token = jar.get(WEBAUTHN_CHALLENGE_COOKIE)?.value;
  jar.delete(WEBAUTHN_CHALLENGE_COOKIE);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    if (typeof payload.challenge !== "string") return null;
    return {
      challenge: payload.challenge,
      type: payload.type === "register" ? "register" : "login",
      dni: typeof payload.dni === "string" ? payload.dni : undefined,
    };
  } catch {
    return null;
  }
}

function parseClientData(clientDataJSONB64Url: string) {
  const buf = fromBase64Url(clientDataJSONB64Url);
  const parsed = JSON.parse(buf.toString("utf8")) as {
    type?: string;
    challenge?: string;
    origin?: string;
  };
  return { buf, parsed };
}

function validateAuthenticatorData(authDataBuf: Buffer, expectedRpId: string) {
  if (authDataBuf.length < 37) {
    throw new Error("authenticatorData inválido");
  }
  const rpIdHash = authDataBuf.subarray(0, 32);
  const expectedHash = crypto.createHash("sha256").update(expectedRpId).digest();
  if (!crypto.timingSafeEqual(rpIdHash, expectedHash)) {
    throw new Error("El dominio (RP ID) no coincide con el sitio actual.");
  }
  const flags = authDataBuf[32]!;
  const userPresent = (flags & 0x01) !== 0;
  if (!userPresent) {
    throw new Error("Verificación de usuario no confirmada.");
  }
  const counter = authDataBuf.readUInt32BE(33);
  return { flags, counter };
}

/** Valida el registro de una huella/passkey y verifica que la clave pública SPKI sea válida. */
export function verifyPasskeyRegistration(params: {
  clientDataJSON: string;
  authenticatorData?: string;
  publicKeySpki: string;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}) {
  const { parsed } = parseClientData(params.clientDataJSON);
  if (parsed.type !== "webauthn.create") {
    throw new Error("Tipo de credencial WebAuthn inválido.");
  }
  if (parsed.challenge !== params.expectedChallenge) {
    throw new Error("El reto de seguridad expiró o no coincide. Intenta de nuevo.");
  }
  if (parsed.origin !== params.expectedOrigin) {
    throw new Error("Origen WebAuthn no permitido.");
  }

  let counter = 0;
  if (params.authenticatorData) {
    const authBuf = fromBase64Url(params.authenticatorData);
    counter = validateAuthenticatorData(authBuf, params.expectedRpId).counter;
  }

  // Validar que la clave pública DER SPKI sea interpretable por Node crypto
  const spkiBuf = fromBase64Url(params.publicKeySpki);
  const keyObj = crypto.createPublicKey({ key: spkiBuf, format: "der", type: "spki" });
  if (keyObj.type !== "public") {
    throw new Error("Clave pública biométrica inválida.");
  }

  return {
    publicKeySpkiBase64: spkiBuf.toString("base64"),
    counter,
  };
}

/** Verifica la firma criptográfica de un inicio de sesión con huella/passkey. */
export function verifyPasskeyAssertion(params: {
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  storedPublicKeySpkiBase64: string;
  storedCounter: number;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
}) {
  const { buf: clientDataBuf, parsed } = parseClientData(params.clientDataJSON);
  if (parsed.type !== "webauthn.get") {
    throw new Error("Tipo de aserción WebAuthn inválido.");
  }
  if (parsed.challenge !== params.expectedChallenge) {
    throw new Error("El reto de seguridad expiró. Vuelve a intentar.");
  }
  if (parsed.origin !== params.expectedOrigin) {
    throw new Error("Origen WebAuthn no coincide.");
  }

  const authDataBuf = fromBase64Url(params.authenticatorData);
  const { counter } = validateAuthenticatorData(authDataBuf, params.expectedRpId);

  // Protección contra clonación de autenticador (si ambos contadores son > 0)
  if (params.storedCounter > 0 && counter > 0 && counter <= params.storedCounter) {
    throw new Error("Contador biométrico inválido.");
  }

  const clientDataHash = crypto.createHash("sha256").update(clientDataBuf).digest();
  const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
  const signatureBuf = fromBase64Url(params.signature);
  const publicKey = crypto.createPublicKey({
    key: Buffer.from(params.storedPublicKeySpkiBase64, "base64"),
    format: "der",
    type: "spki",
  });

  const valid = crypto.verify("sha256", signedPayload, publicKey, signatureBuf);
  if (!valid) {
    throw new Error("Firma biométrica inválida.");
  }

  return { valid: true, newCounter: counter };
}
