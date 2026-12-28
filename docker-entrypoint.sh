#!/bin/sh
set -e

echo "[Fintech] Sincronizando tablas en la base de datos..."
node ./node_modules/prisma/build/index.js db push --skip-generate

if [ "${AUTO_BOOTSTRAP:-true}" = "true" ]; then
  echo "[Fintech] Verificando inicialización de datos base..."
  node prisma/bootstrap.mjs
fi

echo "[Fintech] Iniciando servidor Next.js en puerto ${PORT:-3000}..."
exec node server.js
