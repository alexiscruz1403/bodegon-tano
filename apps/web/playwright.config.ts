import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig, devices } from '@playwright/test';

/**
 * E2E del flujo principal (QR / online → caja → cocina → retiro) contra la base de test.
 * Levanta su propia API y su propio front en puertos aparte, así no choca con `pnpm dev`.
 *
 * - Local: compila API y web antes de levantarlas (el `.next/dev` de `pnpm dev` no se toca) y
 *   usa el Chrome instalado.
 * - CI: todo viene compilado de antes; la web, con API_PROXY_TARGET apuntando a la API de test
 *   (los rewrites de Next se fijan al compilar).
 */

// Local: los secretos de la API (JWT, base de test, contraseña demo) están en apps/api/.env.
// Solo se toman esos: el resto (NODE_ENV, PORT) es del entorno de desarrollo.
if (!process.env.CI && existsSync('../api/.env')) {
  const local = parseEnv(readFileSync('../api/.env', 'utf8'));
  for (const key of ['DATABASE_URL_TEST', 'JWT_ACCESS_SECRET', 'SEED_DEMO_PASSWORD']) {
    process.env[key] ??= local[key];
  }
}

const API_PORT = Number(process.env.E2E_API_PORT ?? 4100);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 3100);
const API_URL = `http://localhost:${API_PORT}`;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const TEST_DB = process.env.DATABASE_URL_TEST;
const CI = Boolean(process.env.CI);
if (!TEST_DB?.match(/_test(\?|$)/)) {
  throw new Error('DATABASE_URL_TEST tiene que apuntar a una base *_test.');
}

export const E2E = { API_URL, WEB_URL, TEST_DB };

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: WEB_URL,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Local: el Chrome del sistema (sin descargar navegadores). CI: el de Playwright.
        ...(process.env.CI ? {} : { channel: 'chrome' }),
      },
    },
  ],
  webServer: [
    {
      command: CI ? 'node dist/main.js' : 'pnpm run build && node dist/main.js',
      cwd: '../api',
      url: `${API_URL}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        // Sin rate limiting ni logs (ver AppModule).
        NODE_ENV: 'test',
        PORT: String(API_PORT),
        DATABASE_URL: TEST_DB,
        // Sin caché: los IDs del seed son fijos y se mezclaría con la de desarrollo.
        REDIS_URL: '',
        CORS_ORIGIN: WEB_URL,
        PUBLIC_WEB_URL: WEB_URL,
        SWAGGER_ENABLED: 'false',
        JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET ?? '',
      },
    },
    {
      // El seed recrea los ids: se borra la caché de fetch de una corrida anterior (carta vieja).
      command: [
        ...(CI ? [] : ['pnpm exec next build']),
        `node -e "require('fs').rmSync('.next/cache/fetch-cache',{recursive:true,force:true})"`,
        `pnpm exec next start --port ${WEB_PORT}`,
      ].join(' && '),
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 300_000,
      env: { API_PROXY_TARGET: API_URL, API_INTERNAL_URL: API_URL },
    },
  ],
});
