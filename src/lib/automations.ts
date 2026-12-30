/**
 * Motor de automatizaciones de mensajería.
 *
 * - Disparadores por evento: fireAutomation("lead_creado", { leadId }) se llama desde el código.
 * - Disparadores programados: runScheduledAutomations() lo invoca /api/automations/run (cron diario
 *   o el botón "Ejecutar ahora"). Procesa cuota_por_vencer y cuota_vencida.
 * - Idempotencia: AutomationLog(automationId, targetKey) es único, nunca se envía dos veces lo mismo.
 *
 * Variables disponibles para plantillas (en el orden definido por Template.variables):
 *   nombre, monto, cuota, fecha, codigo, saldo, dias, enlace, etapa
 */
import { db } from "./db";
import { addDays, date, money, startOfDay } from "./format";
import { refreshAllLoans } from "./lending";
import { isWindowOpen, sendTemplate, sendText } from "./messaging";
import { simulateHumanTypingDelay } from "./waha";

type Ctx = Record<string, string>;
type Target = { phone: string; key: string; ctx: Ctx; leadId?: string; clientId?: string; name?: string };

export type AutomationEvent =
  | "lead_creado"
  | "lead_etapa"
  | "prestamo_desembolsado"
  | "pago_recibido"
  | "mensaje_entrante";

export async function fireAutomation(
  trigger: AutomationEvent,
  payload: { leadId?: string; loanId?: string; paymentId?: string; stage?: string; conversationId?: string; text?: string },
) {
  try {
    const automations = await db.automation.findMany({ where: { active: true, trigger } });
    if (!automations.length) return;
    for (const a of automations) {
      const cfg = parseConfig(a.config);
      let target: Target | null = null;

      if ((trigger === "lead_creado" || trigger === "lead_etapa") && payload.leadId) {
        if (trigger === "lead_etapa" && cfg.stage && cfg.stage !== payload.stage) continue;
        const lead = await db.lead.findUnique({ where: { id: payload.leadId } });
        if (!lead) continue;
        target = {
          phone: lead.phone,
          key: `lead:${lead.id}:${payload.stage ?? "new"}`,
          leadId: lead.id,
          name: `${lead.firstName} ${lead.lastName}`,
          ctx: { nombre: lead.firstName, monto: money(lead.amount), codigo: lead.code, etapa: payload.stage ?? lead.stage, enlace: appUrl() },
        };
      }

      if ((trigger === "prestamo_desembolsado" || trigger === "pago_recibido") && payload.loanId) {
        const loan = await db.loan.findUnique({
          where: { id: payload.loanId },
          include: { client: true, schedule: { orderBy: { number: "asc" } } },
        });
        if (!loan) continue;
        const payment = payload.paymentId ? await db.payment.findUnique({ where: { id: payload.paymentId } }) : null;
        const next = loan.schedule.find((i) => i.status !== "pagada");
        const balance = loan.schedule.reduce((s, i) => s + Math.max(0, i.amount + i.lateFee - i.paidAmount), 0);
        target = {
          phone: loan.client.phone,
          key: `${trigger}:${payment?.id ?? loan.id}`,
          clientId: loan.clientId,
          name: `${loan.client.firstName} ${loan.client.lastName}`,
          ctx: {
            nombre: loan.client.firstName,
            monto: money(payment?.amount ?? loan.principal),
            cuota: money(next?.amount ?? 0),
            fecha: next ? date(next.dueDate) : "—",
            codigo: loan.code,
            saldo: money(balance),
            enlace: appUrl(),
          },
        };
      }

      if (trigger === "mensaje_entrante" && payload.conversationId && payload.text) {
        const keywords = (cfg.keywords ?? []).map((k) => k.toLowerCase().trim()).filter(Boolean);
        const text = payload.text.toLowerCase();
        if (keywords.length && !keywords.some((k) => text.includes(k))) continue;
        const conv = await db.conversation.findUnique({ where: { id: payload.conversationId } });
        if (!conv || conv.botPaused) continue;

        const startedAt = new Date();
        await simulateHumanTypingDelay(conv.phone, { minSec: 10, maxSec: 30 });

        // Verificar que ningún agente humano haya respondido mientras simulaba escribir
        const [freshConv, agentReplied] = await Promise.all([
          db.conversation.findUnique({ where: { id: conv.id }, select: { botPaused: true } }),
          db.message.findFirst({
            where: { conversationId: conv.id, direction: "out", createdAt: { gte: startedAt } },
            select: { id: true },
          }),
        ]);
        if (!freshConv || freshConv.botPaused || agentReplied) continue;

        target = {
          phone: conv.phone,
          key: `msg:${conv.id}:${Date.now()}`,
          ctx: { nombre: conv.name?.split(" ")[0] ?? "", enlace: appUrl() },
        };
      }

      if (target) await deliver(a, target);
    }
  } catch (e) {
    console.error("[automations] error", e);
  }
}

/** Marca como incumplidas las promesas de pago cuya fecha ya pasó sin pago. */
export async function markBrokenPromises(referenceDate = new Date()) {
  const todayStart = startOfDay(referenceDate);
  const res = await db.collectionAction.updateMany({
    where: {
      promiseStatus: "pendiente",
      promiseDate: { lt: todayStart },
    },
    data: { promiseStatus: "incumplida" },
  });
  return res.count;
}

/** Procesa disparadores basados en fechas (cuotas y promesas de pago). Devuelve un resumen de lo enviado. */
export async function runScheduledAutomations() {
  // 1. Mantener al día estados de mora, intereses moratorios y promesas vencidas
  await refreshAllLoans().catch((e) => console.error("[automations] refreshAllLoans error", e));
  await markBrokenPromises().catch((e) => console.error("[automations] markBrokenPromises error", e));

  const automations = await db.automation.findMany({
    where: {
      active: true,
      trigger: { in: ["cuota_por_vencer", "cuota_vencida", "promesa_por_vencer", "promesa_incumplida"] },
    },
  });
  const summary: { automation: string; sent: number; failed: number; skipped: number }[] = [];
  const today = startOfDay(new Date());

  for (const a of automations) {
    const cfg = parseConfig(a.config);
    const s = { automation: a.name, sent: 0, failed: 0, skipped: 0 };

    if (a.trigger === "cuota_por_vencer" || a.trigger === "cuota_vencida") {
      const days = Math.max(0, Number(cfg.days ?? (a.trigger === "cuota_por_vencer" ? 3 : 1)));
      const target = a.trigger === "cuota_por_vencer" ? addDays(today, days) : addDays(today, -days);
      const installments = await db.installment.findMany({
        where: {
          status: { not: "pagada" },
          dueDate: { gte: target, lt: addDays(target, 1) },
          loan: { status: { in: ["vigente", "en_mora"] } },
        },
        include: { loan: { include: { client: true } } },
      });
      for (const inst of installments) {
        const c = inst.loan.client;
        const owed = Math.max(0, inst.amount + inst.lateFee - inst.paidAmount);
        const r = await deliver(a, {
          phone: c.phone,
          key: `installment:${inst.id}:${days}`,
          clientId: c.id,
          name: `${c.firstName} ${c.lastName}`,
          ctx: {
            nombre: c.firstName,
            monto: money(owed),
            cuota: money(owed),
            fecha: date(inst.dueDate),
            codigo: inst.loan.code,
            dias: String(days),
            enlace: `${appUrl()}/pagar?codigo=${encodeURIComponent(inst.loan.code)}&monto=${owed.toFixed(2)}`,
            enlace_pago: `${appUrl()}/pagar?codigo=${encodeURIComponent(inst.loan.code)}&monto=${owed.toFixed(2)}`,
          },
        });
        s[r]++;
      }
    } else if (a.trigger === "promesa_por_vencer" || a.trigger === "promesa_incumplida") {
      const defaultDays = a.trigger === "promesa_por_vencer" ? 0 : 1;
      const days = Math.max(0, Number(cfg.days ?? defaultDays));
      const target = a.trigger === "promesa_por_vencer" ? addDays(today, days) : addDays(today, -days);
      const expectedStatus = a.trigger === "promesa_por_vencer" ? "pendiente" : "incumplida";

      const promises = await db.collectionAction.findMany({
        where: {
          result: "promesa",
          promiseStatus: expectedStatus,
          promiseDate: { gte: target, lt: addDays(target, 1) },
          loan: { status: { in: ["vigente", "en_mora"] } },
        },
        include: {
          client: true,
          loan: true,
        },
      });

      for (const prom of promises) {
        const c = prom.client;
        const amount = prom.promiseAmount ?? 0;
        const r = await deliver(a, {
          phone: c.phone,
          key: `promise:${prom.id}:${expectedStatus}:${days}`,
          clientId: c.id,
          name: `${c.firstName} ${c.lastName}`,
          ctx: {
            nombre: c.firstName,
            monto: money(amount),
            cuota: money(amount),
            fecha: prom.promiseDate ? date(prom.promiseDate) : date(today),
            codigo: prom.loan.code,
            dias: String(days),
            enlace: `${appUrl()}/pagar?codigo=${encodeURIComponent(prom.loan.code)}&monto=${amount.toFixed(2)}`,
            enlace_pago: `${appUrl()}/pagar?codigo=${encodeURIComponent(prom.loan.code)}&monto=${amount.toFixed(2)}`,
          },
        });
        s[r]++;
      }
    }

    summary.push(s);
  }
  return summary;
}

async function deliver(
  a: { id: string; templateId: string | null; message: string | null },
  t: Target,
): Promise<"sent" | "failed" | "skipped"> {
  const already = await db.automationLog.findUnique({
    where: { automationId_targetKey: { automationId: a.id, targetKey: t.key } },
  });
  if (already) return "skipped";

  let ok = false;
  let detail = "";
  const ctx = { automationId: a.id, leadId: t.leadId, clientId: t.clientId, name: t.name };

  if (a.templateId) {
    const tpl = await db.template.findUnique({ where: { id: a.templateId } });
    if (!tpl) {
      detail = "Plantilla no encontrada";
    } else {
      const vars = tpl.variables.split(",").map((v) => v.trim()).filter(Boolean);
      const params = vars.map((v) => t.ctx[v] ?? "");
      const r = await sendTemplate(t.phone, tpl.name, params, ctx);
      ok = r.ok;
      detail = r.error ?? "";
    }
  } else if (a.message) {
    // Texto libre: Meta solo lo permite dentro de la ventana de 24 h
    const conv = await db.conversation.findUnique({ where: { phone: t.phone } });
    if (!isWindowOpen(conv?.lastInboundAt) && process.env.META_MOCK_MODE === "false") {
      detail = "Fuera de la ventana de 24 h: usa una plantilla aprobada";
    } else {
      const body = a.message.replace(/\{(\w+)\}/g, (_m, k: string) => t.ctx[k] ?? "");
      const r = await sendText(t.phone, body, ctx);
      ok = r.ok;
      detail = r.error ?? "";
    }
  }

  await db.automationLog.create({
    data: { automationId: a.id, targetKey: t.key, status: ok ? "enviado" : "fallido", detail: detail || null },
  });
  await db.automation.update({ where: { id: a.id }, data: { runs: { increment: 1 }, lastRunAt: new Date() } });
  return ok ? "sent" : "failed";
}

function parseConfig(raw: string): { days?: number; stage?: string; keywords?: string[] } {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
}

function appUrl() {
  return process.env.APP_URL || "http://localhost:3000";
}
