/* eslint-disable no-console */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { buildSchedule } from "../src/lib/loan";

const db = new PrismaClient();

// PRNG determinista para que la demo sea reproducible
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)]!;
const between = (a: number, b: number) => Math.round(a + rand() * (b - a));
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(between(8, 19), between(0, 59), 0, 0);
  return d;
};
const round2 = (n: number) => Math.round(n * 100) / 100;

const FIRST = ["Lucía", "Carlos", "María", "José", "Rosa", "Luis", "Ana", "Jorge", "Carmen", "Miguel", "Patricia", "Víctor", "Elena", "Raúl", "Sofía", "Diego", "Gabriela", "Fernando", "Milagros", "Pedro", "Daniela", "César", "Fiorella", "Andrés", "Karina", "Renzo", "Yolanda", "Óscar", "Valeria", "Hugo"];
const LAST = ["Quispe", "Flores", "Sánchez", "Rodríguez", "García", "Huamán", "Mendoza", "Rojas", "Vásquez", "Castillo", "Torres", "Chávez", "Ramírez", "Gutiérrez", "Mamani", "Díaz", "Salazar", "Paredes", "Espinoza", "Cárdenas"];
const DISTRICTS = ["San Juan de Lurigancho", "Comas", "Ate", "Los Olivos", "Villa El Salvador", "Surco", "San Martín de Porres", "Chorrillos", "Miraflores", "Callao"];

async function main() {
  console.log("Limpiando base de datos…");
  await db.treasuryMove.deleteMany();
  await db.cashSession.deleteMany();
  await db.operatingExpense.deleteMany();
  await db.capitalMove.deleteMany();
  await db.bankAccount.deleteMany();
  await db.automationLog.deleteMany();
  await db.automation.deleteMany();
  await db.message.deleteMany();
  await db.conversation.deleteMany();
  await db.template.deleteMany();
  await db.task.deleteMany();
  await db.activity.deleteMany();
  await db.collectionAction.deleteMany();
  await db.payment.deleteMany();
  await db.installment.deleteMany();
  await db.loan.deleteMany();
  await db.document.deleteMany();
  await db.lead.deleteMany();
  await db.client.deleteMany();
  await db.otpCode.deleteMany();
  await db.setting.deleteMany();
  await db.user.deleteMany();

  console.log("Usuarios…");
  const pwd = await bcrypt.hash("Fintech2026", 10);
  const admin = await db.user.create({ data: { name: "Andrea Salinas", email: "admin@fintech.pe", passwordHash: pwd, role: "admin" } });
  const asesor1 = await db.user.create({ data: { name: "Marco Villanueva", email: "asesor@fintech.pe", passwordHash: pwd, role: "asesor" } });
  const asesor2 = await db.user.create({ data: { name: "Claudia Ríos", email: "claudia@fintech.pe", passwordHash: pwd, role: "asesor" } });
  const analista = await db.user.create({ data: { name: "Bruno Herrera", email: "analista@fintech.pe", passwordHash: pwd, role: "analista" } });
  const cobranza = await db.user.create({ data: { name: "Silvia Ortega", email: "cobranza@fintech.pe", passwordHash: pwd, role: "cobranza" } });
  await db.user.create({ data: { name: "Rosa Méndez", email: "caja@fintech.pe", passwordHash: pwd, role: "caja" } });
  const sellers = [asesor1, asesor2];

  console.log("Configuración…");
  const settings: Record<string, string> = {
    company_name: "Fintech",
    company_ruc: "20612345678",
    min_amount: "100",
    max_amount: "1000",
    min_installments: "3",
    max_installments: "6",
    monthly_rate: "0.14",
    disbursement_fee: "20",
    igv_rate: "0.18",
    late_fee_daily: "0.001",
  };
  for (const [key, value] of Object.entries(settings)) await db.setting.create({ data: { key, value } });

  console.log("Plantillas de WhatsApp…");
  const tpl = async (name: string, category: string, body: string, variables: string) =>
    db.template.create({ data: { name, category, body, variables, language: "es" } });
  await tpl("codigo_verificacion", "authentication", "{{1}} es tu código de verificación. Por tu seguridad, no lo compartas.", "codigo");
  const tBienvenida = await tpl("bienvenida_solicitud", "utility", "Hola {{1}}, recibimos tu solicitud {{2}} por {{3}}. Un asesor te contactará en breve.", "nombre,codigo,monto");
  const tAprobado = await tpl("solicitud_aprobada", "utility", "¡Buenas noticias, {{1}}! Tu solicitud {{2}} fue aprobada. Responde a este mensaje para coordinar el desembolso.", "nombre,codigo");
  const tDesembolso = await tpl("prestamo_desembolsado", "utility", "Hola {{1}}, desembolsamos tu préstamo {{2}} por {{3}}. Tu primera cuota de {{4}} vence el {{5}}.", "nombre,codigo,monto,cuota,fecha");
  const tRecordatorio = await tpl("recordatorio_cuota", "utility", "Hola {{1}}, te recordamos que tu cuota de {{2}} del préstamo {{3}} vence el {{4}}. Puedes pagar por Yape, Plin o transferencia.", "nombre,cuota,codigo,fecha");
  const tVencida = await tpl("cuota_vencida", "utility", "Hola {{1}}, tu cuota de {{2}} del préstamo {{3}} venció el {{4}}. Regulariza hoy para evitar mayores cargos. Responde si necesitas ayuda.", "nombre,cuota,codigo,fecha");
  const tPago = await tpl("pago_confirmado", "utility", "Gracias {{1}}, registramos tu pago de {{2}} en el préstamo {{3}}. Saldo pendiente: {{4}}.", "nombre,monto,codigo,saldo");
  await tpl("oferta_renovacion", "marketing", "Hola {{1}}, por tu buen historial tienes un nuevo préstamo preaprobado. Solicítalo aquí: {{2}}", "nombre,enlace");

  console.log("Automatizaciones…");
  await db.automation.createMany({
    data: [
      { name: "Bienvenida a nuevos leads", description: "Confirma la recepción de la solicitud", trigger: "lead_creado", templateId: tBienvenida.id },
      { name: "Aviso de aprobación", description: "Cuando el analista aprueba la solicitud", trigger: "lead_etapa", config: JSON.stringify({ stage: "aprobado" }), templateId: tAprobado.id },
      { name: "Confirmación de desembolso", trigger: "prestamo_desembolsado", templateId: tDesembolso.id },
      { name: "Recordatorio 3 días antes", description: "Prevención de mora", trigger: "cuota_por_vencer", config: JSON.stringify({ days: 3 }), templateId: tRecordatorio.id },
      { name: "Recordatorio el día de pago", trigger: "cuota_por_vencer", config: JSON.stringify({ days: 0 }), templateId: tRecordatorio.id },
      { name: "Mora temprana (1 día)", trigger: "cuota_vencida", config: JSON.stringify({ days: 1 }), templateId: tVencida.id },
      { name: "Mora (7 días)", trigger: "cuota_vencida", config: JSON.stringify({ days: 7 }), templateId: tVencida.id, active: false },
      { name: "Confirmación de pago", trigger: "pago_recibido", templateId: tPago.id },
      { name: "Respuesta: medios de pago", description: "Responde automáticamente cuando preguntan cómo pagar", trigger: "mensaje_entrante", config: JSON.stringify({ keywords: ["cuenta", "yape", "plin", "pagar"] }), message: "Hola {nombre}, puedes pagar por Yape o Plin al 987 654 321 (Fintech SAC) o por transferencia a la cuenta BCP 191-2345678-0-12. Envíanos la constancia por aquí." },
    ],
  });

  console.log("Clientes y préstamos…");
  const usedDni = new Set<string>();
  const newDni = () => {
    let d: string;
    do d = String(between(10000000, 79999999));
    while (usedDni.has(d));
    usedDni.add(d);
    return d;
  };
  const newPhone = () => `519${between(10000000, 99999999)}`;

  let clientSeq = 0;
  let loanSeq = 0;
  let leadSeq = 0;
  const clients: { id: string; phone: string; firstName: string; lastName: string }[] = [];

  for (let i = 0; i < 34; i++) {
    const firstName = pick(FIRST);
    const lastName = `${pick(LAST)} ${pick(LAST)}`;
    const created = daysAgo(between(20, 200));
    const income = between(12, 60) * 100;
    const client = await db.client.create({
      data: {
        code: `C-${String(++clientSeq).padStart(6, "0")}`,
        firstName,
        lastName,
        dni: newDni(),
        birthDate: new Date(between(1965, 2003), between(0, 11), between(1, 28)),
        phone: newPhone(),
        email: `${firstName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")}.${i}@correo.pe`,
        district: pick(DISTRICTS),
        address: `Av. ${pick(LAST)} ${between(100, 2500)}`,
        employment: pick(["dependiente", "independiente", "negocio_propio"]),
        monthlyIncome: income,
        creditLimit: Math.round(income * 2.5),
        riskLevel: pick(["bajo", "bajo", "medio", "medio", "alto"]),
        ownerId: pick(sellers).id,
        tags: pick(["", "recurrente", "referido", "", "vip"]),
        createdAt: created,
      },
    });
    clients.push(client);

    // Lead de origen convertido
    await db.lead.create({
      data: {
        code: `L-${String(++leadSeq).padStart(6, "0")}`,
        firstName,
        lastName,
        dni: client.dni,
        phone: client.phone,
        phoneVerified: true,
        email: client.email,
        amount: between(5, 50) * 100,
        installments: pick([3, 6, 6, 9, 12]),
        monthlyIncome: income,
        employment: client.employment,
        purpose: pick(["negocio", "salud", "educacion", "hogar", "deudas"]),
        stage: "convertido",
        score: between(55, 92),
        source: pick(["portal", "portal", "facebook", "whatsapp", "referido"]),
        termsVersion: "2026-12",
        termsAcceptedAt: created,
        ocrMatch: true,
        ownerId: client.ownerId,
        clientId: client.id,
        createdAt: new Date(created.getTime() - 86400000 * between(1, 4)),
      },
    });

    // 1-2 préstamos por cliente
    const nLoans = rand() < 0.3 ? 2 : 1;
    for (let k = 0; k < nLoans; k++) {
      const principal = between(5, 60) * 100;
      const installments = pick([3, 6, 6, 9, 12]);
      const frequency = pick(["mensual", "mensual", "mensual", "quincenal"]);
      const monthlyRate = pick([0.039, 0.045, 0.045, 0.052]);
      const start = daysAgo(between(10, 190));
      const rows = buildSchedule({ principal, monthlyRate, installments, frequency, startDate: start });
      // Perfil de pago: puntual, atrasado o moroso
      const profile = rand();
      const behaviour = profile < 0.62 ? "puntual" : profile < 0.85 ? "atrasado" : "moroso";
      const today = new Date();
      let status = "vigente";
      const loan = await db.loan.create({
        data: {
          code: `P-${String(++loanSeq).padStart(6, "0")}`,
          clientId: client.id,
          principal,
          monthlyRate,
          installments,
          frequency,
          totalAmount: round2(rows.reduce((s, r) => s + r.amount, 0)),
          startDate: start,
          disbursedAt: start,
          status,
          createdAt: start,
        },
      });
      let anyOverdue = false;
      let allPaid = true;
      for (const r of rows) {
        const due = r.dueDate;
        const isPast = due < today;
        let paidAmount = 0;
        let instStatus = "pendiente";
        let paidAt: Date | null = null;
        let lateFee = 0;
        if (isPast) {
          const pays = behaviour === "puntual" || (behaviour === "atrasado" && rand() < 0.8) || (behaviour === "moroso" && r.number <= 1);
          if (pays) {
            paidAmount = r.amount;
            instStatus = "pagada";
            paidAt = new Date(due.getTime() + (behaviour === "puntual" ? -between(0, 2) : between(1, 9)) * 86400000);
            if (paidAt > today) paidAt = today;
            await db.payment.create({
              data: {
                loanId: loan.id,
                amount: r.amount,
                method: pick(["yape", "transferencia", "plin", "transferencia", "deposito"]),
                reference: `OP${between(100000, 999999)}`,
                paidAt,
                userId: pick([cobranza.id, admin.id]),
                createdAt: paidAt,
              },
            });
          } else {
            const late = Math.round((today.getTime() - due.getTime()) / 86400000);
            lateFee = round2(r.amount * 0.001 * late);
            instStatus = "vencida";
            anyOverdue = true;
            allPaid = false;
          }
        } else {
          allPaid = false;
        }
        await db.installment.create({
          data: { loanId: loan.id, number: r.number, dueDate: due, principal: r.principal, interest: r.interest, amount: r.amount, paidAmount, status: instStatus, paidAt, lateFee },
        });
      }
      status = allPaid ? "pagado" : anyOverdue ? "en_mora" : "vigente";
      await db.loan.update({ where: { id: loan.id }, data: { status, closedAt: allPaid ? today : null } });

      if (status === "en_mora") {
        await db.collectionAction.create({
          data: {
            loanId: loan.id,
            clientId: client.id,
            type: pick(["llamada", "whatsapp"]),
            result: pick(["no_contesta", "promesa", "contactado"]),
            note: "Gestión inicial de mora",
            userId: cobranza.id,
            createdAt: daysAgo(between(1, 6)),
          },
        });
        if (rand() < 0.5) {
          await db.collectionAction.create({
            data: {
              loanId: loan.id,
              clientId: client.id,
              type: "llamada",
              result: "promesa",
              promiseDate: new Date(Date.now() + between(-2, 5) * 86400000),
              promiseAmount: rows[0]!.amount,
              promiseStatus: "pendiente",
              note: "Cliente se compromete a pagar",
              userId: cobranza.id,
              createdAt: daysAgo(between(0, 3)),
            },
          });
        }
      }
      await db.activity.create({ data: { type: "sistema", description: `Préstamo ${loan.code} desembolsado`, clientId: client.id, createdAt: start } });
    }
  }

  console.log("Leads en el pipeline…");
  const stages = ["nuevo", "nuevo", "nuevo", "contactado", "contactado", "evaluacion", "evaluacion", "aprobado", "rechazado"];
  const leads: { id: string; phone: string; firstName: string; lastName: string; stage: string }[] = [];
  for (let i = 0; i < 46; i++) {
    const firstName = pick(FIRST);
    const lastName = `${pick(LAST)} ${pick(LAST)}`;
    const stage = pick(stages);
    const created = daysAgo(stage === "nuevo" ? between(0, 4) : between(2, 75));
    const verified = rand() < 0.85;
    const lead = await db.lead.create({
      data: {
        code: `L-${String(++leadSeq).padStart(6, "0")}`,
        firstName,
        lastName,
        dni: newDni(),
        birthDate: new Date(between(1968, 2005), between(0, 11), between(1, 28)),
        phone: newPhone(),
        phoneVerified: verified,
        email: rand() < 0.7 ? `${firstName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")}${between(1, 99)}@correo.pe` : null,
        amount: between(3, 80) * 100,
        installments: pick([3, 6, 6, 9, 12, 18]),
        monthlyIncome: between(10, 55) * 100,
        employment: pick(["dependiente", "independiente", "negocio_propio", "otro"]),
        purpose: pick(["negocio", "salud", "educacion", "hogar", "deudas", "otro"]),
        stage,
        score: between(25, 95),
        source: pick(["portal", "portal", "portal", "facebook", "whatsapp", "referido"]),
        utmSource: rand() < 0.4 ? pick(["facebook", "google", "tiktok"]) : null,
        utmCampaign: rand() < 0.3 ? pick(["navidad-2026", "capital-negocio", "remarketing"]) : null,
        lostReason: stage === "rechazado" ? pick(["Capacidad de pago insuficiente", "Datos inconsistentes", "No responde", "Desistió"]) : null,
        termsVersion: "2026-12",
        termsAcceptedAt: created,
        ocrMatch: verified ? rand() < 0.85 : null,
        ownerId: stage === "nuevo" && rand() < 0.5 ? null : pick(sellers).id,
        createdAt: created,
      },
    });
    leads.push(lead);
    await db.activity.create({ data: { type: "sistema", description: "Solicitud recibida desde el portal", leadId: lead.id, createdAt: created } });
    if (stage !== "nuevo") {
      await db.activity.create({ data: { type: "etapa", description: `Etapa cambiada a ${stage}`, leadId: lead.id, userId: lead.ownerId ?? asesor1.id, createdAt: new Date(created.getTime() + 3600000 * between(2, 30)) } });
    }
    if (rand() < 0.35 && stage !== "rechazado") {
      await db.task.create({
        data: {
          title: pick(["Llamar para validar ingresos", "Solicitar boleta de pago", "Confirmar dirección", "Enviar propuesta"]),
          dueAt: new Date(Date.now() + between(-2, 4) * 86400000),
          leadId: lead.id,
          assigneeId: lead.ownerId ?? asesor1.id,
        },
      });
    }
  }

  console.log("Conversaciones…");
  const convTargets = [
    ...clients.slice(0, 10).map((c) => ({ ...c, clientId: c.id as string | undefined, leadId: undefined as string | undefined })),
    ...leads.slice(0, 8).map((l) => ({ ...l, leadId: l.id as string | undefined, clientId: undefined as string | undefined })),
  ];
  const inbound = ["Hola, quisiera saber cuánto me falta pagar", "Buenas tardes, ¿a qué cuenta deposito?", "Ya hice el pago por Yape, adjunto constancia", "¿Puedo adelantar mis cuotas?", "Hola, ¿mi solicitud fue aprobada?", "Necesito más plazo para esta cuota", "Gracias por la atención", "¿Cuáles son los requisitos para un nuevo préstamo?"];
  const outbound = ["Hola, con gusto te ayudo. Dame un momento por favor.", "Tu saldo pendiente es de S/ 840.50. ¿Deseas que te envíe los medios de pago?", "Recibido, en breve validamos tu pago.", "Claro, puedes adelantar cuotas sin penalidad.", "Tu solicitud está en evaluación, te escribimos hoy mismo."];
  for (const [idx, t] of convTargets.entries()) {
    const conv = await db.conversation.create({
      data: {
        phone: t.phone,
        name: `${t.firstName} ${t.lastName}`,
        clientId: t.clientId,
        leadId: t.leadId,
        assigneeId: idx % 3 === 0 ? cobranza.id : pick(sellers).id,
        status: idx < 12 ? "abierta" : pick(["pendiente", "cerrada"]),
      },
    });
    const n = between(2, 7);
    let at = daysAgo(between(0, 5)).getTime() - n * 1800000;
    let last = "";
    let lastIn: Date | null = null;
    let unread = 0;
    for (let m = 0; m < n; m++) {
      const isIn = m % 2 === 0;
      const body = isIn ? pick(inbound) : pick(outbound);
      at += between(2, 50) * 60000;
      const createdAt = new Date(Math.min(at, Date.now() - 60000));
      await db.message.create({
        data: {
          conversationId: conv.id,
          direction: isIn ? "in" : "out",
          body,
          status: isIn ? "recibido" : pick(["entregado", "leido", "leido"]),
          userId: isIn ? null : conv.assigneeId,
          waMessageId: `wamid.seed.${conv.id}.${m}`,
          createdAt,
        },
      });
      last = body;
      if (isIn) {
        lastIn = createdAt;
        unread = idx < 6 && m === n - 1 ? between(1, 3) : 0;
      }
    }
    await db.conversation.update({ where: { id: conv.id }, data: { lastMessageAt: new Date(Math.min(at, Date.now() - 60000)), lastInboundAt: lastIn, lastPreview: last, unread } });
  }

  for (const [kind, val] of [["lead", leadSeq], ["client", clientSeq], ["loan", loanSeq]] as const) {
    await db.setting.create({ data: { key: `seq_${kind}`, value: String(val) } });
  }

  console.log("Tesorería y contabilidad ERP…");
  const accBcp = await db.bankAccount.create({ data: { name: "BCP Soles", bank: "BCP", accountNumber: "191-2345678-0-12", balance: 42500 } });
  const accInter = await db.bankAccount.create({ data: { name: "Interbank Soles", bank: "Interbank", accountNumber: "200-3004567890", balance: 15800 } });
  const accYape = await db.bankAccount.create({ data: { name: "Yape Empresa", bank: "Yape", accountNumber: "987654321", balance: 6420 } });
  await db.bankAccount.create({ data: { name: "Plin Empresa", bank: "Plin", accountNumber: "987654321", balance: 3150 } });

  await db.capitalMove.create({
    data: { type: "aporte", partnerName: "Capital Fundador", amount: 80000, accountId: accBcp.id, note: "Aporte inicial para colocación", userId: admin.id, movedAt: daysAgo(120) },
  });
  await db.treasuryMove.create({
    data: { accountId: accBcp.id, type: "ingreso", category: "aporte_capital", amount: 80000, description: "Aporte de capital: Capital Fundador", userId: admin.id, movedAt: daysAgo(120) },
  });

  const exp1 = await db.operatingExpense.create({
    data: { category: "marketing", supplier: "Meta Platforms", ruc: "20600000001", documentNumber: "F001-00112", description: "Campaña de captación de leads", subtotal: 1016.95, igvAmount: 183.05, amount: 1200, hasIgvCredit: true, accountId: accBcp.id, status: "pagado", expenseDate: daysAgo(12), userId: admin.id },
  });
  const exp2 = await db.operatingExpense.create({
    data: { category: "tecnologia", supplier: "Cloud Hosting SAC", ruc: "20541234567", documentNumber: "F002-00845", description: "Servidores y API WhatsApp", subtotal: 423.73, igvAmount: 76.27, amount: 500, hasIgvCredit: true, accountId: accInter.id, status: "pagado", expenseDate: daysAgo(5), userId: admin.id },
  });
  await db.treasuryMove.createMany({
    data: [
      { accountId: accBcp.id, type: "egreso", category: "gasto_operativo", amount: 1200, igvAmount: 183.05, description: "Gasto: Campaña de captación de leads (Meta Platforms)", reference: "F001-00112", expenseId: exp1.id, userId: admin.id, movedAt: daysAgo(12) },
      { accountId: accInter.id, type: "egreso", category: "gasto_operativo", amount: 500, igvAmount: 76.27, description: "Gasto: Servidores y API WhatsApp (Cloud Hosting SAC)", reference: "F002-00845", expenseId: exp2.id, userId: admin.id, movedAt: daysAgo(5) },
      { accountId: accYape.id, type: "ingreso", category: "pago_cuota", amount: 340, description: "Cobro de cuota Yape", reference: "OP771234", userId: admin.id, movedAt: daysAgo(2) },
    ],
  });

  console.log(`Listo: ${clientSeq} clientes, ${loanSeq} préstamos, ${leadSeq} leads.`);
  console.log("Acceso: admin@fintech.pe / Fintech2026");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
