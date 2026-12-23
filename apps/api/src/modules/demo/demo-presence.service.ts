import { Injectable } from '@nestjs/common';
import { Role } from '@gastro/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { MINUTE } from './timing';

/**
 * Sin pantalla conectada, una sesión cuenta hasta este rato después de su último token. El token de
 * acceso dura 15 minutos: quien sigue usando la app lo renueva antes.
 */
const IDLE_MS = 20 * MINUTE;

/** Qué empleados están siendo usados por una persona: sus acciones no se automatizan. */
@Injectable()
export class DemoPresenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: RealtimeGateway,
  ) {}

  /** Salir revoca el token, así que la automatización vuelve al instante. Administración no cuenta. */
  async activeUserIds(now: Date): Promise<Set<string>> {
    const tokens = await this.prisma.refreshToken.findMany({
      where: { revokedAt: null, expiresAt: { gt: now }, user: { role: { not: Role.ADMIN } } },
      select: { userId: true, createdAt: true },
    });
    const connected = this.gateway.connectedUserIds();
    const recent = now.getTime() - IDLE_MS;
    return new Set(
      tokens
        .filter((t) => connected.has(t.userId) || t.createdAt.getTime() > recent)
        .map((t) => t.userId),
    );
  }
}
