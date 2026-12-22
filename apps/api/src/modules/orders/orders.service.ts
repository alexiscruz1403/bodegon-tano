import { randomInt } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  businessDate,
  type CreatedPublicOrder,
  canCancelOrder,
  canChangeItemStatus,
  canChangeStatus,
  canCustomerCancel,
  canEditOrderItems,
  canTransition,
  estimatedPrepMinutes,
  fromCents,
  generatePickupCode,
  ItemStatus,
  nextOpeningLabel,
  nextOrderStatusFromItems,
  ORDER_STATUS_LABEL,
  type OrderDetail,
  type OrderEvent,
  type OrderItemInputParsed,
  type OrderListQueryParsed,
  OrderSource,
  OrderStatus,
  type OrderSummary,
  OrderType,
  type Paginated,
  type PaymentMethod,
  PaymentStatus,
  type PickupInputParsed,
  type PublicOrder,
  type PublicOrderInputParsed,
  RealtimeEvent,
  Role,
  type StaffOrderInputParsed,
  statusTimestampField,
} from '@gastro/shared';
import { BranchAccessService } from '../../common/branch-access.service';
import { branchAvailability } from '../../common/branch-availability';
import { BranchScheduleService } from '../../common/branch-schedule.service';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { money } from '../../common/money';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FLOOR_DOMAIN_EVENT, type FloorDomainEvent } from '../floor/floor-events';
import {
  assertCanOperate,
  ensureOpenSession,
  lockTable,
  tableOwnership,
  waiterFor,
} from '../floor/table-session.tx';
import { ORDER_DOMAIN_EVENT, type OrderDomainEvent } from './order-events';
import { type CatalogProduct, type PricedLine, priceOrderItems } from './order-pricing';

type Tx = Prisma.TransactionClient;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_NOT_FOUND = 'No encontramos este pedido.';
const STALE_ORDER = 'El pedido cambió mientras tanto. Actualizá y probá de nuevo.';

/** Lo mínimo para avisar un cambio por socket. */
interface OrderRef {
  id: string;
  branchId: string;
  orderNumber: number;
  trackingToken: string;
}

export const summaryInclude = {
  table: { select: { id: true, label: true } },
  waiter: { select: { id: true, fullName: true } },
  items: { select: { quantity: true } },
} satisfies Prisma.OrderInclude;

const detailInclude = {
  table: { select: { id: true, label: true } },
  waiter: { select: { id: true, fullName: true } },
  items: { include: { modifiers: true }, orderBy: { position: 'asc' } },
  statusHistory: {
    orderBy: { createdAt: 'asc' },
    include: { changedBy: { select: { id: true, fullName: true } } },
  },
} satisfies Prisma.OrderInclude;

const publicInclude = {
  table: { select: { label: true } },
  items: {
    include: { modifiers: true, product: { select: { prepTimeMinutes: true } } },
    orderBy: { position: 'asc' },
  },
  branch: {
    select: { name: true, slug: true, restaurant: { select: { name: true, slug: true } } },
  },
} satisfies Prisma.OrderInclude;

type SummaryRow = Prisma.OrderGetPayload<{ include: typeof summaryInclude }>;
type DetailRow = Prisma.OrderGetPayload<{ include: typeof detailInclude }>;
type PublicRow = Prisma.OrderGetPayload<{ include: typeof publicInclude }>;

interface NewOrder {
  restaurantId: string;
  timezone: string;
  branchId: string;
  type: OrderType;
  source: OrderSource;
  status: OrderStatus;
  tableId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  notes: string | null;
  items: OrderItemInputParsed[];
  createdById: string | null;
  waiterId: string | null;
  /** Personal que carga el pedido: se valida que pueda operar la mesa (nota 1). */
  actor: RequestUser | null;
}

/** Pedidos: alta, cotización en servidor, máquina de estados e historial (SPEC §6). */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly branchAccess: BranchAccessService,
    private readonly schedule: BranchScheduleService,
    private readonly events: EventEmitter2,
  ) {}

  // ── Alta ──────────────────────────────────────────────────────────────

  async createPublic(input: PublicOrderInputParsed): Promise<CreatedPublicOrder> {
    const branch = await this.prisma.branch.findFirst({
      where: { id: input.branchId, isActive: true },
      include: { restaurant: true },
    });
    if (!branch) throw new NotFoundException('No encontramos este local.');

    // Fuera de horario no se aceptan pedidos de clientes (RF-SCH-03); el personal sí puede cargar.
    const status = await this.schedule.status(branch.id, branch.restaurant.timezone);
    if (!status.isOpen) {
      throw new ConflictException({
        message: status.nextOpening
          ? `El local está cerrado. Abre ${nextOpeningLabel(status.nextOpening)}.`
          : 'El local está cerrado en este momento.',
        details: { code: 'BRANCH_CLOSED', nextOpening: status.nextOpening },
      });
    }

    let tableId: string | null = null;
    let source: OrderSource = OrderSource.ONLINE;
    if (input.type === OrderType.DINE_IN) {
      const table = await this.prisma.table.findFirst({
        where: { qrToken: input.qrToken ?? '', branchId: branch.id, isActive: true },
        select: { id: true },
      });
      if (!table) throw new NotFoundException('Este QR no corresponde a una mesa de este local.');
      tableId = table.id;
      source = OrderSource.QR;
    } else if (!branch.acceptsTakeaway || !branch.acceptsOnline) {
      throw new ConflictException('Este local no está tomando pedidos para retirar.');
    }

    const autoConfirm = source === OrderSource.QR && branch.restaurant.autoConfirmQrOrders;
    const order = await this.insert({
      restaurantId: branch.restaurantId,
      timezone: branch.restaurant.timezone,
      branchId: branch.id,
      type: input.type,
      source,
      status: autoConfirm ? OrderStatus.CONFIRMED : OrderStatus.PENDING,
      tableId,
      customerName: input.customerName ?? null,
      customerPhone: input.type === OrderType.TAKEAWAY ? (input.customerPhone ?? null) : null,
      notes: input.notes ?? null,
      items: input.items,
      createdById: null,
      waiterId: null,
      actor: null,
    });
    this.publish(RealtimeEvent.ORDER_CREATED, order, null, order.status);
    this.publishSession(order);
    return {
      orderNumber: order.orderNumber,
      pickupCode: order.pickupCode,
      trackingToken: order.trackingToken,
      status: order.status,
      total: money(order.total),
    };
  }

  async createStaff(
    user: RequestUser,
    branchId: string,
    input: StaffOrderInputParsed,
  ): Promise<OrderDetail> {
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: user.restaurantId },
      select: { timezone: true },
    });
    let tableId: string | null = null;
    if (input.type === OrderType.DINE_IN) {
      const table = await this.prisma.table.findFirst({
        where: { id: input.tableId ?? '', branchId, isActive: true },
        select: { id: true },
      });
      if (!table) throw new NotFoundException('Mesa inexistente.');
      tableId = table.id;
    }
    const order = await this.insert({
      restaurantId: user.restaurantId,
      timezone: restaurant.timezone,
      branchId,
      type: input.type,
      source: OrderSource.STAFF,
      status: OrderStatus.CONFIRMED,
      tableId,
      customerName: input.customerName ?? null,
      customerPhone: null,
      notes: input.notes ?? null,
      items: input.items,
      createdById: user.sub,
      waiterId: user.role === Role.WAITER ? user.sub : null,
      actor: user,
    });
    this.publish(RealtimeEvent.ORDER_CREATED, order, null, order.status);
    this.publishSession(order);
    return this.detail(user, order.id);
  }

  /**
   * Crea el pedido con número diario sin duplicados (RNF-08): todo en una transacción. Un pedido de
   * mesa se asocia a la sesión abierta, o la abre si la mesa estaba libre (SPEC §6.4).
   */
  private insert(o: NewOrder) {
    return this.prisma.$transaction(async (tx) => {
      let session: { sessionId: string; waiterId: string | null; opened: boolean } | null = null;
      if (o.tableId) {
        const table = await lockTable(tx, o.tableId);
        if (o.actor) assertCanOperate(o.actor, table);
        session = await ensureOpenSession(tx, table, {
          waiterId: o.actor ? waiterFor(o.actor) : null,
        });
        if (session.opened && session.waiterId && !table.assignedWaiterId) {
          await tx.table.update({
            where: { id: table.id },
            data: { assignedWaiterId: session.waiterId },
          });
        }
      }
      const priced = await this.price(tx, o.restaurantId, o.branchId, o.items);
      const date = businessDate(new Date(), o.timezone);
      const [counter] = await tx.$queryRaw<{ last_number: number }[]>`
        INSERT INTO order_counters (branch_id, business_date, last_number)
        VALUES (${o.branchId}::uuid, ${date}::date, 1)
        ON CONFLICT (branch_id, business_date)
        DO UPDATE SET last_number = order_counters.last_number + 1
        RETURNING last_number`;
      const total = fromCents(priced.subtotalCents);
      const timestamp = statusTimestampField(o.status);

      const order = await tx.order.create({
        data: {
          branchId: o.branchId,
          orderNumber: counter!.last_number,
          businessDate: new Date(`${date}T00:00:00Z`),
          pickupCode: generatePickupCode((n) => randomInt(n)),
          type: o.type,
          source: o.source,
          status: o.status,
          tableId: o.tableId,
          tableSessionId: session?.sessionId ?? null,
          waiterId: o.waiterId ?? session?.waiterId ?? null,
          createdById: o.createdById,
          customerName: o.customerName,
          customerPhone: o.customerPhone,
          notes: o.notes,
          subtotal: total,
          total,
          ...(timestamp ? { [timestamp]: new Date() } : {}),
          statusHistory: {
            create: { fromStatus: null, toStatus: o.status, changedById: o.createdById },
          },
        },
        select: {
          id: true,
          branchId: true,
          orderNumber: true,
          pickupCode: true,
          trackingToken: true,
          status: true,
          total: true,
        },
      });
      await this.createItems(tx, order.id, priced.lines);
      return {
        ...order,
        tableId: o.tableId,
        sessionId: session?.sessionId ?? null,
        sessionOpened: session?.opened ?? false,
      };
    });
  }

  private async price(
    tx: Tx,
    restaurantId: string,
    branchId: string,
    items: OrderItemInputParsed[],
  ) {
    const available = await branchAvailability(tx, branchId);
    const rows = await tx.product.findMany({
      where: {
        id: { in: [...new Set(items.map((i) => i.productId))] },
        restaurantId,
        isActive: true,
      },
      include: {
        variants: { where: { isActive: true } },
        modifierGroups: { include: { group: { include: { options: true } } } },
      },
    });
    const products: CatalogProduct[] = rows.map((p) => ({
      id: p.id,
      name: p.name,
      prepTimeMinutes: p.prepTimeMinutes,
      basePrice: money(p.basePrice),
      isAvailable: available(p.id, p.isAvailable),
      variants: p.variants.map((v) => ({
        id: v.id,
        name: v.name,
        price: money(v.price),
        isDefault: v.isDefault,
      })),
      modifierGroups: p.modifierGroups.map(({ group: g }) => ({
        id: g.id,
        name: g.name,
        minSelect: g.minSelect,
        maxSelect: g.maxSelect,
        options: g.options.map((opt) => ({
          id: opt.id,
          name: opt.name,
          priceDelta: money(opt.priceDelta),
          isAvailable: opt.isAvailable,
        })),
      })),
    }));
    const result = priceOrderItems(products, items);
    if (!result.ok) {
      throw new ConflictException({
        message: 'Algunos productos ya no están disponibles o cambiaron. Revisá el pedido.',
        details: result.issues,
      });
    }
    return result;
  }

  private async createItems(tx: Tx, orderId: string, lines: PricedLine[]): Promise<void> {
    // De a uno, para conservar el orden de carga y anidar los adicionales.
    for (const [position, l] of lines.entries()) {
      await tx.orderItem.create({
        data: {
          orderId,
          position,
          productId: l.productId,
          variantId: l.variantId,
          productName: l.productName,
          variantName: l.variantName,
          unitPrice: fromCents(l.unitPriceCents),
          quantity: l.quantity,
          subtotal: fromCents(l.subtotalCents),
          notes: l.notes,
          modifiers: {
            create: l.modifiers.map((m) => ({
              modifierOptionId: m.modifierOptionId,
              name: m.name,
              priceDelta: fromCents(m.priceDeltaCents),
            })),
          },
        },
      });
    }
  }

  // ── Lectura ───────────────────────────────────────────────────────────

  async list(
    user: RequestUser,
    branchId: string,
    query: OrderListQueryParsed,
  ): Promise<Paginated<OrderSummary>> {
    const where: Prisma.OrderWhereInput = {
      branchId,
      ...(query.status ? { status: { in: query.status } } : {}),
      ...(query.type ? { type: query.type } : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(query.waiterId ? { waiterId: query.waiterId } : {}),
      ...(query.tableId ? { tableId: query.tableId } : {}),
      ...(query.paymentStatus ? { paymentStatus: query.paymentStatus } : {}),
      ...(query.from || query.to
        ? {
            businessDate: {
              ...(query.from ? { gte: new Date(`${query.from}T00:00:00Z`) } : {}),
              ...(query.to ? { lte: new Date(`${query.to}T00:00:00Z`) } : {}),
            },
          }
        : {}),
    };
    // Matriz §5.2: el mozo ve los propios; cocina, los de hoy.
    const and: Prisma.OrderWhereInput[] = [];
    if (user.role === Role.WAITER) {
      and.push({ OR: [{ waiterId: user.sub }, { createdById: user.sub }] });
    }
    if (user.role === Role.COOK) {
      const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
        where: { id: user.restaurantId },
        select: { timezone: true },
      });
      const today = businessDate(new Date(), restaurant.timezone);
      and.push({ businessDate: new Date(`${today}T00:00:00Z`) });
    }
    const q = query.q?.replace(/^#/, '');
    if (q) {
      and.push(
        /^\d+$/.test(q)
          ? { orderNumber: Number(q) }
          : { customerName: { contains: q, mode: 'insensitive' } },
      );
    }
    if (and.length > 0) where.AND = and;

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: summaryInclude,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.order.count({ where }),
    ]);
    return {
      data: rows.map(toSummary),
      meta: { page: query.page, limit: query.limit, total },
    };
  }

  async detail(user: RequestUser, id: string): Promise<OrderDetail> {
    const order = await this.prisma.order.findFirst({
      where: { id, branch: { restaurantId: user.restaurantId } },
      include: detailInclude,
    });
    if (!order) throw new NotFoundException(ORDER_NOT_FOUND);
    await this.branchAccess.assert(user, order.branchId);
    return toDetail(order);
  }

  // ── Cambios de estado ─────────────────────────────────────────────────

  async changeStatus(
    user: RequestUser,
    id: string,
    to: OrderStatus,
    note: string | null,
    agoSeconds?: number,
  ): Promise<OrderDetail> {
    if (to === OrderStatus.CANCELLED) {
      throw new BadRequestException('Para cancelar usá la acción "Cancelar" con un motivo.');
    }
    const order = await this.findForUpdate(user, id);
    if (!canTransition(order.status, to)) throw transitionError(order.status, to);
    if (!canChangeStatus(user.role, order.status, to)) {
      throw new ForbiddenException('Tu rol no puede hacer este cambio de estado.');
    }
    if (to === OrderStatus.CONFIRMED) await this.assertWaiterTable(user, order.tableId);
    await this.prisma.$transaction(async (tx) => {
      await this.transition(tx, order.id, order.status, to, {
        changedById: user.sub,
        note,
        at: occurredAt(order, agoSeconds),
      });
      // Terminar el pedido entero da por listos todos sus ítems.
      if (to === OrderStatus.READY) {
        await tx.orderItem.updateMany({
          where: { orderId: order.id },
          data: { status: ItemStatus.READY },
        });
      }
    });
    this.publish(RealtimeEvent.ORDER_STATUS_CHANGED, order, order.status, to);
    return this.detail(user, id);
  }

  /**
   * Estado por ítem en cocina (RF-KIT-04). Empezar un ítem pone el pedido en preparación y con
   * todos listos el pedido pasa a listo, con su historial como cualquier transición.
   */
  async changeItemStatus(
    user: RequestUser,
    itemId: string,
    status: ItemStatus,
    agoSeconds?: number,
  ): Promise<OrderDetail> {
    const item = await this.prisma.orderItem.findFirst({
      where: { id: itemId, order: { branch: { restaurantId: user.restaurantId } } },
      select: { orderId: true },
    });
    if (!item) throw new NotFoundException('No encontramos este ítem.');
    const order = await this.findForUpdate(user, item.orderId);
    if (!canChangeItemStatus(user.role, order.status)) {
      throw new ConflictException(
        `Un pedido "${ORDER_STATUS_LABEL[order.status]}" ya no se marca por ítem.`,
      );
    }

    const at = occurredAt(order, agoSeconds);
    const next = await this.prisma.$transaction(async (tx) => {
      await tx.orderItem.update({ where: { id: itemId }, data: { status } });
      const items = await tx.orderItem.findMany({
        where: { orderId: order.id },
        select: { status: true },
      });
      const to = nextOrderStatusFromItems(order.status, items);
      if (to === OrderStatus.READY && order.status === OrderStatus.CONFIRMED) {
        // Todo listo sin haber empezado: se registra el paso por preparación.
        await this.transition(tx, order.id, order.status, OrderStatus.PREPARING, {
          changedById: user.sub,
          at,
          note: null,
        });
        await this.transition(tx, order.id, OrderStatus.PREPARING, to, {
          changedById: user.sub,
          at,
          note: null,
        });
      } else if (to && to !== order.status) {
        await this.transition(tx, order.id, order.status, to, {
          changedById: user.sub,
          at,
          note: null,
        });
      }
      return to && to !== order.status ? to : null;
    });

    if (next) this.publish(RealtimeEvent.ORDER_STATUS_CHANGED, order, order.status, next);
    else this.publish(RealtimeEvent.ORDER_UPDATED, order, order.status, order.status);
    return this.detail(user, order.id);
  }

  /** Registro de cobro manual (RF-ORD-10). */
  async registerPayment(
    user: RequestUser,
    id: string,
    method: PaymentMethod,
    agoSeconds?: number,
  ): Promise<OrderDetail> {
    const order = await this.findForUpdate(user, id);
    if (order.status === OrderStatus.CANCELLED) {
      throw new ConflictException('Un pedido cancelado no se cobra.');
    }
    // `updatedAt` queda como estaba: la cocina lo usa para detectar ítems modificados.
    const { count } = await this.prisma.order.updateMany({
      where: { id, paymentStatus: PaymentStatus.UNPAID },
      data: {
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: method,
        paidAt: occurredAt(order, agoSeconds) ?? new Date(),
        updatedAt: order.updatedAt,
      },
    });
    if (count === 0)
      throw new ConflictException(`El pedido #${order.orderNumber} ya está cobrado.`);
    this.publish(RealtimeEvent.ORDER_UPDATED, order, order.status, order.status);
    return this.detail(user, id);
  }

  async cancel(user: RequestUser, id: string, reason: string): Promise<OrderDetail> {
    const order = await this.findForUpdate(user, id);
    if (!canTransition(order.status, OrderStatus.CANCELLED)) {
      throw transitionError(order.status, OrderStatus.CANCELLED);
    }
    if (!canCancelOrder(user.role, order.status)) {
      throw new ForbiddenException(
        'Un pedido en preparación solo lo puede cancelar administración.',
      );
    }
    await this.prisma.$transaction((tx) =>
      this.transition(tx, order.id, order.status, OrderStatus.CANCELLED, {
        changedById: user.sub,
        note: reason,
        data: { cancelReason: reason },
      }),
    );
    this.publish(RealtimeEvent.ORDER_CANCELLED, order, order.status, OrderStatus.CANCELLED);
    return this.detail(user, id);
  }

  /** Reemplaza los ítems y recalcula los totales (SPEC §6.5). */
  async updateItems(
    user: RequestUser,
    id: string,
    items: OrderItemInputParsed[],
  ): Promise<OrderDetail> {
    const order = await this.findForUpdate(user, id);
    if (!canEditOrderItems(user.role, order.status)) {
      if (order.status !== OrderStatus.PENDING && order.status !== OrderStatus.CONFIRMED) {
        throw new ConflictException(
          'La cocina ya empezó este pedido: no se puede modificar. Cargá un pedido nuevo.',
        );
      }
      throw new ForbiddenException('Tu rol no puede modificar pedidos.');
    }
    await this.assertWaiterTable(user, order.tableId);
    await this.prisma.$transaction(async (tx) => {
      const priced = await this.price(tx, user.restaurantId, order.branchId, items);
      const total = fromCents(priced.subtotalCents);
      const { count } = await tx.order.updateMany({
        where: { id, status: order.status },
        data: { subtotal: total, total },
      });
      if (count === 0) throw new ConflictException(STALE_ORDER);
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      await this.createItems(tx, id, priced.lines);
    });
    this.publish(RealtimeEvent.ORDER_UPDATED, order, order.status, order.status);
    return this.detail(user, id);
  }

  private async findForUpdate(user: RequestUser, id: string) {
    const order = await this.prisma.order.findFirst({
      where: { id, branch: { restaurantId: user.restaurantId } },
      select: {
        id: true,
        status: true,
        branchId: true,
        orderNumber: true,
        trackingToken: true,
        tableId: true,
        updatedAt: true,
        createdAt: true,
        confirmedAt: true,
        preparingAt: true,
        readyAt: true,
        deliveredAt: true,
      },
    });
    if (!order) throw new NotFoundException(ORDER_NOT_FOUND);
    await this.branchAccess.assert(user, order.branchId);
    return order;
  }

  /** Nota 1: el mozo confirma y modifica solo pedidos de sus mesas. */
  private async assertWaiterTable(user: RequestUser, tableId: string | null): Promise<void> {
    if (user.role !== Role.WAITER || !tableId) return;
    const ownership = await tableOwnership(this.prisma, tableId);
    if (ownership) assertCanOperate(user, ownership);
  }

  /**
   * Aplica una transición validada: el `where status = from` evita pisar un cambio concurrente;
   * setea el timestamp del estado y deja registro en el historial.
   */
  private async transition(
    tx: Tx,
    orderId: string,
    from: OrderStatus,
    to: OrderStatus,
    opts: {
      changedById: string | null;
      note: string | null;
      /** Cuándo pasó de verdad, si se hizo sin conexión. Por defecto, ahora. */
      at?: Date;
      data?: Prisma.OrderUpdateManyMutationInput;
    },
  ): Promise<void> {
    const field = statusTimestampField(to);
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: from },
      data: {
        status: to,
        ...(field ? { [field]: opts.at ?? new Date() } : {}),
        // La cocina compara `updatedAt` con `confirmedAt` para detectar ítems modificados.
        ...(opts.at && to === OrderStatus.CONFIRMED ? { updatedAt: opts.at } : {}),
        ...opts.data,
      },
    });
    if (count === 0) throw new ConflictException(STALE_ORDER);
    await tx.orderStatusHistory.create({
      data: {
        orderId,
        fromStatus: from,
        toStatus: to,
        changedById: opts.changedById,
        note: opts.note,
        ...(opts.at ? { createdAt: opts.at } : {}),
      },
    });
  }

  // ── Entrega por número + código (RF-TRK-03) ───────────────────────────

  /** Busca el pedido de hoy en la sucursal para mostrarlo antes de entregar. */
  async findPickup(
    user: RequestUser,
    branchId: string,
    input: PickupInputParsed,
  ): Promise<OrderDetail> {
    const order = await this.findTodayByNumber(user, branchId, input);
    return this.detail(user, order.id);
  }

  async deliverPickup(
    user: RequestUser,
    branchId: string,
    input: PickupInputParsed,
  ): Promise<OrderDetail> {
    const order = await this.findTodayByNumber(user, branchId, input);
    if (order.status !== OrderStatus.READY) {
      throw new ConflictException(
        order.status === OrderStatus.DELIVERED
          ? `El pedido #${order.orderNumber} ya se entregó.`
          : `El pedido #${order.orderNumber} está "${ORDER_STATUS_LABEL[order.status]}": todavía no se puede entregar.`,
      );
    }
    if (!canChangeStatus(user.role, order.status, OrderStatus.DELIVERED)) {
      throw new ForbiddenException('Tu rol no puede entregar pedidos.');
    }
    await this.prisma.$transaction((tx) =>
      this.transition(tx, order.id, order.status, OrderStatus.DELIVERED, {
        changedById: user.sub,
        note: 'Entregado por número y código.',
      }),
    );
    this.publish(RealtimeEvent.ORDER_STATUS_CHANGED, order, order.status, OrderStatus.DELIVERED);
    return this.detail(user, order.id);
  }

  private async findTodayByNumber(user: RequestUser, branchId: string, input: PickupInputParsed) {
    const restaurant = await this.prisma.restaurant.findUniqueOrThrow({
      where: { id: user.restaurantId },
      select: { timezone: true },
    });
    const today = businessDate(new Date(), restaurant.timezone);
    const order = await this.prisma.order.findUnique({
      where: {
        branchId_businessDate_orderNumber: {
          branchId,
          businessDate: new Date(`${today}T00:00:00Z`),
          orderNumber: input.orderNumber,
        },
      },
      select: {
        id: true,
        status: true,
        branchId: true,
        orderNumber: true,
        trackingToken: true,
        pickupCode: true,
      },
    });
    if (!order) {
      throw new NotFoundException(
        `No hay un pedido #${input.orderNumber} de hoy en esta sucursal.`,
      );
    }
    if (order.pickupCode !== input.pickupCode) {
      throw new NotFoundException(
        `El código no coincide con el pedido #${input.orderNumber} de hoy. Revisalo con el cliente.`,
      );
    }
    return order;
  }

  // ── Eventos ───────────────────────────────────────────────────────────

  /** Avisa el cambio ya confirmado en la base; RealtimeService lo reenvía por socket. */
  private publish(
    event: OrderEvent,
    order: OrderRef,
    from: OrderStatus | null,
    to: OrderStatus,
  ): void {
    const payload: OrderDomainEvent = {
      event,
      orderId: order.id,
      branchId: order.branchId,
      orderNumber: order.orderNumber,
      trackingToken: order.trackingToken,
      from,
      to,
      at: new Date().toISOString(),
    };
    this.events.emit(ORDER_DOMAIN_EVENT, payload);
  }

  /** Un pedido de mesa libre abre la sesión: el plano lo muestra ocupado al instante. */
  private publishSession(order: {
    branchId: string;
    tableId: string | null;
    sessionId: string | null;
    sessionOpened: boolean;
  }): void {
    if (!order.sessionOpened || !order.tableId || !order.sessionId) return;
    const payload: FloorDomainEvent = {
      event: RealtimeEvent.TABLE_SESSION_OPENED,
      branchId: order.branchId,
      tableIds: [order.tableId],
      sessionId: order.sessionId,
      at: new Date().toISOString(),
    };
    this.events.emit(FLOOR_DOMAIN_EVENT, payload);
  }

  // ── Seguimiento público ───────────────────────────────────────────────

  async publicOrder(trackingToken: string): Promise<PublicOrder> {
    const order = await this.findByToken(trackingToken);
    return toPublic(order);
  }

  async cancelPublic(trackingToken: string): Promise<PublicOrder> {
    const order = await this.findByToken(trackingToken);
    if (!canCustomerCancel(order.status)) {
      throw new ConflictException(
        'El local ya confirmó tu pedido. Si querés cancelarlo, avisale al personal.',
      );
    }
    const reason = 'Cancelado por el cliente.';
    await this.prisma.$transaction((tx) =>
      this.transition(tx, order.id, order.status, OrderStatus.CANCELLED, {
        changedById: null,
        note: reason,
        data: { cancelReason: reason },
      }),
    );
    this.publish(RealtimeEvent.ORDER_CANCELLED, order, order.status, OrderStatus.CANCELLED);
    return this.publicOrder(trackingToken);
  }

  private async findByToken(trackingToken: string): Promise<PublicRow> {
    if (!UUID_RE.test(trackingToken)) throw new NotFoundException(ORDER_NOT_FOUND);
    const order = await this.prisma.order.findUnique({
      where: { trackingToken },
      include: publicInclude,
    });
    if (!order) throw new NotFoundException(ORDER_NOT_FOUND);
    return order;
  }
}

// ── Mapeos ──────────────────────────────────────────────────────────────

/**
 * Hora real de un cambio que se hizo sin conexión, nunca anterior al último paso del pedido.
 * `undefined` si el cambio es de ahora.
 */
function occurredAt(
  order: Record<'createdAt', Date> &
    Record<'confirmedAt' | 'preparingAt' | 'readyAt' | 'deliveredAt', Date | null>,
  agoSeconds: number | undefined,
): Date | undefined {
  if (!agoSeconds) return undefined;
  const steps = [
    order.createdAt,
    order.confirmedAt,
    order.preparingAt,
    order.readyAt,
    order.deliveredAt,
  ];
  const last = Math.max(...steps.map((d) => d?.getTime() ?? 0));
  return new Date(Math.min(Date.now(), Math.max(last, Date.now() - agoSeconds * 1000)));
}

function transitionError(from: OrderStatus, to: OrderStatus): ConflictException {
  return new ConflictException(
    `Un pedido "${ORDER_STATUS_LABEL[from]}" no puede pasar a "${ORDER_STATUS_LABEL[to]}".`,
  );
}

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

export function toSummary(o: SummaryRow | DetailRow): OrderSummary {
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    businessDate: o.businessDate.toISOString().slice(0, 10),
    pickupCode: o.pickupCode,
    type: o.type,
    source: o.source,
    status: o.status,
    table: o.table,
    customerName: o.customerName,
    waiter: o.waiter,
    total: money(o.total),
    paymentStatus: o.paymentStatus,
    paymentMethod: o.paymentMethod,
    paidAt: iso(o.paidAt),
    itemCount: o.items.reduce((sum, i) => sum + i.quantity, 0),
    createdAt: o.createdAt.toISOString(),
  };
}

function toItemView(i: DetailRow['items'][number] | PublicRow['items'][number]) {
  return {
    productName: i.productName,
    variantName: i.variantName,
    unitPrice: money(i.unitPrice),
    quantity: i.quantity,
    subtotal: money(i.subtotal),
    notes: i.notes,
    modifiers: i.modifiers.map((m) => ({
      id: m.id,
      modifierOptionId: m.modifierOptionId,
      name: m.name,
      priceDelta: money(m.priceDelta),
    })),
  };
}

function timestamps(o: {
  createdAt: Date;
  confirmedAt: Date | null;
  preparingAt: Date | null;
  readyAt: Date | null;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
}) {
  return {
    createdAt: o.createdAt.toISOString(),
    confirmedAt: iso(o.confirmedAt),
    preparingAt: iso(o.preparingAt),
    readyAt: iso(o.readyAt),
    deliveredAt: iso(o.deliveredAt),
    cancelledAt: iso(o.cancelledAt),
  };
}

function toDetail(o: DetailRow): OrderDetail {
  return {
    ...toSummary(o),
    ...timestamps(o),
    branchId: o.branchId,
    trackingToken: o.trackingToken,
    customerPhone: o.customerPhone,
    notes: o.notes,
    subtotal: money(o.subtotal),
    cancelReason: o.cancelReason,
    items: o.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      variantId: i.variantId,
      status: i.status,
      ...toItemView(i),
    })),
    history: o.statusHistory.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      note: h.note,
      changedBy: h.changedBy,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

function toPublic(o: PublicRow): PublicOrder {
  return {
    ...timestamps(o),
    orderNumber: o.orderNumber,
    pickupCode: o.pickupCode,
    type: o.type,
    status: o.status,
    table: o.table,
    customerName: o.customerName,
    notes: o.notes,
    total: money(o.total),
    cancelReason: o.cancelReason,
    estimatedMinutes: estimatedPrepMinutes(o.items.map((i) => i.product.prepTimeMinutes)),
    items: o.items.map(toItemView),
    restaurant: o.branch.restaurant,
    branch: { name: o.branch.name, slug: o.branch.slug },
  };
}
