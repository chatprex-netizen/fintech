"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Tone } from "@/lib/constants";
import { fullName, money, phone as formatPhone } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import type { SimpleUser } from "./activity-tasks";

export type ClientRow = {
  id: string;
  code: string;
  firstName: string;
  lastName: string;
  dni: string;
  phone: string;
  riskLevel: string;
  status: string;
  activeLoans: number;
  balance: number;
  maxDaysPastDue: number;
};

const RISK_BADGE: Record<string, { label: string; tone: Tone }> = {
  bajo: { label: "Bajo", tone: "success" },
  medio: { label: "Medio", tone: "warning" },
  alto: { label: "Alto", tone: "danger" },
};

const STATUS_BADGE: Record<string, { label: string; tone: Tone }> = {
  activo: { label: "Activo", tone: "success" },
  inactivo: { label: "Inactivo", tone: "neutral" },
  bloqueado: { label: "Bloqueado", tone: "danger" },
};

export function ClientsList({
  clients,
  total,
  page,
  pageSize,
  filters,
  users,
}: {
  clients: ClientRow[];
  total: number;
  page: number;
  pageSize: number;
  filters: {
    q: string;
    risk: string;
    status: string;
    ownerId: string;
    overdue: boolean;
  };
  users: SimpleUser[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") params.delete(k);
      else params.set(k, v);
    }
    if (patch.page === undefined) params.delete("page");
    startTransition(() => {
      router.push(`/app/clientes?${params.toString()}`);
    });
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Clientes"
        description="Directorio de clientes, exposición de cartera y perfil de riesgo."
      />

      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <form
            className="relative min-w-[220px] flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              updateParams({ q: q.trim() || null });
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" strokeWidth={1.75} />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nombre, DNI, teléfono o código..."
              className="h-9 pl-9 text-[13.5px]"
            />
          </form>

          <Select
            value={filters.risk}
            onChange={(e) => updateParams({ risk: e.target.value || null })}
            className="h-9 w-[150px] text-[13.5px]"
          >
            <option value="">Todo riesgo</option>
            <option value="bajo">Riesgo bajo</option>
            <option value="medio">Riesgo medio</option>
            <option value="alto">Riesgo alto</option>
          </Select>

          <Select
            value={filters.status}
            onChange={(e) => updateParams({ status: e.target.value || null })}
            className="h-9 w-[150px] text-[13.5px]"
          >
            <option value="">Todos los estados</option>
            <option value="activo">Activo</option>
            <option value="inactivo">Inactivo</option>
            <option value="bloqueado">Bloqueado</option>
          </Select>

          <Select
            value={filters.ownerId}
            onChange={(e) => updateParams({ ownerId: e.target.value || null })}
            className="h-9 w-[170px] text-[13.5px]"
          >
            <option value="">Todos los responsables</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>

          <div className="px-1">
            <Checkbox
              checked={filters.overdue}
              onChange={(v) => updateParams({ overdue: v ? "1" : null })}
              label="Solo con mora"
            />
          </div>
        </div>
      </Card>

      <Card padded={false} className={cn(isPending && "opacity-70")}>
        {clients.length === 0 ? (
          <EmptyState title="No se encontraron clientes" description="Prueba cambiando los filtros de búsqueda." />
        ) : (
          <Table>
            <THead>
              <Th>Cliente</Th>
              <Th>DNI</Th>
              <Th>Teléfono</Th>
              <Th>Préstamos activos</Th>
              <Th>Saldo</Th>
              <Th>Atraso máx.</Th>
              <Th>Riesgo</Th>
              <Th>Estado</Th>
            </THead>
            <TBody>
              {clients.map((c) => {
                const risk = RISK_BADGE[c.riskLevel] ?? { label: c.riskLevel, tone: "neutral" as Tone };
                const st = STATUS_BADGE[c.status] ?? { label: c.status, tone: "neutral" as Tone };
                return (
                  <Tr key={c.id} onClick={() => router.push(`/app/clientes/${c.id}`)}>
                    <Td>
                      <Link href={`/app/clientes/${c.id}`} className="block" onClick={(e) => e.stopPropagation()}>
                        <div className="font-medium text-zinc-900 hover:text-accent-700">{fullName(c)}</div>
                      </Link>
                    </Td>
                    <Td className="num">{c.dni}</Td>
                    <Td className="num text-zinc-600">{formatPhone(c.phone)}</Td>
                    <Td className="num">{c.activeLoans}</Td>
                    <Td className="num font-medium">{money(c.balance)}</Td>
                    <Td>
                      {c.maxDaysPastDue > 0 ? (
                        <span className="num font-medium text-red-600">{c.maxDaysPastDue} días</span>
                      ) : (
                        <span className="text-zinc-400">Al día</span>
                      )}
                    </Td>
                    <Td>
                      <Badge tone={risk.tone} dot>
                        {risk.label}
                      </Badge>
                    </Td>
                    <Td>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-[13px] text-zinc-500">
          <span className="num">
            Página {page} de {totalPages} · {total} clientes
          </span>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => updateParams({ page: String(page - 1) })}>
              Anterior
            </Button>
            <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => updateParams({ page: String(page + 1) })}>
              Siguiente
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
