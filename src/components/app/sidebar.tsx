"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import {
  BarChart3,
  Bot,
  Calculator,
  Coins,
  HandCoins,
  Home,
  Landmark,
  LogOut,
  Menu,
  MessageCircle,
  Receipt,
  Settings,
  ShieldAlert,
  TrendingUp,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import type { SessionUser } from "@/lib/auth";
import { ROLES } from "@/lib/constants";
import { can, ROLE_HIERARCHY, type Permission } from "@/lib/permissions";
import { Avatar } from "@/components/ui/primitives";

type Counts = { leads: number; inbox: number; overdue: number; payments: number };
type NavItem = { href: string; label: string; icon: typeof Home; count?: keyof Counts; perm?: Permission };

const NAV: { group: string | null; items: NavItem[] }[] = [
  { group: null, items: [{ href: "/app", label: "Inicio", icon: Home }] },
  {
    group: "CRM",
    items: [
      { href: "/app/leads", label: "Leads", icon: Users, count: "leads", perm: "leads:read" },
      { href: "/app/clientes", label: "Clientes", icon: UserRound, perm: "clients:read" },
      { href: "/app/conversaciones", label: "Conversaciones", icon: MessageCircle, count: "inbox", perm: "inbox:use" },
    ],
  },
  {
    group: "Cartera",
    items: [
      { href: "/app/prestamos", label: "Préstamos", icon: Coins, perm: "loans:read" },
      { href: "/app/pagos", label: "Pagos", icon: Receipt, count: "payments", perm: "payments:read" },
      { href: "/app/cobranzas", label: "Cobranzas", icon: HandCoins, count: "overdue", perm: "collections:read" },
      { href: "/app/central-riesgo", label: "Central de Riesgos", icon: ShieldAlert, perm: "leads:read" },
    ],
  },
  {
    group: "Finanzas y ERP",
    items: [
      { href: "/app/tesoreria", label: "Tesorería y Caja", icon: Landmark, perm: "erp:read" },
      { href: "/app/contabilidad", label: "Contabilidad e IGV", icon: Calculator, perm: "erp:read" },
      { href: "/app/rentabilidad", label: "Rentabilidad", icon: TrendingUp, perm: "reports:read" },
    ],
  },
  {
    group: "Gestión",
    items: [
      { href: "/app/automatizaciones", label: "Automatizaciones", icon: Bot, perm: "automations:manage" },
      { href: "/app/reportes", label: "Reportes", icon: BarChart3, perm: "reports:read" },
      { href: "/app/configuracion", label: "Configuración", icon: Settings, perm: "settings:read" },
    ],
  },
];

export function Sidebar({ user, counts }: { user: SessionUser; counts: Counts }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const isActive = (href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const content = (
    <div className="flex h-full flex-col">
      <div className="p-2.5">
        <Link
          href="/app"
          onClick={() => setOpen(false)}
          className="bg-fintech-hero-gradient flex items-center gap-2.5 rounded-xl px-3 py-2 text-white shadow-sm transition-opacity hover:opacity-95"
        >
          <Image
            src="/images/fintech-hero.png"
            alt="Fintech"
            width={40}
            height={28}
            className="h-8 w-8 shrink-0 rounded-lg bg-white/15 object-contain p-0.5"
          />
          <div className="min-w-0 leading-tight">
            <div className="text-[14.5px] font-bold tracking-tight">Fintech</div>
            <div className="text-[10.5px] text-white/85">Backoffice</div>
          </div>
        </Link>
      </div>
      <nav className="scrollbar-thin flex-1 space-y-3.5 overflow-y-auto px-2.5 py-1.5">
        {NAV.map((section, i) => {
          const visibleItems = section.items.filter((it) => !it.perm || can(user.role, it.perm));
          if (visibleItems.length === 0) return null;
          return (
          <div key={i}>
            {section.group && <div className="mb-0.5 px-2 text-[11.5px] text-zinc-400">{section.group}</div>}
            <div className="space-y-0.5">
              {visibleItems.map((it) => {
                const active = isActive(it.href);
                const c = it.count ? counts[it.count] : 0;
                return (
                  <Link
                    key={it.href}
                    href={it.href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex h-8 items-center gap-2 rounded-lg px-2 text-[13px] transition-colors",
                      active ? "bg-brand-soft font-medium text-[#833AB4]" : "text-zinc-600 hover:bg-brand-soft hover:text-[#833AB4]",
                    )}
                  >
                    <it.icon className={cn("h-4 w-4 shrink-0", active ? "text-[#FD1D1D]" : "text-zinc-400")} strokeWidth={1.75} />
                    <span className="flex-1 truncate">{it.label}</span>
                    {c > 0 && (
                      <span
                        className={cn(
                          "num min-w-[20px] rounded-full px-1.5 text-center text-[11.5px]",
                          it.count === "overdue" ? "bg-red-50 text-red-600" : "bg-accent-50 text-accent-700",
                        )}
                      >
                        {c > 99 ? "99+" : c}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
          );
        })}
      </nav>
      <div className="p-2.5">
        <div className="flex items-center gap-2 rounded-lg px-2 py-1.5">
          <Avatar name={user.name} size={30} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-zinc-900">{user.name}</div>
            <div className="truncate text-[12px] text-zinc-500">
              {ROLES[user.role]} · N{ROLE_HIERARCHY[user.role]?.level ?? 1}
            </div>
          </div>
          <button onClick={logout} className="focus-ring rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" title="Cerrar sesión">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Escritorio */}
      <aside className="sticky top-0 hidden h-screen w-[216px] shrink-0 border-r border-zinc-100 bg-white lg:block">{content}</aside>

      {/* Móvil: barra superior */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-12 items-center justify-between bg-zinc-50/95 px-4 backdrop-blur lg:hidden">
        <Logo />
        <button onClick={() => setOpen(true)} className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100" aria-label="Abrir menú">
          <Menu className="h-5 w-5" />
        </button>
      </div>
      <div className="h-12 lg:hidden" />
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-zinc-900/20" onClick={() => setOpen(false)} />
          <aside className="slide-in-right absolute inset-y-0 left-0 w-[244px] bg-zinc-50">
            <button onClick={() => setOpen(false)} className="absolute right-3 top-3.5 rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100" aria-label="Cerrar menú">
              <X className="h-4 w-4" />
            </button>
            {content}
          </aside>
        </div>
      )}
    </>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/app" className={cn("flex items-center gap-2", className)}>
      <span className="bg-brand-gradient flex h-7 w-7 items-center justify-center rounded-lg text-[13px] font-semibold text-white">m</span>
      <span className="text-[15px] font-semibold tracking-tight text-zinc-900">Fintech</span>
    </Link>
  );
}
