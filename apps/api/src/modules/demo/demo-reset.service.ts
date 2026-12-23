import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { businessDate } from '@gastro/shared';
import { CacheService } from '../../common/cache/cache.service';
import { type Env } from '../../config/env';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { type R2Storage, r2From } from '../uploads/r2-storage';
import { RESTAURANT_ID } from './seed/ids';
import { purgeUploadedImages } from './seed/images';
import { seedDemo } from './seed/seed-demo';

const TIMEZONE = 'America/Argentina/Buenos_Aires';

/**
 * Vuelve la demo a los datos del seed cuando cambia el día en Argentina. No hay un horario
 * programado: se compara el día en que se cargaron los datos con hoy, así también se pone al día si
 * la API estaba caída a la medianoche.
 */
@Injectable()
export class DemoResetService {
  private readonly logger = new Logger(DemoResetService.name);
  private readonly r2: R2Storage | null;
  private purgePending = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly config: ConfigService<Env, true>,
  ) {
    this.r2 = r2From(config);
  }

  async resetIfNeeded(): Promise<boolean> {
    let done = false;
    if (await this.isStale(this.prisma)) {
      const summary = await seedDemo(this.prisma, {
        password: this.config.get('SEED_DEMO_PASSWORD', { infer: true }) ?? '',
        r2: this.r2,
        // Un seed manual pudo adelantarse mientras se esperaba el candado.
        skipIf: async (tx) => !(await this.isStale(tx)),
      });
      await this.cache.invalidate(RESTAURANT_ID);
      this.purgePending = true;
      done = summary !== null;
      if (summary) this.logger.log({ summary }, 'Demo reiniciada');
    }
    await this.purge();
    return done;
  }

  /** Va después del reinicio: los datos nuevos ya no usan esas imágenes. Si falla, se reintenta. */
  private async purge(): Promise<void> {
    if (!this.purgePending) return;
    try {
      const isProduction = this.config.get('NODE_ENV', { infer: true }) === 'production';
      const removed = await purgeUploadedImages(this.r2, isProduction);
      this.purgePending = false;
      if (removed > 0) this.logger.log(`Se borraron ${removed} imágenes subidas`);
    } catch (err) {
      this.logger.error({ err }, 'No se pudieron borrar las imágenes subidas');
    }
  }

  private async isStale(db: Pick<Prisma.TransactionClient, 'restaurant'>): Promise<boolean> {
    const restaurant = await db.restaurant.findUnique({
      where: { id: RESTAURANT_ID },
      select: { createdAt: true },
    });
    if (!restaurant) return true;
    return businessDate(restaurant.createdAt, TIMEZONE) < businessDate(new Date(), TIMEZONE);
  }
}
