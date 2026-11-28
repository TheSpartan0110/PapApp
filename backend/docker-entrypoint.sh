#!/bin/sh
set -e

echo "[PapApp Backend] Aplicando migraciones de Prisma..."
npx prisma migrate deploy

echo "[PapApp Backend] Verificando datos semilla..."
npx tsx prisma/seed.ts

echo "[PapApp Backend] Iniciando servidor Fastify en TZ=${TZ}..."
exec node dist/server.js
