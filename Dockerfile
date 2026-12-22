# syntax=docker/dockerfile:1.7
# Imágenes de producción del monorepo. Targets: api, migrate (migraciones y seed) y web.
# Contexto de build: la raíz del repo.

FROM node:22.20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
  && rm -rf /var/lib/apt/lists/* && corepack enable
WORKDIR /repo

# ── Build de todo el monorepo ────────────────────────────────────────────
FROM base AS build
COPY . .
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
# prisma generate lee la URL desde prisma.config.ts; en el build no se conecta a ninguna base
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
ARG NEXT_PUBLIC_RESTAURANT_NAME="Bodegón Tano"
ARG NEXT_PUBLIC_ASSETS_URL=""
ARG NEXT_PUBLIC_DEMO_PASSWORD=""
ENV NEXT_PUBLIC_RESTAURANT_NAME=$NEXT_PUBLIC_RESTAURANT_NAME NEXT_PUBLIC_ASSETS_URL=$NEXT_PUBLIC_ASSETS_URL NEXT_PUBLIC_DEMO_PASSWORD=$NEXT_PUBLIC_DEMO_PASSWORD TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
RUN pnpm turbo run build --filter=@gastro/api --filter=@gastro/web
# Paquete de la API con solo sus dependencias de producción
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm --filter @gastro/api deploy --prod /out/api

# ── API ──────────────────────────────────────────────────────────────────
FROM node:22.20-bookworm-slim AS api
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build --chown=node:node /out/api ./
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]

# ── Migraciones y seed (usa el CLI de Prisma y tsx del workspace) ────────
FROM build AS migrate
ENV NODE_ENV=production
WORKDIR /repo/apps/api
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# ── Web (Next.js standalone) ─────────────────────────────────────────────
FROM node:22.20-bookworm-slim AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
# standalone no incluye public/ (service worker de las apps instalables).
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
