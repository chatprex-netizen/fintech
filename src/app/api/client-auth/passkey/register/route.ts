import { z } from "zod";
import { db } from "@/lib/db";
import { apiClientSession } from "@/lib/client-auth";
import { fail, ok, parseBody } from "@/lib/http";
import {
  consumeChallengeCookie,
  generateChallenge,
  resolveRpConfig,
  setChallengeCookie,
  toBase64Url,
  verifyPasskeyRegistration,
} from "@/lib/webauthn";

const registerSchema = z.object({
  credentialId: z.string().min(10),
  clientDataJSON: z.string().min(10),
  authenticatorData: z.string().optional(),
  publicKeySpki: z.string().min(20),
  algorithm: z.number().int().optional(),
  deviceName: z.string().max(80).optional(),
});

/** Devuelve los dispositivos biométricos registrados del cliente y un nuevo reto WebAuthn. */
export async function GET(req: Request) {
  const session = await apiClientSession();
  if (session instanceof Response) return session;

  const existing = await db.clientPasskey.findMany({
    where: { dni: session.dni },
    orderBy: { createdAt: "desc" },
    select: { id: true, credentialId: true, deviceName: true, lastUsedAt: true, createdAt: true },
  });

  const challenge = generateChallenge();
  const rp = resolveRpConfig(req);
  await setChallengeCookie({ challenge, type: "register", dni: session.dni });

  return ok({
    passkeys: existing.map((p) => ({
      id: p.id,
      deviceName: p.deviceName,
      lastUsedAt: p.lastUsedAt ? p.lastUsedAt.toISOString() : null,
      createdAt: p.createdAt.toISOString(),
    })),
    options: {
      challenge,
      rp: { id: rp.rpId, name: rp.rpName },
      user: {
        id: toBase64Url(Buffer.from(`client:${session.dni}`, "utf8")),
        name: session.dni,
        displayName: session.name || `Cliente ${session.dni}`,
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 }, // ES256 (Android/iOS estándar)
        { type: "public-key", alg: -257 }, // RS256
      ],
      timeout: 60000,
      attestation: "none",
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
      },
      excludeCredentials: existing.map((p) => ({
        type: "public-key",
        id: p.credentialId,
      })),
    },
  });
}

/** Verifica y registra la llave pública biométrica (huella / Face ID) para el cliente actual. */
export async function POST(req: Request) {
  const session = await apiClientSession();
  if (session instanceof Response) return session;

  const parsed = await parseBody(req, registerSchema);
  if ("error" in parsed) return parsed.error;

  const challengeData = await consumeChallengeCookie();
  if (!challengeData || challengeData.type !== "register" || challengeData.dni !== session.dni) {
    return fail("El reto biométrico expiró. Intenta activar la huella nuevamente.", 400);
  }

  const rp = resolveRpConfig(req);
  try {
    const verified = verifyPasskeyRegistration({
      clientDataJSON: parsed.data.clientDataJSON,
      authenticatorData: parsed.data.authenticatorData,
      publicKeySpki: parsed.data.publicKeySpki,
      expectedChallenge: challengeData.challenge,
      expectedOrigin: rp.origin,
      expectedRpId: rp.rpId,
    });

    const ua = req.headers.get("user-agent") || "";
    const inferredDevice = /iphone|ipad/i.test(ua)
      ? "iPhone / Face ID"
      : /android/i.test(ua)
        ? "Android / Huella digital"
        : /windows/i.test(ua)
          ? "Windows Hello"
          : /macintosh/i.test(ua)
            ? "Mac / Touch ID"
            : "Dispositivo móvil";

    const created = await db.clientPasskey.upsert({
      where: { credentialId: parsed.data.credentialId },
      update: {
        publicKeySpki: verified.publicKeySpkiBase64,
        algorithm: parsed.data.algorithm ?? -7,
        counter: verified.counter,
        deviceName: parsed.data.deviceName?.trim() || inferredDevice,
      },
      create: {
        dni: session.dni,
        credentialId: parsed.data.credentialId,
        publicKeySpki: verified.publicKeySpkiBase64,
        algorithm: parsed.data.algorithm ?? -7,
        counter: verified.counter,
        deviceName: parsed.data.deviceName?.trim() || inferredDevice,
      },
    });

    return ok(
      {
        ok: true,
        passkey: {
          id: created.id,
          deviceName: created.deviceName,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (err) {
    return fail(err instanceof Error ? err.message : "No se pudo registrar la huella digital", 400);
  }
}

/** Elimina un dispositivo biométrico registrado por el cliente. */
export async function DELETE(req: Request) {
  const session = await apiClientSession();
  if (session instanceof Response) return session;

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return fail("ID de dispositivo requerido", 400);

  await db.clientPasskey.deleteMany({
    where: { id, dni: session.dni },
  });

  return ok({ ok: true });
}
