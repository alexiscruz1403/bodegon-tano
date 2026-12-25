# CLAUDE.md

Proyecto: **Bodegón Tano**. Repositorio: https://github.com/alexiscruz1403/bodegon-tano

Contexto completo en `docs/SPEC.md` (local, no versionado). Diseño de pantallas en `design/mise/` (local).

## Comandos

- `pnpm dev`: shared (watch) + API (:4000) + web (:3000)
- `pnpm test`: unitarios · `pnpm test:e2e`: e2e de API contra `gastronomico_test`
- `pnpm lint` · `pnpm typecheck` · `pnpm build`
- `pnpm db:up` · `pnpm db:migrate` · `pnpm db:seed`

## Convenciones

- Monorepo pnpm + Turborepo: `apps/api` (NestJS), `apps/web` (Next.js 16), `packages/shared`, `packages/config`.
- API bajo `/api/v1`, JSON camelCase, públicos en `/public/*`. Endpoints privados por defecto; `@Public()` para abrir.
- Validación con esquemas Zod de `@gastro/shared` (nestjs-zod en la API, React Hook Form en el front).
- Prisma 7: cliente generado en `apps/api/src/generated/prisma` (no versionado), adapter `@prisma/adapter-pg`,
  datasource en `prisma.config.ts`. Los CHECK e índices parciales van en SQL dentro de las migraciones.
- En Nest no usar `import type` para clases inyectadas (rompe la metadata de DI).
- Demo viva en `apps/api/src/modules/demo` (`DEMO_MODE=true`): el seed vive ahí y `prisma/seed.ts` solo lo llama. IDs y
  QR fijos (`seed/ids.ts`). Un producto nuevo necesita su foto en `apps/api/prisma/seed-assets/{key}.webp`.
- UI: tokens Mise en `apps/web/src/app/globals.css` (Tailwind 4 `@theme`), nombres de shadcn como alias.
- Next 16 usa `src/proxy.ts` (ex middleware).
- Git: Conventional Commits, ramas `feat/<tema>`, PR con CI verde.
