import { Injectable, NotFoundException } from '@nestjs/common';
import {
  businessDate,
  OrderStatus,
  PICKUP_PREPARING_STATUSES,
  type PickupBoard,
  type PickupBoardScreen,
} from '@gastro/shared';
import { PrismaService } from '../../prisma/prisma.service';

const BRANCH_NOT_FOUND = 'No encontramos este local.';

/** Pantalla pública de retiro (RF-TRK-02): solo números de hoy, sin datos del cliente. */
@Injectable()
export class PickupBoardService {
  constructor(private readonly prisma: PrismaService) {}

  async bySlugs(restaurantSlug: string, branchSlug: string): Promise<PickupBoardScreen> {
    const branch = await this.prisma.branch.findFirst({
      where: { slug: branchSlug, isActive: true, restaurant: { slug: restaurantSlug } },
      select: { id: true, name: true, restaurant: { select: { name: true, timezone: true } } },
    });
    if (!branch) throw new NotFoundException(BRANCH_NOT_FOUND);
    const board = await this.load(branch.id, branch.restaurant.timezone);
    return {
      restaurant: { name: branch.restaurant.name },
      branch: { id: branch.id, name: branch.name },
      ...board,
    };
  }

  async byBranchId(branchId: string): Promise<PickupBoard> {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, isActive: true },
      select: { restaurant: { select: { timezone: true } } },
    });
    if (!branch) throw new NotFoundException(BRANCH_NOT_FOUND);
    return this.load(branchId, branch.restaurant.timezone);
  }

  private async load(branchId: string, timezone: string): Promise<PickupBoard> {
    const today = businessDate(new Date(), timezone);
    const rows = await this.prisma.order.findMany({
      where: {
        branchId,
        businessDate: new Date(`${today}T00:00:00Z`),
        status: { in: [...PICKUP_PREPARING_STATUSES, OrderStatus.READY] },
      },
      select: { orderNumber: true, status: true },
      orderBy: { orderNumber: 'asc' },
    });
    return {
      preparing: rows.filter((r) => r.status !== OrderStatus.READY).map((r) => r.orderNumber),
      ready: rows.filter((r) => r.status === OrderStatus.READY).map((r) => r.orderNumber),
    };
  }
}
