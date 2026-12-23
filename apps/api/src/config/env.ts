import { z } from 'zod';

/** Variable opcional: vacía cuenta como no definida (así un .env copiado del ejemplo arranca). */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), schema.optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.url(),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET debe tener al menos 32 caracteres'),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
    /** URL pública del front: los QR de las mesas apuntan a ${PUBLIC_WEB_URL}/m/{qrToken}. */
    PUBLIC_WEB_URL: z.url().default('http://localhost:3000'),
    /** Caché de lectura (opcional: sin esta variable todo se lee de Postgres). */
    REDIS_URL: optional(z.url({ protocol: /^rediss?$/ })),
    // Cloudflare R2 (opcional en dev y CI: sin estas variables la subida de imágenes responde 503)
    R2_ACCOUNT_ID: optional(z.string()),
    R2_ACCESS_KEY_ID: optional(z.string()),
    R2_SECRET_ACCESS_KEY: optional(z.string()),
    R2_BUCKET: optional(z.string()),
    R2_PUBLIC_URL: optional(z.url()),
    R2_PREFIX: z
      .string()
      .regex(/^[a-z0-9-]+\/$/, 'R2_PREFIX debe terminar en "/" (ej. gastronomico/)')
      .default('gastronomico/'),
    SWAGGER_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
    /** Demo pública: simula la actividad del local y vuelve a los datos del seed cada medianoche. */
    DEMO_MODE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    /** Contraseña de los usuarios del seed. */
    SEED_DEMO_PASSWORD: optional(z.string().min(10)),
  })
  .refine((env) => !env.DEMO_MODE || env.SEED_DEMO_PASSWORD, {
    path: ['SEED_DEMO_PASSWORD'],
    message: 'Hace falta con DEMO_MODE=true',
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Variables de entorno inválidas:\n${issues.join('\n')}`);
  }
  return parsed.data;
}
