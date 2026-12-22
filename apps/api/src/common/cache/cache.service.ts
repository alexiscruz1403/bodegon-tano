import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import { type Env } from '../../config/env';

export type CacheStatus = 'ok' | 'down' | 'off';

const PREFIX = 'gastronomico';
/** Red de seguridad: si una invalidación se pierde, el dato viejo dura como mucho esto. */
export const CACHE_TTL_SECONDS = 5 * 60;
/** Redis está en la misma máquina: si tarda más que esto, conviene ir a Postgres. */
const COMMAND_TIMEOUT_MS = 250;

/**
 * Caché de lectura en Redis. Es opcional: sin `REDIS_URL`, o si Redis no responde, todo se lee de
 * Postgres.
 *
 * Cada restaurante tiene una versión que forma parte de la clave. Escribir la cambia y deja sin uso
 * todo lo guardado antes. La versión se lee antes que los datos, así una lectura que se cruza con
 * una escritura queda guardada en la versión vieja y no se vuelve a servir. Es un valor al azar y no
 * un contador, para que no se repita si Redis la descarta por falta de memoria.
 */
@Injectable()
export class CacheService implements OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private readonly redis: Redis | null;
  private warned = false;

  constructor(config: ConfigService<Env, true>) {
    const url = config.get('REDIS_URL', { infer: true });
    if (!url) {
      this.redis = null;
      return;
    }
    this.redis = new Redis(url, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      connectTimeout: 2_000,
      commandTimeout: COMMAND_TIMEOUT_MS,
      retryStrategy: (times) => Math.min(times * 500, 10_000),
    });
    this.redis.on('ready', () => {
      this.warned = false;
      this.logger.log('Caché conectada');
    });
    this.redis.on('error', (error) => this.warn(error));
  }

  /** Devuelve lo guardado o ejecuta `load` y lo guarda. El valor tiene que ser JSON plano. */
  async wrap<T>(restaurantId: string, key: string, load: () => Promise<T>): Promise<T> {
    if (!this.redis) return load();

    let fullKey: string;
    try {
      fullKey = `${PREFIX}:${restaurantId}:${await this.version(this.redis, restaurantId)}:${key}`;
      const hit = await this.redis.get(fullKey);
      if (hit !== null) return JSON.parse(hit) as T;
    } catch (error) {
      this.warn(error);
      return load();
    }

    const value = await load();
    try {
      await this.redis.set(fullKey, JSON.stringify(value), 'EX', CACHE_TTL_SECONDS);
    } catch (error) {
      this.warn(error);
    }
    return value;
  }

  /** Descarta todo lo guardado del restaurante. Llamar después de confirmar la escritura. */
  async invalidate(restaurantId: string): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.set(this.versionKey(restaurantId), randomUUID());
    } catch (error) {
      this.warn(error);
    }
  }

  async status(): Promise<CacheStatus> {
    if (!this.redis) return 'off';
    try {
      await this.redis.ping();
      return 'ok';
    } catch {
      return 'down';
    }
  }

  onModuleDestroy(): void {
    this.redis?.disconnect();
  }

  private versionKey(restaurantId: string): string {
    return `${PREFIX}:${restaurantId}:version`;
  }

  private async version(redis: Redis, restaurantId: string): Promise<string> {
    const key = this.versionKey(restaurantId);
    const current = await redis.get(key);
    if (current) return current;
    const fresh = randomUUID();
    // Si otra lectura la creó en el medio, vale la que quedó guardada.
    return (await redis.set(key, fresh, 'NX')) ? fresh : ((await redis.get(key)) ?? fresh);
  }

  /** Un aviso por caída, no uno por pedido. */
  private warn(error: unknown): void {
    if (this.warned) return;
    this.warned = true;
    const reason = error instanceof Error ? error.message : String(error);
    this.logger.warn(`Caché no disponible, se lee de la base: ${reason}`);
  }
}
