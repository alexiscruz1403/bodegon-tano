import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { type R2Storage } from '../../uploads/r2-storage';
import { PRODUCTS, productId } from './catalog.data';
import { uuidFrom } from './ids';

/** Se corre desde `apps/api` (desarrollo) o desde `/app` (imagen de Docker): ahí está `prisma/`. */
export const SEED_ASSETS_DIR = resolve(process.cwd(), 'prisma/seed-assets');

interface SeedImage {
  productKey: string;
  key: string;
  body: Buffer;
}

/** La clave sale del contenido: si la foto no cambió, ya está subida. */
function seedImages(prefix: string): SeedImage[] {
  return PRODUCTS.flatMap((p) => {
    const path = join(SEED_ASSETS_DIR, `${p.key}.webp`);
    if (!existsSync(path)) return [];
    const body = readFileSync(path);
    const key = `${prefix}products/${productId(p.key)}/${uuidFrom(body)}.webp`;
    return [{ productKey: p.key, key, body }];
  });
}

const folders = (prefix: string) => [`${prefix}products/`, `${prefix}restaurants/`];

/** Sube las fotos que falten y devuelve la URL de cada producto. Sin R2, ninguna tiene foto. */
export async function uploadSeedImages(r2: R2Storage | null): Promise<Map<string, string>> {
  if (!r2) return new Map();
  const images = seedImages(r2.prefix);
  const existing = new Set(await r2.list(`${r2.prefix}products/`));
  const missing = images.filter((i) => !existing.has(i.key));
  for (let i = 0; i < missing.length; i += 8) {
    await Promise.all(missing.slice(i, i + 8).map((m) => r2.put(m.key, m.body, 'image/webp')));
  }
  return new Map(images.map((i) => [i.productKey, r2.urlOf(i.key)]));
}

/** Prefijo publicado: desde otro entorno no se borra nada ahí, aunque el .env apunte al mismo bucket. */
export const PRODUCTION_PREFIX = 'gastronomico/';

/** Borra las imágenes del proyecto que no son del seed (las que subieron los visitantes). */
export async function purgeUploadedImages(
  r2: R2Storage | null,
  isProduction: boolean,
): Promise<number> {
  if (!r2) return 0;
  if (r2.prefix === PRODUCTION_PREFIX && !isProduction) {
    throw new Error(
      `R2_PREFIX apunta a las imágenes publicadas (${PRODUCTION_PREFIX}). Usá otro prefijo fuera de producción.`,
    );
  }
  const keep = new Set(seedImages(r2.prefix).map((i) => i.key));
  const keys = (await Promise.all(folders(r2.prefix).map((f) => r2.list(f)))).flat();
  const extra = keys.filter((k) => !keep.has(k));
  await r2.removeMany(extra);
  return extra.length;
}
