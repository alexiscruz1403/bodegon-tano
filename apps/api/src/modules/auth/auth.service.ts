import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  type AccessTokenPayload,
  type AuthUser,
  type ChangePasswordInput,
  type LoginInput,
  Role,
} from '@gastro/shared';
import * as argon2 from 'argon2';
import { type Env } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { generateRefreshToken, hashToken } from './tokens';

const INVALID_CREDENTIALS = 'El email o la contraseña no coinciden.';
const SESSION_EXPIRED = 'Tu sesión venció. Volvé a entrar.';
/** Un token rotado hace menos de esto se considera una carrera entre pestañas, no un robo. */
const REUSE_GRACE_MS = 30_000;

export interface Session {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: AuthUser;
}

interface UserForSession {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  restaurantId: string;
}

@Injectable()
export class AuthService {
  /** Hash de una contraseña al azar: iguala el tiempo de respuesta cuando el email no existe. */
  private readonly dummyHash = argon2.hash(generateRefreshToken());

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async login({ email, password }: LoginInput): Promise<Session> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) {
      await argon2.verify(await this.dummyHash, password);
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (!(await argon2.verify(user.passwordHash, password))) {
      throw new UnauthorizedException(INVALID_CREDENTIALS);
    }
    if (!user.isActive) {
      throw new ForbiddenException('Tu usuario está desactivado. Hablá con el administrador.');
    }

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    return this.issueSession(user);
  }

  /** Rota el refresh token. Si llega uno ya revocado, se asume robo y se cierran todas las sesiones. */
  async refresh(rawToken: string | undefined): Promise<Session> {
    if (!rawToken) throw new UnauthorizedException(SESSION_EXPIRED);

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: { user: true },
    });
    if (!stored) throw new UnauthorizedException(SESSION_EXPIRED);

    if (stored.revokedAt) {
      if (Date.now() - stored.revokedAt.getTime() > REUSE_GRACE_MS) {
        await this.revokeAll(stored.userId);
      }
      throw new UnauthorizedException(SESSION_EXPIRED);
    }
    if (stored.expiresAt <= new Date() || !stored.user.isActive) {
      throw new UnauthorizedException(SESSION_EXPIRED);
    }

    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new UnauthorizedException(SESSION_EXPIRED);

    return this.issueSession(stored.user);
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async me(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) throw new UnauthorizedException(SESSION_EXPIRED);
    return this.toAuthUser(user);
  }

  /** Cambia la contraseña y cierra las otras sesiones (conserva la del dispositivo actual). */
  async changePassword(
    userId: string,
    { currentPassword, newPassword }: ChangePasswordInput,
    currentRefreshToken: string | undefined,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) throw new UnauthorizedException(SESSION_EXPIRED);
    if (!(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('La contraseña actual no es correcta.');
    }

    const keepHash = currentRefreshToken ? hashToken(currentRefreshToken) : undefined;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash: await argon2.hash(newPassword) },
      }),
      this.prisma.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(keepHash ? { tokenHash: { not: keepHash } } : {}),
        },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  private async revokeAll(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueSession(user: UserForSession): Promise<Session> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      role: user.role,
      restaurantId: user.restaurantId,
    };
    const accessToken = await this.jwt.signAsync(payload);

    const refreshToken = generateRefreshToken();
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    const refreshExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await this.prisma.refreshToken.create({
      data: { userId: user.id, tokenHash: hashToken(refreshToken), expiresAt: refreshExpiresAt },
    });

    return { accessToken, refreshToken, refreshExpiresAt, user: await this.toAuthUser(user) };
  }

  /** ADMIN ve todas las sucursales activas del restaurante; el resto, las asignadas. */
  private async toAuthUser(user: UserForSession): Promise<AuthUser> {
    const branches = await this.prisma.branch.findMany({
      where:
        user.role === Role.ADMIN
          ? { restaurantId: user.restaurantId, isActive: true }
          : { isActive: true, users: { some: { userId: user.id } } },
      select: { id: true, name: true, slug: true },
      // La primera es la sucursal por defecto en la web: la más antigua (la casa central).
      orderBy: [{ createdAt: 'asc' }, { name: 'asc' }],
    });
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      restaurantId: user.restaurantId,
      branches,
    };
  }
}
