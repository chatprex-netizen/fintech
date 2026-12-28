import type { Role } from "./constants";

export type Permission =
  | "leads:read"
  | "leads:write"
  | "leads:approve"
  | "clients:read"
  | "clients:write"
  | "loans:read"
  | "loans:create"
  | "loans:disburse"
  | "loans:cancel"
  | "payments:read"
  | "payments:verify"
  | "payments:register"
  | "collections:read"
  | "collections:manage"
  | "inbox:use"
  | "automations:manage"
  | "reports:read"
  | "settings:read"
  | "settings:manage"
  | "erp:read"
  | "erp:treasury"
  | "erp:expenses";

export const ROLE_HIERARCHY: Record<Role, { level: number; summary: string }> = {
  admin: {
    level: 4,
    summary: "Control total del sistema, usuarios, configuración y aprobaciones.",
  },
  supervisor: {
    level: 3,
    summary: "Supervisión de equipo comercial, evaluación de leads, rentabilidad y cobranzas.",
  },
  analista: {
    level: 3,
    summary: "Evaluación de leads, conversión, creación de préstamos y todas las funciones de cobranzas.",
  },
  cobranza: {
    level: 2,
    summary: "Gestión de mora, promesas de pago, recordatorios, inbox y verificación de abonos.",
  },
  caja: {
    level: 1,
    summary: "Desembolsos de préstamos aprobados y verificación/confirmación de vouchers de pago.",
  },
  asesor: {
    level: 2,
    summary: "Seguimiento comercial de leads e inbox de WhatsApp.",
  },
};

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: [
    "leads:read",
    "leads:write",
    "leads:approve",
    "clients:read",
    "clients:write",
    "loans:read",
    "loans:create",
    "loans:disburse",
    "loans:cancel",
    "payments:read",
    "payments:verify",
    "payments:register",
    "collections:read",
    "collections:manage",
    "inbox:use",
    "automations:manage",
    "reports:read",
    "settings:read",
    "settings:manage",
    "erp:read",
    "erp:treasury",
    "erp:expenses",
  ],
  supervisor: [
    "leads:read",
    "leads:write",
    "leads:approve",
    "clients:read",
    "clients:write",
    "loans:read",
    "loans:create",
    "loans:cancel",
    "payments:read",
    "payments:verify",
    "payments:register",
    "collections:read",
    "collections:manage",
    "inbox:use",
    "reports:read",
    "settings:read",
    "erp:read",
  ],
  analista: [
    "leads:read",
    "leads:write",
    "leads:approve",
    "clients:read",
    "clients:write",
    "loans:read",
    "loans:create",
    "loans:cancel",
    "payments:read",
    "payments:verify",
    "payments:register",
    "collections:read",
    "collections:manage",
    "inbox:use",
    "reports:read",
    "settings:read",
    "erp:read",
  ],
  cobranza: [
    "clients:read",
    "loans:read",
    "payments:read",
    "payments:verify",
    "payments:register",
    "collections:read",
    "collections:manage",
    "inbox:use",
    "reports:read",
    "settings:read",
  ],
  caja: [
    "clients:read",
    "loans:read",
    "loans:disburse",
    "payments:read",
    "payments:verify",
    "payments:register",
    "reports:read",
    "settings:read",
    "erp:read",
    "erp:treasury",
  ],
  asesor: [
    "leads:read",
    "leads:write",
    "clients:read",
    "loans:read",
    "inbox:use",
    "reports:read",
    "settings:read",
  ],
};

export function can(role: string, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role as Role];
  if (!perms) return false;
  return perms.includes(permission);
}
