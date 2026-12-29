"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import type { PeriodKey } from "@/lib/metrics";
import { date, money, number, percent } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { Table, TBody, Td, Th, THead, Tr } from "@/components/ui/table";
import { UnderlineTabs } from "@/components/ui/tabs";
import { MinimalBarChart } from "@/components/reports/report-charts";

export type ReportMetrics = Awaited<ReturnType<typeof import("@/lib/metrics").getBusinessMetrics>>;
type TabKey = "comercial" | "cartera" | "resultados" | "morosidad" | "cobranza" | "mensajeria";
type ExportTipo = "leads" | "clientes" | "prestamos" | "cuotas" | "pagos" | "gestiones" | "mensajes" | "cartera_vigente" | "morosidad" | "resultados" | "flujo_caja";

const PERIODS: { id: PeriodKey; label: string }[] = [
  { id: "7d", label: "7 días" },
  { id: "30d", label: "30 días" },
  { id: "mes", label: "Este mes" },
  { id: "trimestre", label: "Trimestre" },
  { id: "6m", label: "6 meses" },
  { id: "anio", label: "Año" },
  { id: "custom", label: "Personalizado" },
];

function heatClass(rate: number) {
  if (rate <= 0) return "bg-zinc-50 text-zinc-500";
  if (rate <= 0.05) return "bg-red-50 text-red-700";
  if (rate <= 0.15) return "bg-red-100 text-red-800";
  return "bg-red-200 text-red-900";
}

function formatResponseTime(minutes: number) {
  if (minutes <= 0) return "—";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

export function ReportsView({
  metrics,
  period,
  from,
  to,
  initialTab,
}: {
  metrics: ReportMetrics;
  period: PeriodKey;
  from: string;
  to: string;
  initialTab: TabKey;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>(initialTab);
  const [customFrom, setCustomFrom] = useState(from);
  const [customTo, setCustomTo] = useState(to);

  function navigate(nextPeriod: PeriodKey, nextFrom?: string, nextTo?: string, nextTab?: TabKey) {
    const p = new URLSearchParams();
    p.set("period", nextPeriod);
    if (nextPeriod === "custom" && nextFrom && nextTo) {
      p.set("desde", nextFrom);
      p.set("hasta", nextTo);
    }
    p.set("tab", nextTab ?? tab);
    router.push(`/app/reportes?${p.toString()}`);
  }

  function onTabChange(nextTab: TabKey) {
    setTab(nextTab);
    const p = new URLSearchParams();
    p.set("period", period);
    if (period === "custom") {
      p.set("desde", customFrom);
      p.set("hasta", customTo);
    }
    p.set("tab", nextTab);
    router.replace(`/app/reportes?${p.toString()}`, { scroll: false });
  }

  function exportHref(tipo: ExportTipo, formato: "csv" | "xls" = "csv") {
    const p = new URLSearchParams({ tipo, desde: from, hasta: to, formato });
    return `/api/reports/export?${p.toString()}`;
  }

  function ExportButton({
    tipo,
    label = "CSV",
  }: {
    tipo: ExportTipo;
    label?: string;
  }) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <a href={exportHref(tipo, "csv")} download>
          <Button variant="secondary" size="sm">
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            {label}
          </Button>
        </a>
        <a href={exportHref(tipo, "xls")} download>
          <Button variant="secondary" size="sm">
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Excel
          </Button>
        </a>
      </div>
    );
  }

  const { comercial, cartera, resultados, morosidad, cobranza, mensajeria } = metrics;
  const maxFunnel = Math.max(1, ...comercial.funnel.map((f) => f.count));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reportes"
        description="Indicadores comerciales, de cartera, cobranza y mensajería"
        actions={
          <a href={exportHref("flujo_caja", "xls")} download>
            <Button variant="secondary" size="sm">
              <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
              Flujo de caja 30d (Excel)
            </Button>
          </a>
        }
      />

      {/* Selector de período */}
      <div className="surface flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="flex flex-wrap items-center gap-1">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => navigate(p.id, customFrom, customTo)}
              className={cn(
                "h-8 rounded-lg px-3 text-[13px] transition-colors",
                period === p.id
                  ? "bg-accent-600 font-medium text-white shadow-xs"
                  : "text-zinc-600 hover:bg-accent-50 hover:text-accent-700",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>

        {period === "custom" && (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-8 w-auto text-[13px]"
            />
            <span className="text-[12.5px] text-zinc-400">a</span>
            <Input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-8 w-auto text-[13px]"
            />
            <Button size="sm" onClick={() => navigate("custom", customFrom, customTo)}>
              Aplicar
            </Button>
          </div>
        )}
      </div>

      {/* Pestañas */}
      <div className="border-b border-zinc-200/70">
        <UnderlineTabs
          value={tab}
          onChange={onTabChange}
          items={[
            { id: "comercial", label: "Comercial" },
            { id: "cartera", label: "Cartera vigente" },
            { id: "resultados", label: "Resultados y Spread" },
            { id: "morosidad", label: "Morosidad" },
            { id: "cobranza", label: "Cobranza" },
            { id: "mensajeria", label: "Mensajería" },
          ]}
        />
      </div>

      {/* COMERCIAL */}
      {tab === "comercial" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Leads recibidos" value={number(comercial.totalLeads)} hint="En el período" />
            <Stat label="Convertidos a cliente" value={number(comercial.convertedLeads)} />
            <Stat
              label="Conversión lead → cliente"
              value={percent(comercial.leadConversionRate)}
              hint="Sobre total del período"
            />
            <Stat
              label="Ticket promedio"
              value={money(cartera.avgTicket)}
              hint={`${number(cartera.colocacionesCount)} desembolsos`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader title="Leads por día" description="Evolución diaria de captación" />
              {comercial.leadsByDay.length === 0 ? (
                <EmptyState title="Sin datos en el período" />
              ) : (
                <MinimalBarChart
                  data={comercial.leadsByDay}
                  dataKey="count"
                  color="#18181b"
                  labelTitle="Leads"
                />
              )}
            </Card>

            <Card>
              <CardHeader title="Embudo por etapa" description="Distribución de leads" />
              <div className="space-y-3">
                {comercial.funnel.map((st) => (
                  <div key={st.id} className="space-y-1">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-zinc-700">{st.label}</span>
                      <span className="num text-zinc-500">
                        <span className="font-medium text-zinc-900">{number(st.count)}</span>
                        <span className="ml-1.5 text-[12px] text-zinc-400">{percent(st.share, 0)}</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className={st.id === "convertido" ? "h-full rounded-full bg-accent-500" : "h-full rounded-full bg-zinc-900"}
                        style={{ width: `${Math.round((st.count / maxFunnel) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card padded={false}>
              <div className="p-5 pb-2">
                <CardHeader
                  title="Leads por fuente"
                  action={<ExportButton tipo="leads" />}
                />
              </div>
              {comercial.leadsBySource.length === 0 ? (
                <EmptyState title="Sin leads en el período" />
              ) : (
                <Table>
                  <THead>
                    <Th>Fuente</Th>
                    <Th className="text-right">Leads</Th>
                    <Th className="text-right">Convertidos</Th>
                    <Th className="text-right">Conversión</Th>
                  </THead>
                  <TBody>
                    {comercial.leadsBySource.map((s) => (
                      <Tr key={s.source}>
                        <Td className="font-medium text-zinc-900">{s.label}</Td>
                        <Td className="num text-right">{number(s.count)}</Td>
                        <Td className="num text-right">{number(s.converted)}</Td>
                        <Td className="num text-right">{percent(s.rate)}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>

            <Card padded={false}>
              <div className="p-5 pb-2">
                <CardHeader
                  title="Conversión por asesor"
                  action={<ExportButton tipo="clientes" label="Exportar clientes" />}
                />
              </div>
              {comercial.advisorProductivity.length === 0 ? (
                <EmptyState title="Sin actividad comercial asignada" />
              ) : (
                <Table>
                  <THead>
                    <Th>Asesor</Th>
                    <Th className="text-right">Asignados</Th>
                    <Th className="text-right">Convertidos</Th>
                    <Th className="text-right">Tasa</Th>
                    <Th className="text-right">Colocado</Th>
                  </THead>
                  <TBody>
                    {comercial.advisorProductivity.map((a) => (
                      <Tr key={a.userId}>
                        <Td className="font-medium text-zinc-900">{a.name}</Td>
                        <Td className="num text-right">{number(a.leadsAssigned)}</Td>
                        <Td className="num text-right">{number(a.converted)}</Td>
                        <Td className="num text-right">{percent(a.conversionRate)}</Td>
                        <Td className="num text-right">{money(a.disbursedAmount)}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* CARTERA */}
      {tab === "cartera" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Cartera vigente (capital)"
              value={money(cartera.principalOutstanding)}
              hint={`${number(cartera.activeLoansCount)} créditos activos`}
            />
            <Stat
              label="Ratio de mora"
              value={percent(cartera.moraRatio)}
              hint={`Vencido ${money(cartera.overdueBalance)}`}
            />
            <Stat
              label="PAR30 (>30 días)"
              value={percent(cartera.par30Ratio)}
              hint={`${number(cartera.par30Count)} créditos · ${money(cartera.par30Amount)}`}
            />
            <Stat
              label="Colocaciones del período"
              value={money(cartera.colocacionesAmount)}
              hint={`Plazo prom. ${cartera.avgTerm.toFixed(1)} cuotas`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Stat label="Ticket promedio" value={money(cartera.avgTicket)} />
            <Stat label="Intereses devengados" value={money(cartera.interestAccrued)} hint="Cuotas con vencimiento en período" />
            <Stat label="Intereses cobrados" value={money(cartera.interestCollected)} hint="En el período" />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Colocaciones por mes"
                description="Monto desembolsado en el período"
                action={<ExportButton tipo="prestamos" />}
              />
              {cartera.placementsByMonth.length === 0 ? (
                <EmptyState title="Sin desembolsos en el período" />
              ) : (
                <MinimalBarChart
                  data={cartera.placementsByMonth}
                  dataKey="amount"
                  color="#18181b"
                  isCurrency
                  labelTitle="Desembolsado"
                />
              )}
            </Card>

            <Card padded={false}>
              <div className="p-5 pb-2">
                <CardHeader
                  title="Mora por tramos"
                  description="Saldo total pendiente según días de atraso"
                  action={<ExportButton tipo="cuotas" label="Exportar cuotas" />}
                />
              </div>
              <Table>
                <THead>
                  <Th>Tramo</Th>
                  <Th className="text-right">Créditos</Th>
                  <Th className="text-right">Saldo</Th>
                  <Th className="text-right">% Cartera</Th>
                </THead>
                <TBody>
                  {cartera.delinquencyBuckets.map((b) => (
                    <Tr key={b.id}>
                      <Td className="font-medium text-zinc-900">{b.label}</Td>
                      <Td className="num text-right">{number(b.loansCount)}</Td>
                      <Td className="num text-right">{money(b.balance)}</Td>
                      <Td className="num text-right">{percent(b.share)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </Card>
          </div>

          <Card padded={false}>
            <div className="p-5 pb-2">
              <CardHeader
                title="Cosechas (vintage)"
                description="Porcentaje de préstamos de cada mes de originación que cayó en mora >30 días"
                action={<ExportButton tipo="prestamos" />}
              />
            </div>
            {cartera.vintage.length === 0 ? (
              <EmptyState title="Sin cosechas disponibles" />
            ) : (
              <Table>
                <THead>
                  <Th>Mes originación</Th>
                  <Th className="text-right">Créditos</Th>
                  <Th className="text-right">Originado</Th>
                  <Th className="text-right">Mes 1</Th>
                  <Th className="text-right">Mes 2</Th>
                  <Th className="text-right">Mes 3</Th>
                  <Th className="text-right">Acum. &gt;30d</Th>
                </THead>
                <TBody>
                  {cartera.vintage.map((v) => (
                    <Tr key={v.month}>
                      <Td className="font-medium text-zinc-900">{v.label}</Td>
                      <Td className="num text-right">{number(v.loansCount)}</Td>
                      <Td className="num text-right">{money(v.amount)}</Td>
                      <Td className="text-right">
                        <span className={cn("num inline-block min-w-[54px] rounded-md px-2 py-0.5 text-center text-[12.5px]", heatClass(v.m1Rate))}>
                          {percent(v.m1Rate)}
                        </span>
                      </Td>
                      <Td className="text-right">
                        <span className={cn("num inline-block min-w-[54px] rounded-md px-2 py-0.5 text-center text-[12.5px]", heatClass(v.m2Rate))}>
                          {percent(v.m2Rate)}
                        </span>
                      </Td>
                      <Td className="text-right">
                        <span className={cn("num inline-block min-w-[54px] rounded-md px-2 py-0.5 text-center text-[12.5px]", heatClass(v.m3Rate))}>
                          {percent(v.m3Rate)}
                        </span>
                      </Td>
                      <Td className="text-right">
                        <span className={cn("num inline-block min-w-[54px] rounded-md px-2 py-0.5 text-center text-[12.5px] font-medium", heatClass(v.mora30Rate))}>
                          {percent(v.mora30Rate)}
                        </span>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          {/* Composición de Cartera Vigente por Modalidad */}
          <Card padded={false}>
            <div className="p-5 pb-2">
              <CardHeader
                title="Cartera vigente por modalidad"
                description={`Al día: ${number(cartera.onTimeLoansCount)} créditos (${money(cartera.onTimePrincipalOutstanding)} capital) · En mora: ${number(cartera.overdueLoansCount)} créditos`}
                action={<ExportButton tipo="cartera_vigente" label="Exportar cartera vigente" />}
              />
            </div>
            {cartera.byFrequency.length === 0 ? (
              <EmptyState title="Sin cartera activa" />
            ) : (
              <Table>
                <THead>
                  <Th>Modalidad</Th>
                  <Th className="text-right">Créditos</Th>
                  <Th className="text-right">TEM prom.</Th>
                  <Th className="text-right">Capital pendiente</Th>
                  <Th className="text-right">Saldo total</Th>
                  <Th className="text-right">% Participación</Th>
                </THead>
                <TBody>
                  {cartera.byFrequency.map((f) => (
                    <Tr key={f.frequency}>
                      <Td className="font-medium text-zinc-900">{f.label}</Td>
                      <Td className="num text-right">{number(f.loansCount)}</Td>
                      <Td className="num text-right">{percent(f.avgMonthlyRate, 2)}</Td>
                      <Td className="num text-right">{money(f.principalOutstanding)}</Td>
                      <Td className="num text-right font-medium">{money(f.totalOutstanding)}</Td>
                      <Td className="num text-right">{percent(f.share)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>

          {/* Detalle de Cartera Vigente */}
          <Card padded={false}>
            <div className="p-5 pb-2">
              <CardHeader
                title="Detalle de cartera vigente"
                description="Top 50 créditos activos (vigentes y en mora)"
                action={<ExportButton tipo="cartera_vigente" label="Exportar CSV completo" />}
              />
            </div>
            {cartera.activePortfolioRows.length === 0 ? (
              <EmptyState title="Sin créditos activos" />
            ) : (
              <Table>
                <THead>
                  <Th>Préstamo</Th>
                  <Th>Cliente</Th>
                  <Th>Asesor</Th>
                  <Th>Modalidad</Th>
                  <Th className="text-right">Capital pend.</Th>
                  <Th className="text-right">Saldo total</Th>
                  <Th>Próx. vencimiento</Th>
                  <Th className="text-right">Atraso</Th>
                </THead>
                <TBody>
                  {cartera.activePortfolioRows.map((r) => (
                    <Tr key={r.id}>
                      <Td>
                        <Link href={`/app/prestamos/${r.id}`} className="num font-medium text-zinc-900 hover:text-accent-700">
                          {r.code}
                        </Link>
                      </Td>
                      <Td>
                        <div className="font-medium text-zinc-900">{r.clientName}</div>
                        <div className="num text-[11.5px] text-zinc-400">{r.clientDni}</div>
                      </Td>
                      <Td className="text-zinc-600">{r.advisorName}</Td>
                      <Td className="text-zinc-600">{r.frequencyLabel}</Td>
                      <Td className="num text-right">{money(r.principalOutstanding)}</Td>
                      <Td className="num text-right font-medium">{money(r.totalOutstanding)}</Td>
                      <Td className="text-zinc-600">{r.nextDueDate ? date(r.nextDueDate) : "—"}</Td>
                      <Td className="num text-right">
                        {r.daysPastDue > 0 ? (
                          <Badge tone="danger">{r.daysPastDue} d</Badge>
                        ) : (
                          <Badge tone="success">Al día</Badge>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      )}

      {/* RESULTADOS Y SPREAD */}
      {tab === "resultados" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Ingresos financieros"
              value={money(resultados.grossFinancialIncome)}
              hint={`Intereses ${money(resultados.interestCollected)}`}
            />
            <Stat
              label="Gastos operativos"
              value={money(resultados.operatingExpensesTotal)}
              hint="Base imponible del período"
            />
            <Stat
              label="Resultado operativo neto"
              value={money(resultados.netOperatingResult)}
              hint={`Post-provisión: ${money(resultados.resultAfterProvision)}`}
            />
            <Stat
              label="Spread neto mensual"
              value={percent(resultados.netSpreadMonthly, 2)}
              hint={`TEM prom. cartera ${percent(resultados.weightedAvgTem, 2)}`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Análisis de Spread y Tasas */}
            <Card>
              <CardHeader
                title="Análisis de Spread y Rendimiento"
                description="Tasa activa pactada vs rendimiento efectivo y costo operativo sobre cartera"
                action={<ExportButton tipo="resultados" label="Exportar P&L" />}
              />
              <div className="space-y-3 text-[13.5px]">
                <div className="flex justify-between">
                  <span className="text-zinc-600">Tasa activa promedio ponderada (TEM / TEA)</span>
                  <span className="num font-semibold text-zinc-900">
                    {percent(resultados.weightedAvgTem, 2)} / {percent(resultados.weightedAvgTea, 1)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Rendimiento efectivo mensual cobrado</span>
                  <span className="num font-medium text-emerald-700">{percent(resultados.monthlyYieldRate, 2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Costo operativo mensual s/ cartera</span>
                  <span className="num font-medium text-red-600">− {percent(resultados.monthlyOpCostRate, 2)}</span>
                </div>
                <div className="flex justify-between border-t border-zinc-100 pt-2.5 font-semibold">
                  <span className="text-zinc-900">Spread financiero neto mensual</span>
                  <span className={resultados.netSpreadMonthly >= 0 ? "num text-emerald-700" : "num text-red-600"}>
                    {percent(resultados.netSpreadMonthly, 2)}
                  </span>
                </div>
                <div className="flex justify-between text-[12.5px] text-zinc-500">
                  <span>Costo de riesgo (provisión estimada s/ cartera total)</span>
                  <span className="num">{percent(resultados.riskCostRate, 2)} ({money(resultados.expectedLossProvision)})</span>
                </div>
              </div>
            </Card>

            {/* Estado de Resultados Resumido */}
            <Card>
              <CardHeader
                title="Estado de Resultados del período (P&L)"
                description="Desagregación de ingresos financieros, gastos y provisiones"
              />
              <div className="space-y-2.5 text-[13.5px]">
                <div className="flex justify-between">
                  <span className="text-zinc-600">Intereses compensatorios cobrados</span>
                  <span className="num font-medium text-zinc-900">{money(resultados.interestCollected)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Gastos administrativos cobrados</span>
                  <span className="num font-medium text-zinc-900">{money(resultados.feesCollected)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">Intereses moratorios cobrados</span>
                  <span className="num font-medium text-zinc-900">{money(resultados.lateFeesCollected)}</span>
                </div>
                <div className="flex justify-between border-t border-zinc-100 pt-2 font-medium">
                  <span className="text-zinc-900">Total ingresos financieros brutos</span>
                  <span className="num text-emerald-700">{money(resultados.grossFinancialIncome)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-600">(-) Gastos operativos del período</span>
                  <span className="num text-red-600">− {money(resultados.operatingExpensesTotal)}</span>
                </div>
                <div className="flex justify-between border-t border-zinc-100 pt-2 font-semibold">
                  <span className="text-zinc-900">Resultado operativo neto</span>
                  <span className="num text-zinc-900">{money(resultados.netOperatingResult)}</span>
                </div>
                <div className="flex justify-between text-[12.5px] text-zinc-500">
                  <span>(-) Provisión estimada (50 % PAR30 + 10 % vencido 1–30d)</span>
                  <span className="num">− {money(resultados.expectedLossProvision)}</span>
                </div>
                <div className="flex justify-between border-t border-zinc-200 pt-2 font-semibold">
                  <span className="text-zinc-900">Resultado neto ajustado por riesgo</span>
                  <span className={resultados.resultAfterProvision >= 0 ? "num text-emerald-700" : "num text-red-600"}>
                    {money(resultados.resultAfterProvision)}
                  </span>
                </div>
              </div>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card padded={false}>
              <div className="p-5 pb-2">
                <CardHeader title="Resultados por mes" description="Ingresos financieros vs gastos operativos" />
              </div>
              {resultados.resultsByMonth.length === 0 ? (
                <EmptyState title="Sin movimientos en el período" />
              ) : (
                <Table>
                  <THead>
                    <Th>Mes</Th>
                    <Th className="text-right">Ingresos fin.</Th>
                    <Th className="text-right">Gastos op.</Th>
                    <Th className="text-right">Resultado neto</Th>
                  </THead>
                  <TBody>
                    {resultados.resultsByMonth.map((m) => (
                      <Tr key={m.month}>
                        <Td className="font-medium text-zinc-900">{m.label}</Td>
                        <Td className="num text-right text-emerald-700">{money(m.financialIncome)}</Td>
                        <Td className="num text-right text-red-600">{money(m.operatingExpenses)}</Td>
                        <Td className={cn("num text-right font-semibold", m.netResult >= 0 ? "text-zinc-900" : "text-red-600")}>
                          {money(m.netResult)}
                        </Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>

            <Card padded={false}>
              <div className="p-5 pb-2">
                <CardHeader title="Gastos operativos por categoría" />
              </div>
              {resultados.expensesByCategory.length === 0 ? (
                <EmptyState title="Sin gastos operativos registrados en el período" />
              ) : (
                <Table>
                  <THead>
                    <Th>Categoría</Th>
                    <Th className="text-right">Monto</Th>
                    <Th className="text-right">% Participación</Th>
                  </THead>
                  <TBody>
                    {resultados.expensesByCategory.map((e) => (
                      <Tr key={e.category}>
                        <Td className="font-medium text-zinc-900">{e.label}</Td>
                        <Td className="num text-right">{money(e.amount)}</Td>
                        <Td className="num text-right">{percent(e.share)}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
          </div>
        </div>
      )}

      {/* MOROSIDAD GENERAL, POR ASESOR Y POR SUPERVISOR */}
      {tab === "morosidad" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Stat
              label="Morosidad general"
              value={percent(morosidad.moraRatio)}
              hint={`Vencido ${money(morosidad.overdueBalance)}`}
            />
            <Stat
              label="PAR1+ (>1 día)"
              value={percent(morosidad.par1Ratio)}
              hint={`${number(morosidad.par1Count)} créditos · ${money(morosidad.par1Amount)}`}
            />
            <Stat
              label="PAR15+ (>15 días)"
              value={percent(morosidad.par15Ratio)}
              hint={`${number(morosidad.par15Count)} créditos · ${money(morosidad.par15Amount)}`}
            />
            <Stat
              label="PAR30+ (>30 días)"
              value={percent(morosidad.par30Ratio)}
              hint={`${number(morosidad.par30Count)} créditos · ${money(morosidad.par30Amount)}`}
            />
            <Stat
              label="Mora acumulada / Castigo"
              value={money(morosidad.totalLateFee)}
              hint={`${number(morosidad.castigadoCount)} castigados (${money(morosidad.castigadoAmount)})`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Morosidad por Supervisor */}
            <Card padded={false}>
              <div className="p-5 pb-2">
                <CardHeader
                  title="Morosidad por supervisor"
                  description="Consolidado de cartera y mora por equipo supervisado"
                  action={<ExportButton tipo="morosidad" label="Exportar mora CSV" />}
                />
              </div>
              {morosidad.bySupervisor.length === 0 ? (
                <EmptyState title="Sin cartera activa" />
              ) : (
                <Table>
                  <THead>
                    <Th>Supervisor</Th>
                    <Th className="text-right">Asesores</Th>
                    <Th className="text-right">Créditos</Th>
                    <Th className="text-right">Saldo total</Th>
                    <Th className="text-right">Saldo vencido</Th>
                    <Th className="text-right">% Mora</Th>
                    <Th className="text-right">PAR30</Th>
                  </THead>
                  <TBody>
                    {morosidad.bySupervisor.map((s) => (
                      <Tr key={s.supervisorId}>
                        <Td className="font-medium text-zinc-900">{s.name}</Td>
                        <Td className="num text-right">{number(s.advisorsCount)}</Td>
                        <Td className="num text-right">
                          {number(s.activeLoansCount)}
                          {s.overdueLoansCount > 0 && (
                            <span className="ml-1 text-[11.5px] text-red-600">({s.overdueLoansCount})</span>
                          )}
                        </Td>
                        <Td className="num text-right">{money(s.totalOutstanding)}</Td>
                        <Td className="num text-right text-red-600">{money(s.overdueBalance)}</Td>
                        <Td className="num text-right font-semibold">{percent(s.moraRatio)}</Td>
                        <Td className="num text-right">{percent(s.par30Ratio)}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>

            {/* Morosidad por Asesor */}
            <Card padded={false}>
              <div className="p-5 pb-2">
                <CardHeader
                  title="Morosidad por asesor"
                  description="Desempeño de cartera originada por cada asesor"
                />
              </div>
              {morosidad.byAdvisor.length === 0 ? (
                <EmptyState title="Sin cartera activa" />
              ) : (
                <Table>
                  <THead>
                    <Th>Asesor</Th>
                    <Th>Supervisor</Th>
                    <Th className="text-right">Créditos</Th>
                    <Th className="text-right">Saldo vencido</Th>
                    <Th className="text-right">% Mora</Th>
                    <Th className="text-right">PAR30</Th>
                  </THead>
                  <TBody>
                    {morosidad.byAdvisor.map((a) => (
                      <Tr key={a.userId}>
                        <Td className="font-medium text-zinc-900">{a.name}</Td>
                        <Td className="text-zinc-500">{a.supervisorName}</Td>
                        <Td className="num text-right">
                          {number(a.activeLoansCount)}
                          {a.overdueLoansCount > 0 && (
                            <span className="ml-1 text-[11.5px] text-red-600">({a.overdueLoansCount})</span>
                          )}
                        </Td>
                        <Td className="num text-right text-red-600">{money(a.overdueBalance)}</Td>
                        <Td className="num text-right font-semibold">{percent(a.moraRatio)}</Td>
                        <Td className="num text-right">{percent(a.par30Ratio)}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
          </div>

          {/* Detalle de créditos en mora */}
          <Card padded={false}>
            <div className="p-5 pb-2">
              <CardHeader
                title="Créditos en mora"
                description="Ordenados por mayor cantidad de días de atraso"
                action={<ExportButton tipo="morosidad" label="Exportar detalle mora" />}
              />
            </div>
            {morosidad.delinquentLoans.length === 0 ? (
              <EmptyState title="Sin créditos en mora actualmente" description="Toda la cartera activa se encuentra al día." />
            ) : (
              <Table>
                <THead>
                  <Th>Préstamo</Th>
                  <Th>Cliente</Th>
                  <Th>Asesor</Th>
                  <Th>Supervisor</Th>
                  <Th className="text-right">Atraso</Th>
                  <Th className="text-right">Saldo vencido</Th>
                  <Th className="text-right">Mora</Th>
                  <Th className="text-right">Saldo total</Th>
                </THead>
                <TBody>
                  {morosidad.delinquentLoans.map((r) => (
                    <Tr key={r.id}>
                      <Td>
                        <Link href={`/app/prestamos/${r.id}`} className="num font-medium text-zinc-900 hover:text-accent-700">
                          {r.code}
                        </Link>
                      </Td>
                      <Td>
                        <div className="font-medium text-zinc-900">{r.clientName}</div>
                        <div className="num text-[11.5px] text-zinc-400">{r.clientDni}</div>
                      </Td>
                      <Td className="text-zinc-600">{r.advisorName}</Td>
                      <Td className="text-zinc-500">{r.supervisorName}</Td>
                      <Td className="num text-right">
                        <Badge tone="danger">{r.daysPastDue} d</Badge>
                      </Td>
                      <Td className="num text-right font-medium text-red-600">{money(r.overdueBalance)}</Td>
                      <Td className="num text-right">{money(r.lateFee)}</Td>
                      <Td className="num text-right font-medium">{money(r.totalOutstanding)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      )}

      {/* COBRANZA */}
      {tab === "cobranza" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Recaudación del período"
              value={money(cobranza.totalCollected)}
              hint={`${number(cobranza.paymentsCount)} pagos`}
            />
            <Stat
              label="Tasa de recuperación"
              value={percent(cobranza.recoveryRate)}
              hint={`Exigible ${money(cobranza.dueInRange)}`}
            />
            <Stat
              label="Promesas cumplidas"
              value={percent(cobranza.promisesKeptRate)}
              hint={`${number(cobranza.promisesKept)} de ${number(cobranza.promisesTotal)}`}
            />
            <Stat
              label="Gestiones realizadas"
              value={number(cobranza.actionsCount)}
              hint={`${number(cobranza.promisesPending)} promesas pendientes`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Recaudación por mes"
                description="Pagos registrados en el período"
                action={<ExportButton tipo="pagos" />}
              />
              {cobranza.collectionsByMonth.length === 0 ? (
                <EmptyState title="Sin pagos en el período" />
              ) : (
                <MinimalBarChart
                  data={cobranza.collectionsByMonth}
                  dataKey="amount"
                  color="#1f8a68"
                  isCurrency
                  labelTitle="Recaudado"
                />
              )}
            </Card>

            <Card padded={false}>
              <div className="p-5 pb-2">
                <CardHeader
                  title="Recaudación por método de pago"
                  action={<ExportButton tipo="pagos" />}
                />
              </div>
              {cobranza.collectionsByMethod.length === 0 ? (
                <EmptyState title="Sin pagos registrados" />
              ) : (
                <Table>
                  <THead>
                    <Th>Método</Th>
                    <Th className="text-right">Pagos</Th>
                    <Th className="text-right">Monto</Th>
                    <Th className="text-right">Participación</Th>
                  </THead>
                  <TBody>
                    {cobranza.collectionsByMethod.map((m) => (
                      <Tr key={m.method}>
                        <Td className="font-medium text-zinc-900">{m.label}</Td>
                        <Td className="num text-right">{number(m.count)}</Td>
                        <Td className="num text-right">{money(m.amount)}</Td>
                        <Td className="num text-right">{percent(m.share)}</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              )}
            </Card>
          </div>

          <Card padded={false}>
            <div className="p-5 pb-2">
              <CardHeader
                title="Desempeño de gestores"
                description="Gestiones, promesas de pago y recuperación"
                action={<ExportButton tipo="gestiones" />}
              />
            </div>
            {cobranza.collectorProductivity.length === 0 ? (
              <EmptyState title="Sin gestiones registradas en el período" />
            ) : (
              <Table>
                <THead>
                  <Th>Gestor</Th>
                  <Th className="text-right">Gestiones</Th>
                  <Th className="text-right">Promesas</Th>
                  <Th className="text-right">Cumplidas</Th>
                  <Th className="text-right">% Cumplimiento</Th>
                  <Th className="text-right">Monto recuperado</Th>
                </THead>
                <TBody>
                  {cobranza.collectorProductivity.map((c) => (
                    <Tr key={c.userId}>
                      <Td className="font-medium text-zinc-900">{c.name}</Td>
                      <Td className="num text-right">{number(c.actionsCount)}</Td>
                      <Td className="num text-right">{number(c.promisesCount)}</Td>
                      <Td className="num text-right">{number(c.promisesKept)}</Td>
                      <Td className="num text-right">{percent(c.promisesKeptRate)}</Td>
                      <Td className="num text-right">{money(c.recoveredAmount)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      )}

      {/* MENSAJERÍA */}
      {tab === "mensajeria" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Mensajes enviados"
              value={number(mensajeria.messagesSent)}
              hint={`${number(mensajeria.messagesDelivered)} entregados`}
            />
            <Stat
              label="Mensajes recibidos"
              value={number(mensajeria.messagesReceived)}
            />
            <Stat
              label="Tasa de lectura"
              value={percent(mensajeria.readRate)}
              hint={`${number(mensajeria.messagesRead)} leídos`}
            />
            <Stat
              label="Tiempo medio de respuesta"
              value={formatResponseTime(mensajeria.avgResponseMinutes)}
              hint="Primera respuesta saliente"
            />
          </div>

          <Card padded={false}>
            <div className="p-5 pb-2">
              <CardHeader
                title="Envíos por automatización"
                description={`${number(mensajeria.totalAutomationMessages)} mensajes automáticos en el período`}
                action={<ExportButton tipo="mensajes" />}
              />
            </div>
            {mensajeria.messagesByAutomation.length === 0 ? (
              <EmptyState title="Sin envíos automáticos en el período" />
            ) : (
              <Table>
                <THead>
                  <Th>Automatización</Th>
                  <Th>Disparador</Th>
                  <Th className="text-right">Mensajes enviados</Th>
                </THead>
                <TBody>
                  {mensajeria.messagesByAutomation.map((a) => (
                    <Tr key={a.automationId}>
                      <Td className="font-medium text-zinc-900">{a.name}</Td>
                      <Td>
                        <Badge tone="neutral">{a.trigger || "automático"}</Badge>
                      </Td>
                      <Td className="num text-right">{number(a.count)}</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
