"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Clock, ShieldAlert, TrendingUp, Users } from "lucide-react";
import type { PerformanceReport } from "@/lib/performance";
import { ROLES, type Role } from "@/lib/constants";
import { money, moneyShort, number, percent } from "@/lib/format";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { Select } from "@/components/ui/input";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { UnderlineTabs } from "@/components/ui/tabs";

function formatMinutes(mins: number | null) {
  if (mins === null) return "—";
  if (mins < 60) return `${Math.round(mins)} min`;
  const h = mins / 60;
  if (h < 24) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} d`;
}

function formatHours(hrs: number | null) {
  if (hrs === null) return "—";
  if (hrs < 1) return `${Math.round(hrs * 60)} min`;
  if (hrs < 24) return `${hrs.toFixed(1)} h`;
  return `${(hrs / 24).toFixed(1)} d`;
}

function moraTone(ratio: number): "success" | "warning" | "danger" {
  if (ratio <= 0.05) return "success";
  if (ratio <= 0.12) return "warning";
  return "danger";
}

function roiTone(roi: number): "success" | "neutral" | "danger" {
  if (roi > 0.05) return "success";
  if (roi >= 0) return "neutral";
  return "danger";
}

export function PerformanceView({
  report,
  period,
  selectedSupervisorId,
}: {
  report: PerformanceReport;
  period: string;
  selectedSupervisorId: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState("asesores");

  const { totals, supervisors, advisors } = report;

  const filteredAdvisors = useMemo(() => {
    if (!selectedSupervisorId) return advisors;
    return advisors.filter(
      (a) => a.supervisorId === selectedSupervisorId || a.userId === selectedSupervisorId,
    );
  }, [advisors, selectedSupervisorId]);

  function updateFilters(nextPeriod: string, nextSup: string) {
    const qs = new URLSearchParams();
    if (nextPeriod && nextPeriod !== "all") qs.set("period", nextPeriod);
    if (nextSup) qs.set("supervisorId", nextSup);
    const query = qs.toString();
    router.push(query ? `/app/rentabilidad?${query}` : "/app/rentabilidad");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rentabilidad por asesor y supervisor"
        description="Resultados financieros netos, morosidad, conversión y tiempos promedio de respuesta y aprobación"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={period}
              onChange={(e) => updateFilters(e.target.value, selectedSupervisorId)}
              className="h-9 w-44 text-[13px]"
            >
              <option value="all">Todo el histórico</option>
              <option value="month">Mes actual</option>
              <option value="30d">Últimos 30 días</option>
              <option value="90d">Últimos 90 días</option>
            </Select>
            <Select
              value={selectedSupervisorId}
              onChange={(e) => updateFilters(period, e.target.value)}
              className="h-9 w-48 text-[13px]"
            >
              <option value="">Todos los supervisores</option>
              {supervisors.map((s) => (
                <option key={s.supervisorId} value={s.supervisorId}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Utilidad neta comercial"
          value={money(totals.netProfit)}
          hint={`Ingresos ${moneyShort(totals.collectedInterestAndFees)} · ROI ${percent(totals.roi)}`}
        />
        <Stat
          label="Mora de cartera"
          value={percent(totals.moraRatio)}
          hint={`Vencido ${moneyShort(totals.overdueBalance)} de ${moneyShort(totals.activePortfolio)}`}
        />
        <Stat
          label="Tiempo promedio de respuesta"
          value={formatMinutes(totals.avgFirstResponseMinutes)}
          hint={`Conversión ${percent(totals.conversionRate)} (${number(totals.leadsConverted)}/${number(totals.leadsTotal)})`}
        />
        <Stat
          label="Tiempo promedio de aprobación"
          value={formatHours(totals.avgApprovalHours)}
          hint={`Desembolsado ${moneyShort(totals.disbursedAmount)}`}
        />
      </div>

      <UnderlineTabs
        value={tab}
        onChange={setTab}
        items={[
          { id: "asesores", label: "Asesores", count: filteredAdvisors.length },
          { id: "supervisores", label: "Supervisores", count: supervisors.length },
          { id: "criterio", label: "Metodología" },
        ]}
      />

      {tab === "supervisores" && (
        <Card padded={false}>
          <div className="p-5 pb-2">
            <CardHeader
              title="Consolidado por supervisor"
              description="Rentabilidad, mora y tiempos promedio ponderados por equipo asignado"
            />
          </div>
          {supervisors.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No hay supervisores con equipo asignado"
              description="Asigna un supervisor a cada asesor desde Configuración → Equipo."
              action={
                <Link
                  href="/app/configuracion"
                  className="inline-flex h-8 items-center rounded-lg bg-zinc-900 px-3 text-[13px] font-medium text-white hover:bg-zinc-800"
                >
                  Ir a Equipo
                </Link>
              }
            />
          ) : (
            <Table>
              <THead>
                <Th>Supervisor</Th>
                <Th>Equipo</Th>
                <Th className="text-right">Colocado</Th>
                <Th className="text-right">Ingresos netos</Th>
                <Th className="text-right">Provisión + Com.</Th>
                <Th className="text-right">Utilidad neta</Th>
                <Th className="text-right">ROI</Th>
                <Th className="text-right">Mora</Th>
                <Th className="text-right">1ra resp.</Th>
                <Th className="text-right">Aprobación</Th>
              </THead>
              <TBody>
                {supervisors.map((s) => (
                  <Tr
                    key={s.supervisorId}
                    className="cursor-pointer hover:bg-zinc-50"
                    onClick={() => {
                      updateFilters(period, s.supervisorId);
                      setTab("asesores");
                    }}
                  >
                    <Td>
                      <div className="font-medium text-zinc-900">{s.name}</div>
                      <div className="text-[12px] text-zinc-500">
                        {ROLES[s.role as Role] ?? s.role}
                      </div>
                    </Td>
                    <Td>
                      <Badge tone="neutral">{s.teamSize} asesores</Badge>
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-700">
                      <div>{money(s.disbursedAmount)}</div>
                      <div className="text-[11.5px] text-zinc-400">
                        {s.disbursedCount} créditos
                      </div>
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-700">
                      {money(s.collectedInterestAndFees)}
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-500">
                      {money(s.provision + s.commission)}
                    </Td>
                    <Td className="text-right tabular-nums font-medium text-zinc-900">
                      {money(s.netProfit)}
                    </Td>
                    <Td className="text-right">
                      <Badge tone={roiTone(s.roi)}>{percent(s.roi)}</Badge>
                    </Td>
                    <Td className="text-right">
                      <Badge tone={moraTone(s.moraRatio)}>{percent(s.moraRatio)}</Badge>
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-600">
                      {formatMinutes(s.avgFirstResponseMinutes)}
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-600">
                      {formatHours(s.avgApprovalHours)}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {tab === "asesores" && (
        <Card padded={false}>
          <div className="p-5 pb-2">
            <CardHeader
              title="Desempeño y rentabilidad por asesor"
              description="Ordenado por utilidad neta generada en el período"
            />
          </div>
          {filteredAdvisors.length === 0 ? (
            <EmptyState
              icon={<TrendingUp className="h-5 w-5" />}
              title="Sin actividad registrada"
              description="No se encontraron leads ni créditos asignados en el filtro seleccionado."
            />
          ) : (
            <Table>
              <THead>
                <Th>Asesor</Th>
                <Th>Supervisor</Th>
                <Th className="text-right">Leads / Conv.</Th>
                <Th className="text-right">Colocado</Th>
                <Th className="text-right">Ingresos cobrados</Th>
                <Th className="text-right">Provisión mora</Th>
                <Th className="text-right">Utilidad neta</Th>
                <Th className="text-right">ROI</Th>
                <Th className="text-right">Mora</Th>
                <Th className="text-right">1ra resp.</Th>
                <Th className="text-right">Aprobación</Th>
              </THead>
              <TBody>
                {filteredAdvisors.map((a) => (
                  <Tr key={a.userId}>
                    <Td>
                      <div className="font-medium text-zinc-900">{a.name}</div>
                      <div className="text-[12px] text-zinc-500">
                        {ROLES[a.role as Role] ?? a.role}
                      </div>
                    </Td>
                    <Td className="text-zinc-600">
                      {a.supervisorName ?? <span className="text-zinc-400">Sin asignar</span>}
                    </Td>
                    <Td className="text-right tabular-nums">
                      <div className="text-zinc-900">
                        {number(a.leadsConverted)}/{number(a.leadsTotal)}
                      </div>
                      <div className="text-[11.5px] text-zinc-400">
                        {percent(a.conversionRate)} conv.
                      </div>
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-700">
                      <div>{money(a.disbursedAmount)}</div>
                      <div className="text-[11.5px] text-zinc-400">
                        Ticket {moneyShort(a.avgTicket)}
                      </div>
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-700">
                      {money(a.collectedInterestAndFees)}
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-500">
                      {money(a.provision)}
                    </Td>
                    <Td className="text-right tabular-nums font-medium text-zinc-900">
                      {money(a.netProfit)}
                    </Td>
                    <Td className="text-right">
                      <Badge tone={roiTone(a.roi)}>{percent(a.roi)}</Badge>
                    </Td>
                    <Td className="text-right">
                      <Badge tone={moraTone(a.moraRatio)}>{percent(a.moraRatio)}</Badge>
                      {a.overdueBalance > 0 && (
                        <div className="mt-0.5 text-[11px] text-zinc-400">
                          {moneyShort(a.overdueBalance)}
                        </div>
                      )}
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-600">
                      {formatMinutes(a.avgFirstResponseMinutes)}
                    </Td>
                    <Td className="text-right tabular-nums text-zinc-600">
                      {formatHours(a.avgApprovalHours)}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      )}

      {tab === "criterio" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card>
            <CardHeader
              title="Fórmula de rentabilidad (criterio caja)"
              description="Integración directa con pagos verificados y riesgo de cartera"
            />
            <ul className="space-y-2.5 text-[13.5px] text-zinc-600">
              <li className="flex items-start gap-2">
                <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <span>
                  <strong className="text-zinc-900">Ingresos financieros:</strong> intereses + gastos administrativos efectivamente cobrados en pagos verificados (excluye IGV por ser débito fiscal).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <span>
                  <strong className="text-zinc-900">Provisión por morosidad:</strong> cuotas vencidas con más de 30 días de atraso más saldo de créditos castigados del asesor.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <span>
                  <strong className="text-zinc-900">SLA de respuesta y aprobación:</strong> tiempo desde la creación del lead hasta el primer contacto/WhatsApp saliente y hasta la aprobación o desembolso.
                </span>
              </li>
            </ul>
          </Card>
          <Card>
            <CardHeader
              title="Asignación de supervisores"
              description="Cómo se consolidan los resultados por equipo"
            />
            <p className="text-[13.5px] leading-relaxed text-zinc-600">
              Cada usuario puede tener un supervisor asignado en{" "}
              <Link href="/app/configuracion" className="font-medium text-zinc-900 underline">
                Configuración → Equipo
              </Link>
              . Los supervisores consolidan automáticamente la cartera, ingresos, provisiones, morosidad y tiempos SLA ponderados de todos sus asesores asignados.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}
