"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileText,
  Home,
  Menu,
  PlusCircle,
  Receipt,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { ChatWebWidget } from "./chatweb-widget";

export function PortalLogo({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <Link href="/" className={cn("inline-flex items-center gap-2", className)}>
      <span className="bg-brand-gradient flex h-7 w-7 items-center justify-center rounded-lg text-[13px] font-semibold text-white">
        F
      </span>
      <span
        className={cn(
          "text-[15px] font-semibold tracking-tight",
          light ? "text-white" : "text-zinc-900",
        )}
      >
        Fintech
      </span>
    </Link>
  );
}

const MOBILE_TABS = [
  { href: "/", label: "Inicio", icon: Home },
  { href: "/solicitar", label: "Solicitar", icon: PlusCircle },
  { href: "/pagar", label: "Pagar", icon: Receipt },
  { href: "/cuenta", label: "Mi cuenta", icon: UserRound },
] as const;

export function PortalHeader({ showLogin = true }: { showLogin?: boolean }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-8">
          <PortalLogo />

          {showLogin && (
            <>
              {/* Navegación escritorio */}
              <nav className="hidden items-center gap-2 md:flex">
                <Link
                  href="/solicitar"
                  className="bg-brand-gradient-pill rounded-lg px-3.5 py-1.5 text-[13.5px] font-medium text-white transition-opacity hover:opacity-95"
                >
                  Registrarme
                </Link>
                <Link
                  href="/pagar"
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition-colors",
                    pathname === "/pagar"
                      ? "bg-zinc-100 text-zinc-900"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900",
                  )}
                >
                  Reportar pago
                </Link>
                <Link
                  href="/cuenta"
                  className={cn(
                    "rounded-lg px-3.5 py-1.5 text-[13.5px] font-medium transition-colors",
                    pathname.startsWith("/cuenta")
                      ? "bg-accent-600 text-white"
                      : "bg-zinc-100 text-zinc-900 hover:bg-zinc-200/70",
                  )}
                >
                  Mi cuenta
                </Link>
              </nav>

              {/* Controles móvil tipo app */}
              <div className="flex items-center gap-2 md:hidden">
                <Link
                  href="/solicitar"
                  className="bg-brand-gradient-pill rounded-lg px-3 py-1.5 text-[13px] font-medium text-white"
                >
                  Solicitar
                </Link>
                <button
                  type="button"
                  aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-800 transition-colors hover:bg-zinc-200/70"
                >
                  {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Menú desplegable hamburguesa */}
        {showLogin && menuOpen && (
          <div className="bg-white px-4 pb-5 pt-2 md:hidden">
            <nav className="mx-auto max-w-5xl space-y-1">
              {[
                { href: "/", label: "Inicio", icon: Home },
                { href: "/solicitar", label: "Registrarme y solicitar", icon: PlusCircle },
                { href: "/pagar", label: "Reportar pago / voucher", icon: Receipt },
                { href: "/cuenta", label: "Mi cuenta", icon: UserRound },
                { href: "/terminos", label: "Términos y condiciones", icon: FileText },
                { href: "/privacidad", label: "Política de privacidad", icon: ShieldCheck },
                { href: "/login", label: "Acceso equipo / asesores", icon: Users },
              ].map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-medium transition-colors",
                      active
                        ? "bg-accent-50 text-accent-700"
                        : "text-zinc-700 hover:bg-zinc-100",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        )}
      </header>

      {/* Barra inferior fija tipo app móvil */}
      {showLogin && (
        <nav
          aria-label="Navegación móvil"
          className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 bg-white/95 px-2 py-1.5 backdrop-blur md:hidden"
        >
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-medium transition-colors",
                  active ? "text-accent-600" : "text-zinc-500 hover:text-zinc-900",
                )}
              >
                <Icon className="h-4 w-4" strokeWidth={active ? 2.1 : 1.75} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}

export function PortalFooter() {
  return (
    <footer className="mt-16 bg-zinc-950 pb-20 text-zinc-300 md:pb-0">
      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <PortalLogo light />
              <span className="text-zinc-600">·</span>
              <span className="text-[13px] text-zinc-400">Tu amigo de confianza · #Fintech</span>
            </div>
            <p className="text-[12.5px] text-zinc-400">
              Con Fintech, un imprevisto no te detiene. Inclusión y acceso progresivo al crédito.
            </p>
          </div>

          <div className="flex items-center gap-2.5" aria-label="Redes sociales">
            <a
              href="https://facebook.com"
              target="_blank"
              rel="noreferrer"
              aria-label="Facebook"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-zinc-300 transition-colors hover:bg-accent-600 hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.6-1.5h1.6V4.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1V11H7.7v3h2.6v8h3.2z" />
              </svg>
            </a>
            <a
              href="https://instagram.com"
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-zinc-300 transition-colors hover:bg-accent-600 hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="5" />
                <circle cx="12" cy="12" r="4" />
                <circle cx="17.5" cy="6.5" r="1" className="fill-current stroke-none" />
              </svg>
            </a>
            <a
              href="https://tiktok.com"
              target="_blank"
              rel="noreferrer"
              aria-label="TikTok"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-zinc-300 transition-colors hover:bg-accent-600 hover:text-white"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M19.3 6.5a4.8 4.8 0 0 1-3.3-1.3 4.8 4.8 0 0 1-1.3-3.2h-3.1v13.1a2.7 2.7 0 1 1-2.7-2.7c.3 0 .6 0 .9.1V9.3a6 6 0 0 0-.9-.1 5.9 5.9 0 1 0 5.9 5.9V8.5a7.9 7.9 0 0 0 4.5 1.4V6.5z" />
              </svg>
            </a>
            <a
              href="https://wa.me/51999888777"
              target="_blank"
              rel="noreferrer"
              aria-label="WhatsApp"
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-mint-400 transition-colors hover:bg-mint-500 hover:text-zinc-950"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.6 14.1c-.2.7-1.3 1.2-1.9 1.3-.5.1-1.1.1-1.8-.1-.4-.1-1-.3-1.7-.6-3-1.3-5-4.4-5.1-4.6-.1-.2-1.2-1.6-1.2-3 0-1.4.7-2.1 1-2.4.2-.3.6-.3.8-.3h.6c.2 0 .5 0 .7.6.3.6.9 2.1 1 2.2.1.2.1.3 0 .5l-.4.6c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.8-.9c.2-.2.4-.2.7-.1l2 .9c.2.1.4.2.5.4.1.2.1.8-.1 1.5z" />
              </svg>
            </a>
          </div>
        </div>

        <div className="my-6 h-px bg-zinc-800" />

        <div className="flex flex-col gap-3 text-[13px] text-zinc-400 sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} Fintech. Todos los derechos reservados.</span>
          <nav aria-label="Enlaces legales" className="flex flex-wrap items-center gap-6">
            <Link href="/terminos" className="text-zinc-300 transition-colors hover:text-mint-400">
              Términos y condiciones
            </Link>
            <Link href="/privacidad" className="text-zinc-300 transition-colors hover:text-mint-400">
              Política de privacidad
            </Link>
            <Link href="/login" className="text-zinc-300 transition-colors hover:text-mint-400">
              Acceso asesores
            </Link>
          </nav>
        </div>
      </div>
      <ChatWebWidget />
    </footer>
  );
}
