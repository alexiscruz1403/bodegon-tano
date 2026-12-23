/**
 * Seed de demo: el restaurante "Bodegón Tano" con sus sucursales, personal, carta, mesas y pedidos
 * de los últimos días. Borra los datos del restaurante demo y los vuelve a crear. Es el mismo que
 * corre la API cada medianoche en modo demo (ver `src/modules/demo`).
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { seedDemo } from '../src/modules/demo/seed/seed-demo';
import { R2Storage } from '../src/modules/uploads/r2-storage';

const env = process.env;
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL! }),
});

seedDemo(prisma, {
  password: env.SEED_DEMO_PASSWORD ?? '',
  r2:
    env.SEED_SKIP_IMAGES === 'true'
      ? null
      : R2Storage.from({ ...env, R2_PREFIX: env.R2_PREFIX || 'gastronomico/' }),
  alwaysOpen: env.SEED_ALWAYS_OPEN === 'true',
})
  .then((s) => {
    if (!s) return;
    console.log(
      `Seed listo: ${s.users} usuarios, ${s.products} productos (${s.images} con foto), ` +
        `${s.tables} mesas y ${s.orders} pedidos anteriores.`,
    );
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
