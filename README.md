# Fintech

Plataforma de préstamos online: portal público de captación con verificación de identidad, CRM, cartera, cobranzas, mensajería por WhatsApp (Meta Cloud API) con automatizaciones, e indicadores.

## Inicio rápido

```bash
npm install
npx prisma db push
npm run db:seed
npm run dev
```

- Portal público: http://localhost:3000
- Backoffice: http://localhost:3000/app (admin@fintech.pe / Prestia2026)

Otros usuarios demo (misma contraseña): asesor@fintech.pe, analista@fintech.pe, cobranza@fintech.pe.

## Módulos

| Módulo | Ruta | Contenido |
| --- | --- | --- |
| Portal público | `/`, `/solicitar` | Simulador, wizard con OTP por WhatsApp, escaneo de DNI con OCR (Tesseract.js en el navegador), selfie, lectura obligatoria de términos |
| Inicio | `/app` | Indicadores clave y agenda del día |
| Leads | `/app/leads` | Pipeline kanban, lista con filtros, ficha con documentos, score, timeline y tareas |
| Clientes | `/app/clientes` | Ficha 360°: préstamos, pagos, gestiones, documentos |
| Préstamos | `/app/prestamos` | Originación con cronograma francés, desembolso y pagos |
| Cobranzas | `/app/cobranzas` | Cola priorizada por mora, gestiones, promesas, recordatorios |
| Conversaciones | `/app/conversaciones` | Inbox de WhatsApp con plantillas, ventana de 24 h y contexto del cliente |
| Automatizaciones | `/app/automatizaciones` | Flujos por evento y por fecha, plantillas, historial |
| Reportes | `/app/reportes` | Comercial, cartera (PAR30, cosechas), cobranza, mensajería, exportación CSV |
| Configuración | `/app/configuracion` | Producto, empresa, equipo, integraciones |

## Conectar Meta WhatsApp Cloud API

1. En Meta for Developers crea una app de tipo Business y agrega el producto WhatsApp.
2. Copia en `.env`: `META_PHONE_NUMBER_ID`, `META_WABA_ID`, `META_ACCESS_TOKEN` (token permanente de usuario de sistema) y `META_APP_SECRET`.
3. Configura el webhook con la URL `https://TU_DOMINIO/api/whatsapp/webhook` y el token `META_WEBHOOK_VERIFY_TOKEN`; suscríbete a `messages`.
4. Crea y aprueba en Business Manager las plantillas con los mismos nombres que en Automatizaciones → Plantillas (o usa "Sincronizar desde Meta"). La de OTP (`codigo_verificacion`) debe ser categoría authentication.
5. Cambia `META_MOCK_MODE="false"`.

Mientras `META_MOCK_MODE="true"`, todo funciona localmente: los mensajes se guardan pero no se envían, el código OTP se muestra en pantalla y puedes simular respuestas de clientes desde el inbox.

## Automatizaciones programadas

Los recordatorios de cuotas por vencer o vencidas se procesan llamando una vez al día:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" $APP_URL/api/automations/run
```

Cada envío es idempotente (no se repite para la misma cuota y regla).

## Producción

- Cambia `provider` a `postgresql` en `prisma/schema.prisma` y `DATABASE_URL`.
- Los documentos se guardan en `storage/` (fuera de `public/`) y solo se sirven con sesión; para varias instancias reemplaza `src/lib/storage.ts` por S3/GCS.
- Define un `AUTH_SECRET` largo y aleatorio.
