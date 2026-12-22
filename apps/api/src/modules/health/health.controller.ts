import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { CacheService, type CacheStatus } from '../../common/cache/cache.service';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  /** La caché se informa pero no cuenta para el estado: sin ella la API funciona igual. */
  @Public()
  @SkipThrottle()
  @Get()
  async check(): Promise<{ status: 'ok'; db: 'ok'; cache: CacheStatus; uptime: number }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException('La base de datos no responde.');
    }
    return {
      status: 'ok',
      db: 'ok',
      cache: await this.cache.status(),
      uptime: Math.round(process.uptime()),
    };
  }
}
