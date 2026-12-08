import { Injectable, NotFoundException } from '@nestjs/common';
import { Role } from '@gastro/shared';
import { PrismaService } from '../prisma/prisma.service';
import { type RequestUser } from './decorators/current-user.decorator';

/**
 * Verifica que la sucursal sea del restaurante del usuario y que el usuario trabaje en ella. ADMIN
 * pasa siempre dentro de su restaurante, incluso en sucursales desactivadas (para administrarlas);
 * el resto solo opera sucursales activas.
 *
 * Las rutas con `:branchId` lo aplican vía `BranchAccessGuard`; los services lo llaman a mano en
 * rutas por recurso (`/orders/:id`, `/tables/:id`), donde la sucursal sale del recurso.
 */
@Injectable()
export class BranchAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async assert(user: RequestUser, branchId: string): Promise<void> {
    if (!(await this.canAccess(user, branchId))) {
      throw new NotFoundException('Sucursal inexistente.');
    }
  }

  async canAccess(user: RequestUser, branchId: string): Promise<boolean> {
    const isAdmin = user.role === Role.ADMIN;
    const branch = await this.prisma.branch.findFirst({
      where: {
        id: branchId,
        restaurantId: user.restaurantId,
        ...(isAdmin ? {} : { isActive: true, users: { some: { userId: user.sub } } }),
      },
      select: { id: true },
    });
    return Boolean(branch);
  }
}
