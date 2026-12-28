# Prestia — guía para construir módulos

Proyecto: `c:\Fintech\prestia` (Next.js 15 App Router + TypeScript + Tailwind 3 + Prisma/SQLite). Idioma de la UI: español (Perú). Moneda: soles (PEN).

## Reglas de diseño (obligatorias)
- Minimalista y profesional. **Sin mayúsculas sostenidas** (nada de `uppercase`, ni `tracking-wider`), texto en tipo oración.
- **Sin sombras** (`shadow-*` prohibido). **Sin bordes decorativos**: no uses `border` en tarjetas, inputs ni botones. Jerarquía con fondo: el lienzo de la app es `bg-zinc-50`, las superficies son `surface` (= `rounded-xl bg-white`). Divisores finos solo si son imprescindibles (`bg-zinc-100 h-px` o `divide-zinc-100`).
- Un solo acento: `accent-500/600/700` (verde sobrio) y `accent-50/100` para fondos suaves. El botón primario es `zinc-900`. Estados semánticos con `Badge` (tonos neutral/info/success/warning/danger/accent).
- Tipografía: tamaños 12.5–14.5px en UI, títulos `font-semibold tracking-tight`, cifras con clase `num` (tabular). Iconos `lucide-react` con `strokeWidth={1.75}` y tamaño 16–18px; usar con moderación.
- Mucho espacio en blanco, poco texto. Estados vacíos con `EmptyState`. Responsivo (móvil primero en el portal).

## Componentes disponibles (no los reescribas; puedes usarlos libremente)
- `@/components/ui/button` → `Button` (variant: primary | secondary | ghost | danger | link; size: sm | md | lg | icon; `loading`).
- `@/components/ui/input` → `Input`, `Textarea`, `Select`, `Field` (label/hint/error), `Checkbox`, `Switch`.
- `@/components/ui/primitives` → `Badge`, `Dot`, `Card`, `CardHeader`, `PageHeader`, `Stat`, `Avatar`, `EmptyState`, `DescriptionList`, `Divider`, `Progress`.
- `@/components/ui/overlay` → `Modal`, `Drawer`.
- `@/components/ui/tabs` → `Tabs` (segmentado), `UnderlineTabs`.
- `@/components/ui/table` → `Table`, `THead`, `Th`, `TBody`, `Tr`, `Td`.
- `@/components/ui/toast` → `useToast()` (ya hay `ToastProvider` en `/app/*`; en el portal público envuélvelo tú si lo necesitas).
- `@/components/app/sidebar` → `Logo`.

## Librerías disponibles (no las modifiques; si necesitas un cambio, repórtalo al final)
- `@/lib/db` → `db` (PrismaClient). Esquema en `prisma/schema.prisma` — **no lo modifiques**.
- `@/lib/auth` → `requireUser(roles?)` para páginas server, `apiUser(roles?)` para route handlers (devuelve `SessionUser | Response`), `getSession()`.
- `@/lib/http` → `ok`, `fail`, `parseBody(req, zodSchema)`.
- `@/lib/api-client` → `api(url, { method, json })` para componentes cliente.
- `@/lib/constants` → etapas, estados, etiquetas, `AUTOMATION_TRIGGERS`, `TERMS_VERSION`, etc.
- `@/lib/format` → `money`, `moneyShort`, `number`, `percent`, `date`, `dateTime`, `time`, `relative`, `fullName`, `phone`, `titleCase`, `daysBetween`, `addDays`, `startOfDay`.
- `@/lib/validation` → `normalizePhone`, `isValidDni`, `dniSchema`, `phoneSchema`, `ageFrom`.
- `@/lib/loan` → `buildSchedule`, `simulate`, `annualRate`, `LENDING_DEFAULTS`.
- `@/lib/lending` → `createLoan`, `disburseLoan`, `registerPayment`, `refreshLoanStatus`, `refreshAllLoans`, `daysPastDue`, `outstanding`, `overdueAmount`.
- `@/lib/scoring` → `scoreLead`, `scoreTone`.
- `@/lib/records` → `nextCode("lead"|"client"|"loan")`, `logActivity`, `getSettings`, `getSetting`.
- `@/lib/storage` → `saveFile(file, folder)`, `readStoredFile`. Los documentos se sirven en `/api/files/[id]` (ya existe).
- `@/lib/meta` → cliente Graph API de WhatsApp (`metaConfig`, `metaSendOtp`, `verifyMetaSignature`, `META_STATUS_MAP`, `renderTemplate`...).
- `@/lib/messaging` → `sendText`, `sendTemplate`, `recordInbound`, `getOrCreateConversation`, `isWindowOpen` (persisten en Conversation/Message).
- `@/lib/automations` → `fireAutomation(evento, payload)`, `runScheduledAutomations()`.

## Convenciones
- Páginas internas en `src/app/app/<modulo>/...`; son Server Components que consultan Prisma directamente y pasan datos serializables a componentes cliente en `src/components/<modulo>/`.
- APIs en `src/app/api/<modulo>/...`, siempre con `apiUser()` (excepto las públicas del portal y el webhook).
- Cuando una acción cambie datos, en el cliente llama `router.refresh()` tras el éxito.
- Next 15: `params` y `searchParams` son `Promise` → `const { id } = await params`.
- Registra en el timeline con `logActivity` los eventos relevantes (cambio de etapa, notas, pagos, mensajes).
- Usuarios demo: admin@prestia.pe / Prestia2026 (también asesor@, analista@, cobranza@).

## Verificación
- Ejecuta `npx tsc --noEmit` en `c:\Fintech\prestia` y corrige **los errores en tus archivos** (otros agentes trabajan en paralelo; ignora errores de archivos que no son tuyos).
- **No ejecutes** `next build`, `next dev`, `npm install`, `prisma db push` ni la semilla. No instales paquetes.
- No toques archivos fuera de tu alcance. Al terminar, responde con la lista de archivos creados y cualquier cambio que necesites en archivos compartidos.
