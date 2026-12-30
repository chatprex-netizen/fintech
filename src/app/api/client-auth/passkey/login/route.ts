import { z } from "zod";
import { db } from "@/lib/db";
import { setClientCookie } from "@/lib/client-auth";
import { fail, ok, parseBody } from "@/lib/http";
import {
  consumeChallengeCookie,
  generateChallenge,
  resolveRpConfig,
  setChallengeCookie,
  verifyPasskeyAssertion,
} from "@/lib/webauthn";

const loginSchema = z.object({
  credentialId: z.string().min(10),
  clientDataJSON: z.string().min(10),
  authenticatorData: z.string().min(10),
  signature: z.string().min(10),
});

/** Emite un reto WebAuthn para iniciar sesión con huella digital / Face ID. */
export async function GET(req: Request) {
  const dniParam = new URL(req.url).searchParams.get("dni")?.replace(/\D/g, "").slice(0, 8) || "";
  const passkeys = dniParam
    ? await db.clientPasskey.findMany({
        where: { dni: dniParam },
        select: { credentialId: true },
      })
    : [];

  if (dniParam && passkeys.length === 0) {
    return fail("Este DNI aún no tiene huella digital activada. Ingresa con tu contraseña y actívala en Mi cuenta.", 404);
  }

  const challenge = generateChallenge();
  const rp = resolveRpConfig(req);
  await setChallengeCookie({ challenge, type: "login", dni: dniParam || undefined });

  return ok({
    options: {
      challenge,
      rpId: rp.rpId,
      timeout: 60000,
      userVerification: "required",
      allowCredentials: passkeys.map((p) => ({
        type: "public-key",
        id: p.credentialId,
      })),
    },
  });
}

/** Valida la firma biométrica e inicia la sesión del cliente. */
export async function POST(req: Request) {
  const parsed = await parseBody(req, loginSchema);
  if ("error" in parsed) return parsed.error;

  const challengeData = await consumeChallengeCookie();
  if (!challengeData || challengeData.type !== "login") {
    return fail("El reto biométrico expiró. Intenta nuevamente.", 400);
  }

  const passkey = await db.clientPasskey.findUnique({
    where: { credentialId: parsed.data.credentialId },
  });
  if (!passkey) {
    return fail("Dispositivo biométrico no reconocido. Ingresa con tu DNI y contraseña.", 401);
  }
  if (challengeData.dni && passkey.dni !== challengeData.dni) {
    return fail("La huella no corresponde al DNI ingresado.", 401);
  }

  const rp = resolveRpConfig(req);
  try {
    const result = verifyPasskeyAssertion({
      clientDataJSON: parsed.data.clientDataJSON,
      authenticatorData: parsed.data.authenticatorData,
      signature: parsed.data.signature,
      storedPublicKeySpkiBase64: passkey.publicKeySpki,
      storedCounter: passkey.counter,
      expectedChallenge: challengeData.challenge,
      expectedOrigin: rp.origin,
      expectedRpId: rp.rpId,
    });

    await db.clientPasskey.update({
      where: { id: passkey.id },
      data: { counter: result.newCounter, lastUsedAt: new Date() },
    });

    const [client, lead] = await Promise.all([
      db.client.findUnique({ where: { dni: passkey.dni } }),
      db.lead.findFirst({ where: { dni: passkey.dni }, orderBy: { createdAt: "desc" } }),
    ]);

    if (!client && !lead) {
      return fail("No encontramos una cuenta asociada a este dispositivo.", 404);
    }

    const name = client
      ? `${client.firstName} ${client.lastName}`
      : `${lead!.firstName} ${lead!.lastName}`;

    await setClientCookie({
      dni: passkey.dni,
      clientId: client?.id ?? null,
      leadId: lead?.id ?? null,
      name,
    });

    return ok({ ok: true, name });
  } catch (err) {
    return fail(err instanceof Error ? err.message : "No se pudo verificar tu huella digital", 401);
  }
}
