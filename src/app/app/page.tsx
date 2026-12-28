import Link from "next/link";
import { ArrowRight, CalendarClock, CheckCircle2, MessageCircle, Users } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getDashboardData } from "@/lib/metrics";
import { stageTone } from "@/lib/constants";
import { fullName, money, moneyShort, number, percent, phone, relative } from "@/lib/format";
import { Badge, Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { PlacementsChart } from "@/components/dashboard/placements-chart";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const data = await getDashboardData(user.id);
  const { stats, monthlySeries, funnel30d, totalLeads30d, today, recentLeads, unreadConversations } = data;

  const firstName = user.name.split(" ")[0] || user.name;
  const todayLabel = new Date().toLocaleDateString("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const formattedToday = todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1);

  const deltaTrend =
    stats.placementsDelta !== null
      ? {
          value: `${stats.placementsDelta >= 0 ? "+" : ""}${(stats.placementsDelta * 100).toFixed(1)} %`,
          positive: stats.placementsDelta >= 0,
        }
      : null;

  const maxFunnel = Math.max(1, ...funnel30d.map((f) => f.count));
  const todayTotal = today.tasks.length + today.promises.length + today.installments.length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Hola, ${firstName}`}
        description={formattedToday}
        actions={
          <Link
            href="/app/reportes"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-[13.5px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
          >
            Ver reportes
            <ArrowRight className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.75} />
          </Link>
        }
      />

      {/* Fila de 4 Stat */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat
          label="Cartera vigente"
          value={money(stats.principalOutstanding)}
          hint={`${number(stats.activeLoansCount)} créditos activos`}
        />
        <Stat
          label="Mora"
          value={percent(stats.moraRatio)}
          hint={`Vencido ${moneyShort(stats.overdueBalance)}`}
        />
        <Stat
          label="Colocaciones del mes"
          value={money(stats.placementsCurMonth)}
          trend={deltaTrend}
          hint={deltaTrend ? "vs. mes anterior" : "Desembolsado este mes"}
        />
        <Stat
          label="Recaudación del mes"
          value={money(stats.collectionsCurMonth)}
          hint="Pagos recibidos este mes"
        />
      </div>

      {/* Gráfico + Embudo */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Colocaciones vs. recaudación"
            description="Últimos 6 meses"
            action={
              <div className="flex items-center gap-4 text-[12.5px] text-zinc-500">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-zinc-900" />
                  Colocaciones
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-accent-500" />
                  Recaudación
                </span>
              </div>
            }
          />
          <PlacementsChart data={monthlySeries} />
        </Card>

        <Card>
          <CardHeader
            title="Embudo de leads"
            description={`Últimos 30 días · ${number(totalLeads30d)} leads`}
          />
          {totalLeads30d === 0 ? (
            <EmptyState icon={<Users className="h-8 w-8" />} title="Sin leads recientes" />
          ) : (
            <div className="space-y-3">
              {funnel30d.map((stage) => {
                const widthPct = Math.round((stage.count / maxFunnel) * 100);
                return (
                  <div key={stage.id} className="space-y-1">
                    <div className="flex items-center justify-between text-[13px]">
                      <span className="text-zinc-700">{stage.label}</span>
                      <span className="num text-zinc-500">
                        <span className="font-medium text-zinc-900">{number(stage.count)}</span>
                        <span className="ml-1.5 text-[12px] text-zinc-400">
                          {percent(stage.share, 0)}
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                      <div
                        className={
                          stage.id === "convertido"
                            ? "h-full rounded-full bg-accent-500"
                            : stage.id === "rechazado"
                              ? "h-full rounded-full bg-red-400"
                              : "h-full rounded-full bg-zinc-900"
                        }
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Fila inferior: Para hoy + Leads recientes + Conversaciones sin leer */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Para hoy */}
        <Card>
          <CardHeader
            title="Para hoy"
            description={todayTotal > 0 ? `${number(todayTotal)} pendientes` : "Agenda del día"}
          />
          {todayTotal === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-8 w-8" />}
              title="Todo al día"
              description="No tienes tareas, promesas ni cuotas por vencer hoy."
            />
          ) : (
            <div className="divide-y divide-zinc-100">
              {today.tasks.map((t) => {
                const href = t.leadId
                  ? `/app/leads/${t.leadId}`
                  : t.clientId
                    ? `/app/clientes/${t.clientId}`
                    : "/app/leads";
                return (
                  <Link
                    key={`task-${t.id}`}
                    href={href}
                    className="flex items-start justify-between gap-3 py-2.5 text-[13px] transition-colors hover:text-accent-600"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-zinc-800">{t.title}</div>
                      <div className="text-[12px] text-zinc-400">Tarea pendiente</div>
                    </div>
                    <Badge tone="neutral">Tarea</Badge>
                  </Link>
                );
              })}
              {today.promises.map((p) => (
                <Link
                  key={`prom-${p.id}`}
                  href={`/app/prestamos/${p.loan.id}`}
                  className="flex items-start justify-between gap-3 py-2.5 text-[13px] transition-colors hover:text-accent-600"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-zinc-800">
                      {fullName(p.client)}
                    </div>
                    <div className="num text-[12px] text-zinc-400">
                      Promesa {p.loan.code} · {money(p.promiseAmount ?? 0)}
                    </div>
                  </div>
                  <Badge tone="warning">Promesa</Badge>
                </Link>
              ))}
              {today.installments.map((inst) => (
                <Link
                  key={`inst-${inst.id}`}
                  href={`/app/prestamos/${inst.loan.id}`}
                  className="flex items-start justify-between gap-3 py-2.5 text-[13px] transition-colors hover:text-accent-600"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-zinc-800">
                      {fullName(inst.loan.client)}
                    </div>
                    <div className="num text-[12px] text-zinc-400">
                      {inst.loan.code} · Cuota {inst.number} · {money(inst.amount + inst.lateFee - inst.paidAmount)}
                    </div>
                  </div>
                  <Badge tone={inst.status === "vencida" ? "danger" : "info"}>
                    <CalendarClock className="h-3 w-3" strokeWidth={1.75} />
                    Hoy
                  </Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>

        {/* Leads recientes */}
        <Card>
          <CardHeader
            title="Leads recientes"
            action={
              <Link href="/app/leads" className="text-[12.5px] font-medium text-accent-600 hover:text-accent-700">
                Ver todos
              </Link>
            }
          />
          {recentLeads.length === 0 ? (
            <EmptyState icon={<Users className="h-8 w-8" />} title="Sin leads registrados" />
          ) : (
            <div className="divide-y divide-zinc-100">
              {recentLeads.map((l) => (
                <Link
                  key={l.id}
                  href={`/app/leads/${l.id}`}
                  className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-zinc-50/60"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[13.5px] font-medium text-zinc-900">
                      {fullName(l)}
                    </div>
                    <div className="num text-[12px] text-zinc-400">
                      {l.code} · {money(l.amount)} · {relative(l.createdAt)}
                    </div>
                  </div>
                  <Badge tone={stageTone(l.stage)}>
                    {l.stage === "evaluacion"
                      ? "Evaluación"
                      : l.stage.charAt(0).toUpperCase() + l.stage.slice(1)}
                  </Badge>
                </Link>
              ))}
            </div>
          )}
        </Card>

        {/* Conversaciones sin leer */}
        <Card>
          <CardHeader
            title="Conversaciones sin leer"
            action={
              <Link href="/app/conversaciones" className="text-[12.5px] font-medium text-accent-600 hover:text-accent-700">
                Abrir bandeja
              </Link>
            }
          />
          {unreadConversations.length === 0 ? (
            <EmptyState
              icon={<MessageCircle className="h-8 w-8" />}
              title="Bandeja al día"
              description="No hay mensajes sin leer en WhatsApp."
            />
          ) : (
            <div className="divide-y divide-zinc-100">
              {unreadConversations.map((c) => (
                <Link
                  key={c.id}
                  href={`/app/conversaciones?id=${c.id}`}
                  className="flex items-start justify-between gap-3 py-2.5 transition-colors hover:bg-zinc-50/60"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-medium text-zinc-900">
                        {c.name || phone(c.phone)}
                      </span>
                      <span className="text-[11.5px] text-zinc-400">{relative(c.lastMessageAt)}</span>
                    </div>
                    <p className="mt-0.5 truncate text-[12.5px] text-zinc-500">
                      {c.lastPreview || "Mensaje nuevo"}
                    </p>
                  </div>
                  <span className="num inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-accent-50 px-1.5 text-[11.5px] font-medium text-accent-700">
                    {c.unread}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
