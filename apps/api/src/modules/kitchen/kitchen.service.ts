import { Injectable } from '@nestjs/common';
import { estimatedPrepMinutes, type KitchenOrder, OrderStatus } from '@gastro/shared';
import { BranchAccessService } from '../../common/branch-access.service';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const kitchenInclude = {
  table: { select: { label: true } },
  waiter: { select: { fullName: true } },
  items: {
    include: {
      modifiers: { select: { name: true } },
      product: { select: { prepTimeMinutes: true } },
    },
  },
} satisfies Prisma.OrderInclude;

type KitchenRow = Prisma.OrderGetPayload<{ include: typeof kitchenInclude }>;

/** Margen para no marcar como "modificado" el `updatedAt` del propio alta. */
const MODIFIED_THRESHOLD_MS = 2_000;

/** Consulta de la pantalla de cocina (RF-KIT-01..05). Los cambios de estado van por OrdersService. */
@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly branchAccess: BranchAccessService,
  ) {}

  async orders(user: RequestUser, branchId: string): Promise<KitchenOrder[]> {
    await this.branchAccess.assert(user, branchId);
    const rows = await this.prisma.order.findMany({
      where: { branchId, status: { in: [OrderStatus.CONFIRMED, OrderStatus.PREPARING] } },
      include: kitchenInclude,
      orderBy: [{ confirmedAt: 'asc' }, { orderNumber: 'asc' }],
    });
    const now = Date.now();
    return rows.map((o) => toKitchen(o, now));
  }
}

function toKitchen(o: KitchenRow, now: number): KitchenOrder {
  // Siempre hay `confirmedAt` en estos estados; el fallback cubre datos viejos.
  const confirmedAt = o.confirmedAt ?? o.createdAt;
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    type: o.type,
    source: o.source,
    status: o.status as KitchenOrder['status'],
    table: o.table,
    customerName: o.customerName,
    waiter: o.waiter,
    notes: o.notes,
    confirmedAt: confirmedAt.toISOString(),
    preparingAt: o.preparingAt?.toISOString() ?? null,
    elapsedSeconds: Math.max(0, Math.floor((now - confirmedAt.getTime()) / 1000)),
    estimatedMinutes: estimatedPrepMinutes(o.items.map((i) => i.product.prepTimeMinutes)),
    // Solo se puede modificar en CONFIRMED; el cambio de ítems mueve `updatedAt`.
    modified:
      o.status === OrderStatus.CONFIRMED &&
      o.updatedAt.getTime() - confirmedAt.getTime() > MODIFIED_THRESHOLD_MS,
    items: o.items.map((i) => ({
      id: i.id,
      productName: i.productName,
      variantName: i.variantName,
      quantity: i.quantity,
      notes: i.notes,
      modifiers: i.modifiers.map((m) => m.name),
    })),
  };
}
