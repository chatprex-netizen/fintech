import { NextRequest } from "next/server";
import { apiUser } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  COLLECTION_ACTION_TYPES,
  COLLECTION_RESULTS,
  EXPENSE_CATEGORIES,
  FREQUENCIES,
  INSTALLMENT_STATUS,
  LEAD_SOURCES,
  LOAN_STATUS,
  MESSAGE_STATUS,
  PAYMENT_METHODS,
  stageLabel,
} from "@/lib/constants";
import { daysPastDue, outstanding, overdueAmount } from "@/lib/lending";
import { getBusinessMetrics, resolveDateRange } from "@/lib/metrics";

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString().slice(0, 19).replace("T", " ") : String(v);
  if (/[;"\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(";"), ...rows.map((r) => r.map(csvCell).join(";"))];
  return `\uFEFF${lines.join("\r\n")}`;
}

function parseDateBounds(desde: string | null, hasta: string | null) {
  const from = desde ? new Date(`${desde}T00:00:00`) : undefined;
  const to = hasta ? new Date(`${hasta}T23:59:59.999`) : undefined;
  const validFrom = from && !Number.isNaN(from.getTime()) ? from : undefined;
  const validTo = to && !Number.isNaN(to.getTime()) ? to : undefined;
  if (!validFrom && !validTo) return undefined;
  return {
    ...(validFrom ? { gte: validFrom } : {}),
    ...(validTo ? { lte: validTo } : {}),
  };
}

export async function GET(req: NextRequest) {
  const user = await apiUser();
  if (user instanceof Response) return user;

  const { searchParams } = new URL(req.url);
  const tipo = searchParams.get("tipo") ?? "leads";
  const desde = searchParams.get("desde");
  const hasta = searchParams.get("hasta");
  const range = parseDateBounds(desde, hasta);

  let csv = "";
  let filename = `prestia-${tipo}.csv`;

  switch (tipo) {
    case "leads": {
      const rows = await db.lead.findMany({
        where: range ? { createdAt: range } : undefined,
        include: { owner: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      });
      csv = toCsv(
        ["Código", "Nombres", "Apellidos", "DNI", "Teléfono", "Correo", "Monto", "Cuotas", "Etapa", "Fuente", "Score", "Asesor", "Fecha"],
        rows.map((r) => [
          r.code,
          r.firstName,
          r.lastName,
          r.dni,
          r.phone,
          r.email ?? "",
          r.amount.toFixed(2),
          r.installments,
          stageLabel(r.stage),
          LEAD_SOURCES[r.source] ?? r.source,
          r.score ?? "",
          r.owner?.name ?? "",
          r.createdAt,
        ]),
      );
      break;
    }
    case "clientes": {
      const rows = await db.client.findMany({
        where: range ? { createdAt: range } : undefined,
        include: { owner: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      });
      csv = toCsv(
        ["Código", "Nombres", "Apellidos", "DNI", "Teléfono", "Correo", "Distrito", "Ingreso mensual", "Línea", "Riesgo", "Estado", "Asesor", "Fecha"],
        rows.map((r) => [
          r.code,
          r.firstName,
          r.lastName,
          r.dni,
          r.phone,
          r.email ?? "",
          r.district ?? "",
          r.monthlyIncome?.toFixed(2) ?? "",
          r.creditLimit.toFixed(2),
          r.riskLevel,
          r.status,
          r.owner?.name ?? "",
          r.createdAt,
        ]),
      );
      break;
    }
    case "prestamos": {
      const rows = await db.loan.findMany({
        where: range ? { startDate: range } : undefined,
        include: { client: { select: { code: true, firstName: true, lastName: true, dni: true } } },
        orderBy: { startDate: "desc" },
      });
      csv = toCsv(
        ["Código", "Cliente", "DNI", "Capital", "TEM %", "Cuotas", "Frecuencia", "Total", "Estado", "Fecha inicio", "Desembolso"],
        rows.map((r) => [
          r.code,
          `${r.client.firstName} ${r.client.lastName}`,
          r.client.dni,
          r.principal.toFixed(2),
          (r.monthlyRate * 100).toFixed(2),
          r.installments,
          r.frequency,
          r.totalAmount.toFixed(2),
          LOAN_STATUS[r.status]?.label ?? r.status,
          r.startDate,
          r.disbursedAt ?? "",
        ]),
      );
      break;
    }
    case "cuotas": {
      const rows = await db.installment.findMany({
        where: range ? { dueDate: range } : undefined,
        include: {
          loan: {
            select: {
              code: true,
              client: { select: { firstName: true, lastName: true, dni: true } },
            },
          },
        },
        orderBy: { dueDate: "asc" },
      });
      csv = toCsv(
        ["Préstamo", "Cliente", "DNI", "Nro cuota", "Vencimiento", "Capital", "Interés", "Cuota", "Mora", "Pagado", "Estado"],
        rows.map((r) => [
          r.loan.code,
          `${r.loan.client.firstName} ${r.loan.client.lastName}`,
          r.loan.client.dni,
          r.number,
          r.dueDate,
          r.principal.toFixed(2),
          r.interest.toFixed(2),
          r.amount.toFixed(2),
          r.lateFee.toFixed(2),
          r.paidAmount.toFixed(2),
          INSTALLMENT_STATUS[r.status]?.label ?? r.status,
        ]),
      );
      break;
    }
    case "pagos": {
      const rows = await db.payment.findMany({
        where: range ? { paidAt: range } : undefined,
        include: {
          loan: {
            select: {
              code: true,
              client: { select: { firstName: true, lastName: true, dni: true } },
            },
          },
          user: { select: { name: true } },
        },
        orderBy: { paidAt: "desc" },
      });
      csv = toCsv(
        ["Préstamo", "Cliente", "DNI", "Monto", "Método", "Banco", "Referencia", "Estado", "Registrado por", "Fecha pago"],
        rows.map((r) => [
          r.loan.code,
          `${r.loan.client.firstName} ${r.loan.client.lastName}`,
          r.loan.client.dni,
          r.amount.toFixed(2),
          PAYMENT_METHODS[r.method] ?? r.method,
          r.bank ?? "",
          r.reference ?? "",
          r.status,
          r.user?.name ?? "",
          r.paidAt,
        ]),
      );
      break;
    }
    case "gestiones": {
      const rows = await db.collectionAction.findMany({
        where: range ? { createdAt: range } : undefined,
        include: {
          loan: { select: { code: true } },
          client: { select: { firstName: true, lastName: true, dni: true } },
          user: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      csv = toCsv(
        ["Préstamo", "Cliente", "DNI", "Tipo", "Resultado", "Fecha promesa", "Monto promesa", "Estado promesa", "Gestor", "Fecha"],
        rows.map((r) => [
          r.loan.code,
          `${r.client.firstName} ${r.client.lastName}`,
          r.client.dni,
          COLLECTION_ACTION_TYPES[r.type] ?? r.type,
          r.result ? COLLECTION_RESULTS[r.result] ?? r.result : "",
          r.promiseDate ?? "",
          r.promiseAmount?.toFixed(2) ?? "",
          r.promiseStatus ?? "",
          r.user?.name ?? "",
          r.createdAt,
        ]),
      );
      break;
    }
    case "mensajes": {
      const rows = await db.message.findMany({
        where: range ? { createdAt: range } : undefined,
        include: {
          conversation: { select: { phone: true, name: true } },
          user: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      csv = toCsv(
        ["Teléfono", "Contacto", "Dirección", "Tipo", "Estado", "Plantilla", "Usuario", "Mensaje", "Fecha"],
        rows.map((r) => [
          r.conversation.phone,
          r.conversation.name ?? "",
          r.direction === "in" ? "Entrante" : "Saliente",
          r.type,
          MESSAGE_STATUS[r.status] ?? r.status,
          r.templateName ?? "",
          r.user?.name ?? "",
          r.body,
          r.createdAt,
        ]),
      );
      break;
    }
    case "cartera_vigente": {
      const loans = await db.loan.findMany({
        where: { status: { in: ["vigente", "en_mora"] } },
        include: {
          client: {
            select: {
              firstName: true,
              lastName: true,
              dni: true,
              owner: { select: { name: true, supervisor: { select: { name: true } } } },
            },
          },
          schedule: { orderBy: { number: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      });
      csv = toCsv(
        ["Préstamo", "Cliente", "DNI", "Asesor", "Supervisor", "Modalidad", "TEM %", "Capital", "Capital pendiente", "Saldo total", "Saldo vencido", "Mora", "Días atraso", "Próx. vencimiento", "Estado"],
        loans.map((l) => {
          const dpd = daysPastDue(l.schedule);
          const totalOut = outstanding(l.schedule);
          const overdue = overdueAmount(l.schedule);
          const lateFee = l.schedule.reduce((s, i) => s + i.lateFee, 0);
          let prinOut = 0;
          for (const inst of l.schedule) {
            if (inst.status === "pagada") continue;
            const r = inst.amount > 0 ? Math.min(1, inst.paidAmount / inst.amount) : 1;
            prinOut += Math.max(0, inst.principal * (1 - r));
          }
          const nextInst = l.schedule.find((i) => i.status !== "pagada");
          return [
            l.code,
            `${l.client.firstName} ${l.client.lastName}`,
            l.client.dni,
            l.client.owner?.name ?? "Sin asignar",
            l.client.owner?.supervisor?.name ?? "Sin supervisor",
            FREQUENCIES[l.frequency]?.label ?? l.frequency,
            (l.monthlyRate * 100).toFixed(2),
            l.principal.toFixed(2),
            prinOut.toFixed(2),
            totalOut.toFixed(2),
            overdue.toFixed(2),
            lateFee.toFixed(2),
            dpd,
            nextInst ? nextInst.dueDate : "",
            LOAN_STATUS[l.status]?.label ?? l.status,
          ];
        }),
      );
      break;
    }
    case "morosidad": {
      const resolved = resolveDateRange("custom", desde ?? undefined, hasta ?? undefined);
      const metrics = await getBusinessMetrics(resolved);
      csv = toCsv(
        ["Préstamo", "Cliente", "DNI", "Asesor", "Supervisor", "Días atraso", "Saldo vencido", "Mora acumulada", "Saldo total"],
        metrics.morosidad.delinquentLoans.map((r) => [
          r.code,
          r.clientName,
          r.clientDni,
          r.advisorName,
          r.supervisorName,
          r.daysPastDue,
          r.overdueBalance.toFixed(2),
          r.lateFee.toFixed(2),
          r.totalOutstanding.toFixed(2),
        ]),
      );
      break;
    }
    case "resultados": {
      const resolved = resolveDateRange(desde && hasta ? "custom" : "30d", desde ?? undefined, hasta ?? undefined);
      const metrics = await getBusinessMetrics(resolved);
      const res = metrics.resultados;
      const rows: unknown[][] = [
        ["Ingresos financieros", "Intereses compensatorios cobrados", res.interestCollected.toFixed(2)],
        ["Ingresos financieros", "Gastos administrativos cobrados", res.feesCollected.toFixed(2)],
        ["Ingresos financieros", "Intereses moratorios cobrados", res.lateFeesCollected.toFixed(2)],
        ["Ingresos financieros", "Total ingresos financieros brutos", res.grossFinancialIncome.toFixed(2)],
        ["Gastos operativos", "Total gastos operativos (sin IGV)", res.operatingExpensesTotal.toFixed(2)],
        ...res.expensesByCategory.map((e) => ["Gasto por categoría", EXPENSE_CATEGORIES[e.category] ?? e.label, e.amount.toFixed(2)]),
        ["Resultado", "Resultado operativo neto", res.netOperatingResult.toFixed(2)],
        ["Riesgo", "Provisión estimada por incobrabilidad", res.expectedLossProvision.toFixed(2)],
        ["Resultado", "Resultado neto ajustado por riesgo", res.resultAfterProvision.toFixed(2)],
        ["Spread", "TEM promedio ponderada (%)", (res.weightedAvgTem * 100).toFixed(2)],
        ["Spread", "Rendimiento efectivo mensual (%)", (res.monthlyYieldRate * 100).toFixed(2)],
        ["Spread", "Costo operativo mensual s/ cartera (%)", (res.monthlyOpCostRate * 100).toFixed(2)],
        ["Spread", "Spread neto mensual (%)", (res.netSpreadMonthly * 100).toFixed(2)],
      ];
      csv = toCsv(["Grupo", "Concepto", "Valor"], rows);
      break;
    }
    default:
      return Response.json({ error: "Tipo de exportación inválido" }, { status: 400 });
  }

  if (desde && hasta) filename = `prestia-${tipo}-${desde}_${hasta}.csv`;

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
