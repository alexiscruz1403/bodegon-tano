import { Injectable } from '@nestjs/common';
import {
  type DashboardQuery,
  type DashboardSummary,
  OrderStatus,
  businessDate,
} from '@gastro/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { summarizeDay } from './dashboard.calc';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /** Resumen de un día de negocio de la sucursal (la guard global ya validó el acceso). */
  async summary(
    restaurantId: string,
    branchId: string,
    query: DashboardQuery,
  ): Promise<DashboardSummary> {
    const { timezone } = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: restaurantId },
      select: { timezone: true },
    });
    const date = query.date ?? businessDate(new Date(), timezone);
    const day = new Date(`${date}T00:00:00Z`);

    const [orders, items] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where: { branchId, businessDate: day },
        select: { status: true, total: true, createdAt: true, preparingAt: true, readyAt: true },
      }),
      this.prisma.orderItem.findMany({
        where: {
          order: { branchId, businessDate: day, status: { not: OrderStatus.CANCELLED } },
        },
        select: { productName: true, quantity: true, subtotal: true },
      }),
    ]);

    return summarizeDay(
      date,
      timezone,
      orders.map((o) => ({ ...o, total: o.total.toFixed(2) })),
      items.map((i) => ({ ...i, subtotal: i.subtotal.toFixed(2) })),
    );
  }
}
