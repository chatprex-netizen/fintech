FROM node:22-alpine AS base
RUN apk add --no-cache openssl libc6-compat curl

FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
  sh -c 'for i in 1 2 3; do npm ci --prefer-offline --no-audit --no-fund --maxsockets=2 --fetch-retries=5 --fetch-retry-mintimeout=15000 --fetch-retry-maxtimeout=60000 && exit 0; echo "Reintentando npm ci ($i/3)..."; sleep 5; done; exit 1'

FROM base AS builder
WORKDIR /app
ARG DB_PROVIDER=postgresql
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Ajustar provider de Prisma para producción (postgresql por defecto en Coolify, o sqlite)
RUN sed -i "s/provider = \"sqlite\"/provider = \"${DB_PROVIDER}\"/" prisma/schema.prisma
RUN npx prisma generate

# Variables dummy solo para la compilación estática (las reales se inyectan en runtime)
ENV NEXT_TELEMETRY_DISABLED=1
ENV DATABASE_URL="postgresql://user:pass@localhost:5432/fintech"
ENV AUTH_SECRET="build-time-placeholder-secret-at-least-32-chars"
RUN npm run build

FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --chown=nextjs:nodejs docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh && mkdir -p /app/storage && chown -R nextjs:nodejs /app/storage

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["./docker-entrypoint.sh"]
