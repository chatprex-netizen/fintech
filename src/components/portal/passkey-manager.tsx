"use client";

import { useCallback, useEffect, useState } from "react";
import { Fingerprint, Trash2, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { dateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Badge } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64url.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

type PasskeyRecord = {
  id: string;
  deviceName: string;
  lastUsedAt: string | null;
  createdAt: string;
};

type RegisterOptions = {
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: PublicKeyCredentialParameters[];
  timeout: number;
  attestation: AttestationConveyancePreference;
  authenticatorSelection: AuthenticatorSelectionCriteria;
  excludeCredentials: { type: "public-key"; id: string }[];
};

export function PasskeyManager({ compact = false }: { compact?: boolean }) {
  const toast = useToast();
  const [supported, setSupported] = useState(false);
  const [loading, setLoading] = useState(true);
  const [registering, setRegistering] = useState(false);
  const [passkeys, setPasskeys] = useState<PasskeyRecord[]>([]);
  const [dismissedBanner, setDismissedBanner] = useState(false);

  const loadPasskeys = useCallback(async () => {
    try {
      const res = await api<{ passkeys: PasskeyRecord[] }>("/api/client-auth/passkey/register");
      setPasskeys(res.passkeys);
    } catch {
      // silencioso
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function check() {
      if (
        typeof window === "undefined" ||
        !window.PublicKeyCredential ||
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== "function"
      ) {
        if (active) setLoading(false);
        return;
      }
      try {
        const avail = await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        if (active) setSupported(avail);
        if (avail) await loadPasskeys();
        else if (active) setLoading(false);
      } catch {
        if (active) setLoading(false);
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, [loadPasskeys]);

  async function handleRegister() {
    setRegistering(true);
    try {
      const { options } = await api<{ options: RegisterOptions }>("/api/client-auth/passkey/register");
      const publicKey: PublicKeyCredentialCreationOptions = {
        challenge: base64UrlToUint8Array(options.challenge) as BufferSource,
        rp: options.rp,
        user: {
          id: base64UrlToUint8Array(options.user.id) as BufferSource,
          name: options.user.name,
          displayName: options.user.displayName,
        },
        pubKeyCredParams: options.pubKeyCredParams,
        timeout: options.timeout,
        attestation: options.attestation,
        authenticatorSelection: options.authenticatorSelection,
        excludeCredentials: options.excludeCredentials.map((c) => ({
          type: "public-key",
          id: base64UrlToUint8Array(c.id) as BufferSource,
        })),
      };

      const cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
      if (!cred) throw new Error("Registro cancelado por el usuario.");

      const response = cred.response as AuthenticatorAttestationResponse;
      const spki = typeof response.getPublicKey === "function" ? response.getPublicKey() : null;
      if (!spki) {
        throw new Error("Tu navegador no expone la clave pública biométrica. Actualiza Chrome o Safari.");
      }

      const authData = typeof response.getAuthenticatorData === "function" ? response.getAuthenticatorData() : null;
      const alg = typeof response.getPublicKeyAlgorithm === "function" ? response.getPublicKeyAlgorithm() : -7;

      await api("/api/client-auth/passkey/register", {
        method: "POST",
        json: {
          credentialId: bufferToBase64Url(cred.rawId),
          clientDataJSON: bufferToBase64Url(response.clientDataJSON),
          authenticatorData: authData ? bufferToBase64Url(authData) : undefined,
          publicKeySpki: bufferToBase64Url(spki),
          algorithm: alg,
        },
      });

      toast("¡Huella digital / Face ID activado en este dispositivo!");
      await loadPasskeys();
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Operación cancelada o no autorizada en tu dispositivo."
          : err instanceof Error
            ? err.message
            : "No se pudo activar el acceso con huella";
      toast(msg, "error");
    } finally {
      setRegistering(false);
    }
  }

  async function handleRemove(id: string) {
    try {
      await api(`/api/client-auth/passkey/register?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      setPasskeys((prev) => prev.filter((p) => p.id !== id));
      toast("Dispositivo biométrico eliminado");
    } catch {
      toast("No se pudo eliminar el dispositivo", "error");
    }
  }

  if (loading || !supported) return null;

  // Modo banner compacto (solo si aún no tiene huella activada)
  if (compact) {
    if (passkeys.length > 0 || dismissedBanner) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-200/80 bg-accent-50/70 px-4 py-3 text-[13px]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-600 text-white">
            <Fingerprint className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div>
            <p className="font-semibold text-zinc-900">Ingresa más rápido con tu huella o Face ID</p>
            <p className="text-[12px] text-zinc-600">
              Activa el acceso biométrico en este celular para entrar sin escribir tu contraseña.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" loading={registering} onClick={handleRegister}>
            <Fingerprint className="h-3.5 w-3.5" strokeWidth={1.75} />
            Activar huella
          </Button>
          <button
            type="button"
            onClick={() => setDismissedBanner(true)}
            className="px-2 py-1 text-[12px] text-zinc-500 hover:text-zinc-800"
          >
            Luego
          </button>
        </div>
      </div>
    );
  }

  // Modo tarjeta completa dentro de "Mis datos"
  return (
    <Card>
      <CardHeader
        title="Acceso con huella digital / Face ID"
        description="Inicia sesión en segundos desde tu celular usando el lector biométrico de tu dispositivo."
        action={
          <Button size="sm" loading={registering} onClick={handleRegister}>
            <Fingerprint className="h-4 w-4" strokeWidth={1.75} />
            {passkeys.length > 0 ? "Agregar este dispositivo" : "Activar huella digital"}
          </Button>
        }
      />

      {passkeys.length === 0 ? (
        <p className="text-[13px] text-zinc-500">
          Aún no has vinculado ningún dispositivo. Tu huella nunca sale de tu teléfono.
        </p>
      ) : (
        <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-100">
          {passkeys.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" strokeWidth={1.75} />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-900">{p.deviceName}</span>
                    <Badge tone="success">Activo</Badge>
                  </div>
                  <p className="text-[11.5px] text-zinc-500">
                    Registrado: {dateTime(p.createdAt)}
                    {p.lastUsedAt ? ` · Último uso: ${dateTime(p.lastUsedAt)}` : ""}
                  </p>
                </div>
              </div>
              <Button size="icon" variant="ghost" title="Eliminar dispositivo" onClick={() => handleRemove(p.id)}>
                <Trash2 className="h-4 w-4 text-zinc-400 hover:text-rose-600" strokeWidth={1.75} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
