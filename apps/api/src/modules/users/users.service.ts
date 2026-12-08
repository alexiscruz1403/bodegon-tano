import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreatedUser,
  type PasswordResetResult,
  Role,
  type UserCreateInput,
  type UserListQuery,
  type UserUpdateInput,
  type UserView,
} from '@gastro/shared';
import * as argon2 from 'argon2';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const EMAIL_TAKEN = 'Ya hay un usuario con ese email.';
/** Sin caracteres ambiguos, para dictarla en voz alta. */
const TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

const include = {
  branches: { include: { branch: { select: { id: true, name: true } } } },
} satisfies Prisma.UserInclude;

type UserRow = Prisma.UserGetPayload<{ include: typeof include }>;

function toView(u: UserRow): UserView {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    branches: u.branches.map((b) => b.branch).sort((a, b) => a.name.localeCompare(b.name, 'es')),
  };
}

export function temporaryPassword(rand: (n: number) => number = randomInt): string {
  const chunk = () =>
    Array.from({ length: 4 }, () => TEMP_ALPHABET[rand(TEMP_ALPHABET.length)]).join('');
  return `${chunk()}-${chunk()}-${chunk()}`;
}

/** ABM de usuarios del personal (SPEC §9.3). Solo ADMIN. */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: RequestUser, query: UserListQuery): Promise<UserView[]> {
    const q = query.q?.trim();
    const rows = await this.prisma.user.findMany({
      where: {
        restaurantId: user.restaurantId,
        ...(query.role ? { role: query.role } : {}),
        ...(query.branchId ? { branches: { some: { branchId: query.branchId } } } : {}),
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
      include,
    });
    return rows.map(toView);
  }

  async get(user: RequestUser, id: string): Promise<UserView> {
    return toView(await this.find(user, id));
  }

  /** Genera una contraseña temporal que se devuelve una sola vez. */
  async create(user: RequestUser, input: UserCreateInput): Promise<CreatedUser> {
    const branchIds = await this.checkBranches(user, input.branchIds);
    const password = temporaryPassword();
    try {
      const created = await this.prisma.user.create({
        data: {
          restaurantId: user.restaurantId,
          email: input.email,
          fullName: input.fullName,
          role: input.role,
          passwordHash: await argon2.hash(password),
          branches: { create: branchIds.map((branchId) => ({ branchId })) },
        },
        include,
      });
      return { user: toView(created), temporaryPassword: password };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(EMAIL_TAKEN);
      throw error;
    }
  }

  async update(user: RequestUser, id: string, input: UserUpdateInput): Promise<UserView> {
    const current = await this.find(user, id);
    if (current.id === user.sub) {
      if (input.isActive === false) {
        throw new BadRequestException('No podés desactivar tu propio usuario.');
      }
      if (input.role && input.role !== Role.ADMIN) {
        throw new BadRequestException('No podés quitarte el rol de administración.');
      }
    }
    const branchIds = input.branchIds ? await this.checkBranches(user, input.branchIds) : null;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (branchIds) {
          await tx.userBranch.deleteMany({ where: { userId: id } });
          await tx.userBranch.createMany({
            data: branchIds.map((branchId) => ({ userId: id, branchId })),
          });
        }
        // Desactivar corta la sesión (el refresh token deja de servir) y libera sus mesas.
        if (input.isActive === false) {
          await tx.refreshToken.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          await tx.table.updateMany({
            where: { assignedWaiterId: id },
            data: { assignedWaiterId: null },
          });
        }
        return tx.user.update({
          where: { id },
          data: {
            email: input.email,
            fullName: input.fullName,
            role: input.role,
            isActive: input.isActive,
          },
          include,
        });
      });
      return toView(updated);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(EMAIL_TAKEN);
      throw error;
    }
  }

  /** Genera una contraseña temporal y cierra las sesiones abiertas del usuario. */
  async resetPassword(user: RequestUser, id: string): Promise<PasswordResetResult> {
    await this.find(user, id);
    const password = temporaryPassword();
    const passwordHash = await argon2.hash(password);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { temporaryPassword: password };
  }

  private async find(user: RequestUser, id: string): Promise<UserRow> {
    const found = await this.prisma.user.findFirst({
      where: { id, restaurantId: user.restaurantId },
      include,
    });
    if (!found) throw new NotFoundException('Usuario inexistente.');
    return found;
  }

  private async checkBranches(user: RequestUser, ids: string[]): Promise<string[]> {
    const unique = [...new Set(ids)];
    const count = await this.prisma.branch.count({
      where: { id: { in: unique }, restaurantId: user.restaurantId },
    });
    if (count !== unique.length) throw new BadRequestException('Alguna sucursal no existe.');
    return unique;
  }
}
