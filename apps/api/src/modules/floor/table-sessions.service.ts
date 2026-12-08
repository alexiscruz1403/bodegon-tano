import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type FloorEvent,
  type OpenSessionInput,
  OrderStatus,
  type PaymentMethod,
  PaymentStatus,
  RealtimeEvent,
  Role,
  TableStatus,
  type TableSessionDetail,
  type TransferInput,
  canTransferTo,
  closeBlockers,
  fromCents,
  toCents,
} from '@gastro/shared';
import { BranchAccessService } from '../../common/branch-access.service';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { money } from '../../common/money';
import { PrismaService } from '../../prisma/prisma.service';
import { summaryInclude, toSummary } from '../orders/orders.service';
import { FLOOR_DOMAIN_EVENT, type FloorDomainEvent } from './floor-events';
import { assertCanOperate, ensureOpenSession, lockTable, waiterFor } from './table-session.tx';

const NO_SESSION = 'La mesa no está abierta.';

/** Sesiones de mesa: abrir, ver, cerrar y transferir (SPEC §6.4). */
@Injectable()
export class TableSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly branchAccess: BranchAccessService,
    private readonly events: EventEmitter2,
  ) {}

  async open(
    user: RequestUser,
    tableId: string,
    dto: OpenSessionInput,
  ): Promise<TableSessionDetail> {
    const branchId = await this.branchOf(user, tableId);
    if (dto.waiterId && user.role === Role.WAITER && dto.waiterId !== user.sub) {
      throw new BadRequestException('Asignar la mesa a otro mozo es de caja o administración.');
    }
    if (dto.waiterId) await this.assertWaiter(branchId, dto.waiterId);
    const sessionId = await this.prisma.$transaction(async (tx) => {
      const table = await lockTable(tx, tableId);
      assertCanOperate(user, table);
      if (table.sessionId) throw new ConflictException('La mesa ya está abierta.');
      const waiterId = dto.waiterId ?? table.assignedWaiterId ?? waiterFor(user);
      const { sessionId } = await ensureOpenSession(tx, table, { waiterId, guests: dto.guests });
      if (!table.assignedWaiterId && waiterId) {
        await tx.table.update({ where: { id: tableId }, data: { assignedWaiterId: waiterId } });
      }
      return sessionId;
    });
    this.publish(RealtimeEvent.TABLE_SESSION_OPENED, branchId, [tableId], sessionId);
    return this.detail(sessionId);
  }

  async current(user: RequestUser, tableId: string): Promise<TableSessionDetail> {
    await this.branchOf(user, tableId);
    const session = await this.prisma.tableSession.findFirst({
      where: { tableId, closedAt: null },
      select: { id: true },
    });
    if (!session) throw new NotFoundException(NO_SESSION);
    return this.detail(session.id);
  }

  /**
   * Cierra la mesa si todos sus pedidos se entregaron o cancelaron. Con `paymentMethod` cobra en el
   * acto lo que falte (registrar cobro es de caja y administración).
   */
  async close(user: RequestUser, tableId: string, paymentMethod?: PaymentMethod): Promise<void> {
    if (paymentMethod && user.role !== Role.ADMIN && user.role !== Role.CASHIER) {
      throw new ForbiddenException('Registrar el cobro es de caja o administración.');
    }
    const branchId = await this.branchOf(user, tableId);
    const sessionId = await this.prisma.$transaction(async (tx) => {
      const table = await lockTable(tx, tableId);
      assertCanOperate(user, table);
      if (!table.sessionId) throw new ConflictException(NO_SESSION);
      const orders = await tx.order.findMany({
        where: { tableSessionId: table.sessionId },
        select: { id: true, orderNumber: true, status: true },
        orderBy: { orderNumber: 'asc' },
      });
      const blockers = closeBlockers(orders);
      if (blockers.length > 0) {
        const list = blockers.map((o) => `#${o.orderNumber}`).join(', ');
        throw new ConflictException({
          message: `Falta entregar ${blockers.length === 1 ? 'el pedido' : 'los pedidos'} ${list}.`,
          details: blockers,
        });
      }
      if (paymentMethod) {
        await tx.order.updateMany({
          where: {
            tableSessionId: table.sessionId,
            status: { not: OrderStatus.CANCELLED },
            paymentStatus: PaymentStatus.UNPAID,
          },
          data: { paymentStatus: PaymentStatus.PAID, paymentMethod, paidAt: new Date() },
        });
      }
      await tx.tableSession.update({
        where: { id: table.sessionId },
        data: { closedAt: new Date() },
      });
      await tx.table.update({ where: { id: tableId }, data: { status: TableStatus.AVAILABLE } });
      return table.sessionId;
    });
    this.publish(RealtimeEvent.TABLE_SESSION_CLOSED, branchId, [tableId], sessionId);
  }

  /**
   * Sin `orderIds` mueve la sesión entera; con `orderIds` abre una sesión en la mesa destino y
   * mueve esos pedidos. El destino tiene que estar libre. Queda registro en el historial.
   */
  async transfer(
    user: RequestUser,
    tableId: string,
    dto: TransferInput,
  ): Promise<TableSessionDetail> {
    if (dto.targetTableId === tableId) {
      throw new BadRequestException('Elegí otra mesa de destino.');
    }
    const branchId = await this.branchOf(user, tableId);
    const result = await this.prisma.$transaction(async (tx) => {
      // Siempre en el mismo orden para no trabarse con otra transferencia en sentido inverso.
      const [first, second] = [tableId, dto.targetTableId].sort();
      const locked = new Map([
        [first!, await lockTable(tx, first!)],
        [second!, await lockTable(tx, second!)],
      ]);
      const source = locked.get(tableId)!;
      const target = locked.get(dto.targetTableId)!;
      if (target.branchId !== source.branchId) throw new NotFoundException('Mesa inexistente.');
      assertCanOperate(user, source);
      if (!source.sessionId) throw new ConflictException(NO_SESSION);
      if (!canTransferTo(target)) {
        throw new ConflictException(`La mesa ${target.label} no está libre.`);
      }

      const sessionOrders = await tx.order.findMany({
        where: { tableSessionId: source.sessionId },
        select: { id: true, status: true },
      });
      const moving = dto.orderIds
        ? sessionOrders.filter((o) => dto.orderIds!.includes(o.id))
        : sessionOrders;
      if (dto.orderIds && moving.length !== dto.orderIds.length) {
        throw new BadRequestException('Algunos pedidos no son de esta mesa.');
      }
      const whole = !dto.orderIds || moving.length === sessionOrders.length;

      let targetSessionId: string;
      if (whole) {
        await tx.tableSession.update({
          where: { id: source.sessionId },
          data: { tableId: target.id },
        });
        await tx.table.update({
          where: { id: source.id },
          data: { status: TableStatus.AVAILABLE },
        });
        await tx.table.update({ where: { id: target.id }, data: { status: TableStatus.OCCUPIED } });
        targetSessionId = source.sessionId;
      } else {
        const opened = await ensureOpenSession(tx, target, { waiterId: source.sessionWaiterId });
        targetSessionId = opened.sessionId;
      }
      await tx.order.updateMany({
        where: { id: { in: moving.map((o) => o.id) } },
        data: { tableId: target.id, tableSessionId: targetSessionId },
      });
      // El historial registra la transferencia sin cambiar el estado del pedido.
      const note = `Transferido de mesa ${source.label} a mesa ${target.label}.`;
      await tx.orderStatusHistory.createMany({
        data: moving.map((o) => ({
          orderId: o.id,
          fromStatus: o.status,
          toStatus: o.status,
          changedById: user.sub,
          note,
        })),
      });
      return { targetSessionId, orderIds: moving.map((o) => o.id), target };
    });

    this.publish(
      RealtimeEvent.ORDER_TRANSFERRED,
      branchId,
      [tableId, dto.targetTableId],
      result.targetSessionId,
      result.orderIds,
    );
    return this.detail(result.targetSessionId);
  }

  // ── Auxiliares ────────────────────────────────────────────────────────

  private async detail(sessionId: string): Promise<TableSessionDetail> {
    const s = await this.prisma.tableSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: {
        table: { select: { id: true, label: true, areaId: true } },
        waiter: { select: { id: true, fullName: true } },
        orders: { include: summaryInclude, orderBy: { createdAt: 'asc' } },
      },
    });
    const billable = s.orders.filter((o) => o.status !== OrderStatus.CANCELLED);
    const sum = (orders: typeof billable) =>
      orders.reduce((acc, o) => acc + toCents(money(o.total)), 0);
    const totalCents = sum(billable);
    const unpaidCents = sum(billable.filter((o) => o.paymentStatus === PaymentStatus.UNPAID));
    return {
      id: s.id,
      table: s.table,
      guests: s.guests,
      waiter: s.waiter,
      openedAt: s.openedAt.toISOString(),
      orders: s.orders.map(toSummary),
      total: fromCents(totalCents),
      unpaidTotal: fromCents(unpaidCents),
    };
  }

  /** Verifica que la mesa sea de una sucursal del usuario y devuelve la sucursal. */
  private async branchOf(user: RequestUser, tableId: string): Promise<string> {
    const table = await this.prisma.table.findFirst({
      where: { id: tableId, isActive: true, branch: { restaurantId: user.restaurantId } },
      select: { branchId: true },
    });
    if (!table) throw new NotFoundException('Mesa inexistente.');
    await this.branchAccess.assert(user, table.branchId);
    return table.branchId;
  }

  private async assertWaiter(branchId: string, waiterId: string): Promise<void> {
    const waiter = await this.prisma.user.findFirst({
      where: { id: waiterId, role: Role.WAITER, isActive: true, branches: { some: { branchId } } },
      select: { id: true },
    });
    if (!waiter) throw new BadRequestException('Ese mozo no trabaja en esta sucursal.');
  }

  private publish(
    event: FloorEvent,
    branchId: string,
    tableIds: string[],
    sessionId?: string,
    orderIds?: string[],
  ): void {
    const payload: FloorDomainEvent = {
      event,
      branchId,
      tableIds,
      ...(sessionId ? { sessionId } : {}),
      ...(orderIds ? { orderIds } : {}),
      at: new Date().toISOString(),
    };
    this.events.emit(FLOOR_DOMAIN_EVENT, payload);
  }
}
