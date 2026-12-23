import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type PresignInput, type PresignResult } from '@gastro/shared';
import { type Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { type R2Storage, r2From } from './r2-storage';
import { type ParsedKey, buildKey, parseKey } from './upload-keys';

const PRESIGN_TTL_SECONDS = 5 * 60;

/** URLs prefirmadas para que el navegador suba imágenes directo a Cloudflare R2. */
@Injectable()
export class UploadsService {
  private readonly r2: R2Storage | null;

  constructor(
    config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
  ) {
    this.r2 = r2From(config);
  }

  async presign(restaurantId: string, input: PresignInput): Promise<PresignResult> {
    const r2 = this.requireR2();
    await this.assertOwned(restaurantId, input);
    const key = buildKey(r2.prefix, input);
    const uploadUrl = await r2.presignPut(key, input.contentType, input.size, PRESIGN_TTL_SECONDS);
    return { uploadUrl, publicUrl: r2.urlOf(key), key };
  }

  async remove(restaurantId: string, key: string): Promise<void> {
    const r2 = this.requireR2();
    const parsed = parseKey(r2.prefix, key);
    if (!parsed) throw new BadRequestException('La clave no corresponde a una imagen de la carta.');
    await this.assertOwned(restaurantId, parsed);
    await r2.remove(key);
  }

  private requireR2(): R2Storage {
    if (!this.r2) {
      throw new ServiceUnavailableException('La subida de imágenes no está configurada.');
    }
    return this.r2;
  }

  private async assertOwned(restaurantId: string, target: ParsedKey): Promise<void> {
    const owned =
      target.kind === 'logo'
        ? target.entityId === restaurantId
        : (await this.prisma.product.count({ where: { id: target.entityId, restaurantId } })) > 0;
    if (!owned) throw new NotFoundException('No encontramos a quién pertenece la imagen.');
  }
}
