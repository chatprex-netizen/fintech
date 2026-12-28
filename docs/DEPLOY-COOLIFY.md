# Despliegue en VPS con Coolify (MIMO / Prestia)

Esta guía resume los pasos para desplegar la aplicación en un VPS usando **Coolify** con base de datos **PostgreSQL** y almacenamiento persistente para documentos KYC (`/app/storage`).

## 1. Crear la base de datos en Coolify
1. En tu proyecto de Coolify, selecciona **+ New → Database → PostgreSQL**.
2. Inicia la base de datos y copia la **Internal Connection URL** (`postgresql://postgres:...@...:5432/postgres`).

## 2. Crear la aplicación en Coolify
1. Selecciona **+ New → Application** (desde tu repositorio Git o Dockerfile).
2. En **Build Pack**, elige **Dockerfile**.
3. Puerto expuesto (**Ports Exposes**): `3000`.
4. **Build Arguments** (opcional):
   - `DB_PROVIDER=postgresql` *(valor por defecto del `Dockerfile`; cámbialo a `sqlite` solo si decides no usar PostgreSQL).*

## 3. Volumen persistente (Obligatorio para documentos KYC)
En la pestaña **Storages** de la aplicación en Coolify, agrega un **Persistent Volume**:
- **Destination Path**: `/app/storage`
Esto evita que las fotos de DNI, selfies y vouchers de pago se pierdan al redesplegar el contenedor.

## 4. Variables de entorno (Environment Variables)
Configura las siguientes variables en Coolify (ver `.env.example`):
- `DATABASE_URL`: URL interna de tu PostgreSQL en Coolify.
- `AUTH_SECRET`: cadena aleatoria de al menos 32 caracteres (`openssl rand -hex 32`).
- `APP_URL`: URL pública HTTPS de tu dominio (ej. `https://app.mimo.pe`).
- `ADMIN_EMAIL` y `ADMIN_PASSWORD`: credenciales del usuario administrador inicial (se crea automáticamente en el primer arranque si no hay usuarios).
- `AUTO_BOOTSTRAP`: `true`.
- `CRON_SECRET`: token para automatizaciones programadas.
- `META_MOCK_MODE`: `true` mientras pruebas sin Meta, o `false` con tus credenciales de WhatsApp Cloud API.
- `GEMINI_API_KEY`: opcional para análisis IA de DNI y vouchers.

## 5. Healthcheck y Tablas automáticas
- El contenedor ejecuta automáticamente `npx prisma db push --skip-generate` y `node prisma/bootstrap.mjs` al iniciar (`docker-entrypoint.sh`), creando todas las tablas y el usuario administrador inicial sin intervención manual.
- Configura el **Healthcheck** en Coolify apuntando a:
  - **Path**: `/api/health`
  - **Port**: `3000`

## 6. Cron de automatizaciones (Opcional)
En Coolify, crea un **Scheduled Task** cada 15 minutos ejecutando:
```bash
curl -s -X POST -H "Authorization: Bearer $CRON_SECRET" https://tu-dominio.com/api/automations/run
```
