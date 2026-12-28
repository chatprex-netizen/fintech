#!/bin/sh
set -e

echo "[MIMO] Sincronizando tablas en la base de datos..."
npx prisma db push --skip-generate

if [ "${AUTO_BOOTSTRAP:-true}" = "true" ]; then
  echo "[MIMO] Verificando inicialización de datos base..."
  node prisma/bootstrap.mjs
fi

echo "[MIMO] Iniciando servidor Next.js en puerto ${PORT:-3000}..."
exec node server.js
