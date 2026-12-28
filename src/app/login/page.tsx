"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("admin@fintech.pe");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api("/api/auth/login", { method: "POST", json: { email, password } });
      router.push(params.get("next") || "/app");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Correo">
        <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </Field>
      <Field label="Contraseña" error={error}>
        <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
      </Field>
      <Button type="submit" size="lg" className="w-full justify-center" loading={loading}>
        Ingresar
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="bg-brand-soft flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-8 flex items-center justify-center gap-2">
          <span className="bg-brand-gradient flex h-8 w-8 items-center justify-center rounded-lg text-[14px] font-semibold text-white">m</span>
          <span className="text-[17px] font-semibold tracking-tight text-zinc-900">Fintech</span>
        </Link>
        <div className="surface p-7">
          <h1 className="text-[18px] font-semibold tracking-tight">Ingresa a tu espacio</h1>
          <p className="mb-6 mt-1 text-[13.5px] text-zinc-500">Acceso para el equipo comercial, cobranzas y analistas.</p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
        <p className="mt-6 text-center text-[12px] text-zinc-400">
          Demo (clave Fintech2026): admin@fintech.pe · analista@fintech.pe · cobranza@fintech.pe · caja@fintech.pe
        </p>
      </div>
    </div>
  );
}
