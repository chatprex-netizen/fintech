import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

/**
 * Inicialización idempotente para producción (Coolify / VPS).
 * Solo crea el usuario administrador, parámetros comerciales Fintech,
 * cuenta bancaria inicial y plantillas si la tabla User está vacía.
 */
async function main() {
  const existingUsers = await db.user.count();
  if (existingUsers > 0) {
    console.log(`Bootstrap omitido: ya existen ${existingUsers} usuario(s) en la base de datos.`);
    return;
  }

  console.log("Inicializando base de datos Fintech en producción...");

  const adminEmail = process.env.ADMIN_EMAIL?.trim() || "admin@fintech.pe";
  const adminPassword = process.env.ADMIN_PASSWORD?.trim() || "Fintech2026!";
  const passwordHash = await bcrypt.hash(adminPassword, 10);

  await db.user.create({
    data: {
      name: "Administrador Fintech",
      email: adminEmail,
      passwordHash,
      role: "admin",
      active: true,
    },
  });

  const defaults = {
    company_name: "Fintech",
    min_amount: "100",
    max_amount: "1000",
    min_installments: "3",
    max_installments: "6",
    monthly_rate: "0.14",
    disbursement_fee: "20",
    igv_rate: "0.18",
    late_fee_daily: "0.001",
    payment_yape_enabled: "true",
    payment_plin_enabled: "true",
    payment_transferencia_enabled: "true",
  };

  for (const [key, value] of Object.entries(defaults)) {
    await db.setting.upsert({
      where: { key },
      create: { key, value },
      update: {},
    });
  }

  const bankCount = await db.bankAccount.count();
  if (bankCount === 0) {
    await db.bankAccount.create({
      data: {
        name: "Cuenta Principal",
        bank: "BCP",
        type: "banco",
        balance: 0,
        active: true,
      },
    });
  }

  const templates = [
    {
      name: "codigo_verificacion",
      category: "authentication",
      body: "{{1}} es tu código de verificación Fintech. Por tu seguridad, no lo compartas.",
      variables: "codigo",
    },
    {
      name: "bienvenida_solicitud",
      category: "utility",
      body: "¡Hola {{1}}! Soy Fintech. Recibimos tu solicitud {{2}} por {{3}}. ¡Vamos paso a paso!",
      variables: "nombre,codigo,monto",
    },
    {
      name: "solicitud_aprobada",
      category: "utility",
      body: "¡Buenas noticias, {{1}}! Tu préstamo {{2}} fue aprobado. Responde para coordinar tu desembolso.",
      variables: "nombre,codigo",
    },
    {
      name: "prestamo_desembolsado",
      category: "utility",
      body: "¡Listo, {{1}}! Tu dinero está en camino ({{2}} por {{3}}). Tu pago de {{4}} vence el {{5}}.",
      variables: "nombre,codigo,monto,cuota,fecha",
    },
    {
      name: "recordatorio_cuota",
      category: "utility",
      body: "¡Hola {{1}}! Recuerda que tu pago de {{2}} ({{3}}) vence pronto: {{4}}.",
      variables: "nombre,monto,codigo,fecha",
    },
  ];

  for (const t of templates) {
    await db.template.upsert({
      where: { name: t.name },
      create: { ...t, language: "es" },
      update: {},
    });
  }

  console.log(`Bootstrap completado. Admin inicial: ${adminEmail}`);
}

main()
  .catch((e) => {
    console.error("Error en bootstrap:", e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
