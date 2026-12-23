import { execSync } from 'node:child_process';
import { E2E } from '../playwright.config';

/** Base de test limpia con los datos demo del seed (Bodegón Tano, sucursal Palermo). */
export default function globalSetup(): void {
  const env = { ...process.env, DATABASE_URL: E2E.TEST_DB };
  const run = (cmd: string) => execSync(cmd, { cwd: '../api', env, stdio: 'inherit' });
  run('pnpm exec prisma migrate deploy');
  execSync('pnpm exec prisma db seed', {
    cwd: '../api',
    // Abierta a cualquier hora, y sin tocar el bucket de imágenes.
    env: { ...env, SEED_ALWAYS_OPEN: 'true', SEED_SKIP_IMAGES: 'true' },
    stdio: 'inherit',
  });
}
