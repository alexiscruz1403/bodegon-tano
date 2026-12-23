import { HttpException, Injectable, Logger } from '@nestjs/common';
import { businessDate, estimatedPrepMinutes, isFinalStatus, localParts } from '@gastro/shared';
import { BranchScheduleService } from '../../common/branch-schedule.service';
import { type RequestUser } from '../../common/decorators/current-user.decorator';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TableSessionsService } from '../floor/table-sessions.service';
import { OrdersService } from '../orders/orders.service';
import { DemoPresenceService } from './demo-presence.service';
import { loadMenu } from './menu';
import { composeAddOn, composeOrder } from './order-composer';
import { REJECT_REASONS, customerName, customerPhone, isSimulatedPhone } from './people';
import { chance, intBetween, pick } from './random';
import { paymentMethod } from './seed/history';
import { RESTAURANT_ID } from './seed/ids';
import {
  LAST_ADD_ON_MINUTES,
  LAST_ORDER_MINUTES,
  LAST_TABLE_MINUTES,
  MAX_REJECTED_SHARE,
  MINUTE,
  type ShiftClock,
  WRAP_UP_MINUTES,
  addOnDelay,
  confirmDelay,
  cookStartDelay,
  deliverDelay,
  demand,
  eatingTime,
  firstOrderDelay,
  isLightHour,
  itemProgress,
  kitchenTime,
  leaveDelay,
  pickupDelay,
  shiftClock,
  wantsReject,
} from './timing';

/** Llegadas por minuto y por sucursal en la hora pico. */
const TABLES_PER_MINUTE = 0.16;
const ONLINE_PER_MINUTE = 0.12;
const COUNTER_PER_MINUTE = 0.05;
/** Con esto en curso no llega nadie más: alguien está a cargo y todavía no avanzó. */
const MAX_ACTIVE_ORDERS = 14;
const MAX_PENDING_ORDERS = 6;
const MAX_OCCUPANCY = 0.75;
/** Mesas que se ocupan solas (por QR) a un mozo que está usando una persona. */
const MAX_TABLES_FOR_PERSON = 3;

const orderSelect = {
  id: true,
  type: true,
  source: true,
  status: true,
  paymentStatus: true,
  customerPhone: true,
  createdAt: true,
  confirmedAt: true,
  preparingAt: true,
  readyAt: true,
  deliveredAt: true,
  paidAt: true,
  tableSessionId: true,
  items: {
    orderBy: { position: 'asc' },
    select: { id: true, status: true, product: { select: { prepTimeMinutes: true } } },
  },
} satisfies Prisma.OrderSelect;

const tableSelect = {
  id: true,
  capacity: true,
  status: true,
  qrToken: true,
  assignedWaiterId: true,
  sessions: {
    where: { closedAt: null },
    select: {
      id: true,
      waiterId: true,
      guests: true,
      openedAt: true,
      orders: { select: orderSelect, orderBy: { createdAt: 'asc' } },
    },
  },
} satisfies Prisma.TableSelect;

type SimOrder = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;
type SimTable = Prisma.TableGetPayload<{ select: typeof tableSelect }>;
type SimSession = SimTable['sessions'][number];

/** Una sucursal en este ciclo. */
interface Shift extends ShiftClock {
  branchId: string;
  timezone: string;
  now: number;
  minutes: number;
  isOpen: boolean;
  acceptsOnline: boolean;
  /** Ya cerró y pasó el margen: se termina todo lo pendiente sin esperar. */
  wrapUp: boolean;
  /** Empleados que maneja la simulación; null si lo usa una persona o no hay. */
  cashier: RequestUser | null;
  cook: RequestUser | null;
  waiters: RequestUser[];
  /** Todos los mozos, también los que usa una persona. */
  waiterIds: Set<string>;
  tables: SimTable[];
  orders: SimOrder[];
}

const isUnpaid = (o: SimOrder) => o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED';
const latest = (dates: (Date | null)[]) => Math.max(0, ...dates.map((d) => d?.getTime() ?? 0));

/**
 * Hace trabajar al local con los servicios de siempre, en nombre de los empleados del seed: valen
 * los mismos permisos, queda el mismo historial y sale el mismo aviso por socket. No guarda estado:
 * cada ciclo mira la base y hace lo que ya tendría que haber pasado (ver `timing.ts`).
 */
@Injectable()
export class DemoSimulatorService {
  private readonly logger = new Logger(DemoSimulatorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly schedule: BranchScheduleService,
    private readonly presence: DemoPresenceService,
    private readonly orders: OrdersService,
    private readonly sessions: TableSessionsService,
  ) {}

  /** `elapsedMs`: tiempo desde el ciclo anterior, para saber cuánta gente pudo llegar. */
  async tick(elapsedMs: number): Promise<void> {
    const now = new Date();
    const [branches, busy] = await Promise.all([
      this.prisma.branch.findMany({
        where: { restaurantId: RESTAURANT_ID, isActive: true },
        select: {
          id: true,
          acceptsOnline: true,
          acceptsTakeaway: true,
          restaurant: { select: { timezone: true } },
          users: {
            where: { user: { isActive: true } },
            select: { user: { select: { id: true, role: true } } },
          },
        },
      }),
      this.presence.activeUserIds(now),
    ]);
    await Promise.all(
      branches.map(async (b) => {
        try {
          const { timezone } = b.restaurant;
          const { date, dayOfWeek, minutes } = localParts(now, timezone);
          const { hours, closures } = await this.schedule.load(b.id, date);
          const { isOpen } = this.schedule.evaluate({ hours, closures }, timezone, now);
          const clock = shiftClock(hours, dayOfWeek, minutes);
          const staff = b.users.map(({ user }) => user);
          const free = staff
            .filter((u) => !busy.has(u.id))
            .map((u): RequestUser => ({ sub: u.id, role: u.role, restaurantId: RESTAURANT_ID }));
          await this.work(
            {
              branchId: b.id,
              timezone,
              now: now.getTime(),
              minutes,
              ...clock,
              isOpen,
              acceptsOnline: b.acceptsOnline && b.acceptsTakeaway,
              wrapUp: !isOpen && (clock.sinceClose ?? Infinity) >= WRAP_UP_MINUTES,
              cashier: free.find((u) => u.role === 'CASHIER') ?? null,
              cook: free.find((u) => u.role === 'COOK') ?? null,
              waiters: free.filter((u) => u.role === 'WAITER'),
              waiterIds: new Set(staff.filter((u) => u.role === 'WAITER').map((u) => u.id)),
              tables: [],
              orders: [],
            },
            elapsedMs,
          );
        } catch (err) {
          this.logger.error({ err, branchId: b.id }, 'Falló la simulación de una sucursal');
        }
      }),
    );
  }

  private async work(shift: Shift, elapsedMs: number): Promise<void> {
    [shift.tables, shift.orders] = await Promise.all([
      this.prisma.table.findMany({
        where: { branchId: shift.branchId, isActive: true, area: { isActive: true } },
        select: tableSelect,
      }),
      this.prisma.order.findMany({
        where: {
          branchId: shift.branchId,
          OR: [
            { status: { in: ['PENDING', 'CONFIRMED', 'PREPARING', 'READY'] } },
            { status: 'DELIVERED', paymentStatus: 'UNPAID' },
          ],
        },
        select: orderSelect,
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    if (shift.cashier) await this.cashier(shift, shift.cashier);
    if (shift.cook) await this.kitchen(shift, shift.cook);
    await this.floor(shift);
    if (shift.isOpen) await this.arrivals(shift, elapsedMs);
  }

  // ── Caja ──────────────────────────────────────────────────────────────

  private async cashier(shift: Shift, cashier: RequestUser): Promise<void> {
    const due = (from: number, delay: number) => shift.wrapUp || from + delay <= shift.now;
    const openSessions = new Set(shift.tables.flatMap((t) => t.sessions.map((s) => s.id)));

    for (const o of shift.orders) {
      if (o.status === 'PENDING' && due(o.createdAt.getTime(), confirmDelay(o.id))) {
        if (!shift.wrapUp && (await this.shouldReject(shift, o))) {
          const reason = pick(Math.random, REJECT_REASONS)!;
          await this.act(() => this.orders.cancel(cashier, o.id, reason));
        } else {
          await this.act(() => this.orders.changeStatus(cashier, o.id, 'CONFIRMED', null));
        }
      }
      if (o.type === 'TAKEAWAY' && o.status === 'READY') {
        if (!due(o.readyAt?.getTime() ?? 0, pickupDelay(o.id))) continue;
        if (isUnpaid(o)) await this.charge(cashier, [o]);
        await this.act(() => this.orders.changeStatus(cashier, o.id, 'DELIVERED', null));
      }
      // Entregado por una persona que no lo cobró, o de una mesa que se cerró sin cobrar.
      const orphan = !o.tableSessionId || !openSessions.has(o.tableSessionId);
      if (o.status === 'DELIVERED' && orphan && due(o.deliveredAt?.getTime() ?? 0, 2 * MINUTE)) {
        await this.charge(cashier, [o]);
      }
    }

    for (const session of shift.tables.flatMap((t) => t.sessions)) {
      const unpaid = session.orders.filter(isUnpaid);
      if (unpaid.length === 0 || !session.orders.every((o) => isFinalStatus(o.status))) continue;
      if (due(latest(session.orders.map((o) => o.deliveredAt)), eatingTime(session.id))) {
        await this.charge(cashier, unpaid);
      }
    }
  }

  /** Solo pedidos online simulados, y nunca más de una parte chica de los del día. */
  private async shouldReject(shift: Shift, order: SimOrder): Promise<boolean> {
    if (order.source !== 'ONLINE' || !isSimulatedPhone(order.customerPhone)) return false;
    if (!wantsReject(order.id)) return false;
    const where = {
      branchId: shift.branchId,
      businessDate: new Date(`${businessDate(new Date(shift.now), shift.timezone)}T00:00:00Z`),
    };
    const [total, cancelled] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.count({ where: { ...where, status: 'CANCELLED' } }),
    ]);
    return cancelled + 1 <= total * MAX_REJECTED_SHARE;
  }

  private async charge(cashier: RequestUser, orders: SimOrder[]): Promise<void> {
    const method = paymentMethod(Math.random);
    for (const o of orders) {
      await this.act(() => this.orders.registerPayment(cashier, o.id, method));
    }
  }

  // ── Cocina ────────────────────────────────────────────────────────────

  private async kitchen(shift: Shift, cook: RequestUser): Promise<void> {
    for (const o of shift.orders) {
      const confirmedAt = (o.confirmedAt ?? o.createdAt).getTime();
      if (o.status === 'CONFIRMED') {
        if (!shift.wrapUp && confirmedAt + cookStartDelay(o.id) > shift.now) continue;
        for (const item of o.items) {
          await this.act(() => this.orders.changeItemStatus(cook, item.id, 'PREPARING'));
        }
      }
      if (o.status !== 'PREPARING') continue;
      if (shift.wrapUp) {
        await this.act(() => this.orders.changeStatus(cook, o.id, 'READY', null));
        continue;
      }
      const slowest = estimatedPrepMinutes(o.items.map((i) => i.product.prepTimeMinutes));
      const startedAt = (o.preparingAt ?? o.createdAt).getTime();
      const readyAt = Math.max(confirmedAt + kitchenTime(o.id, slowest), startedAt + 2 * MINUTE);
      for (const item of o.items) {
        const share = itemProgress(item.product.prepTimeMinutes, slowest);
        if (item.status !== 'READY' && startedAt + (readyAt - startedAt) * share <= shift.now) {
          await this.act(() => this.orders.changeItemStatus(cook, item.id, 'READY'));
        }
      }
    }
  }

  // ── Salón ─────────────────────────────────────────────────────────────

  /**
   * Quién atiende la mesa: su mozo, si no lo está usando una persona. Una mesa sin mozo, o de uno
   * que ya no trabaja en la sucursal, la atiende la caja.
   */
  private waiterOf(shift: Shift, table: SimTable): RequestUser | null {
    const id = table.sessions[0]?.waiterId ?? table.assignedWaiterId;
    if (id && shift.waiterIds.has(id)) return shift.waiters.find((w) => w.sub === id) ?? null;
    return shift.cashier;
  }

  private async floor(shift: Shift): Promise<void> {
    for (const table of shift.tables) {
      const session = table.sessions[0];
      const waiter = session && this.waiterOf(shift, table);
      if (waiter) await this.attend(shift, waiter, table, session);
    }
  }

  private async attend(
    shift: Shift,
    waiter: RequestUser,
    table: SimTable,
    session: SimSession,
  ): Promise<void> {
    const due = (from: number, delay: number) => shift.wrapUp || from + delay <= shift.now;
    const { orders } = session;
    const close = () => this.act(() => this.sessions.close(waiter, table.id));

    if (orders.length === 0) {
      if (!due(session.openedAt.getTime(), firstOrderDelay(session.id))) return;
      // Se les hizo tarde: la cocina ya no toma pedidos.
      if ((shift.toClose ?? 0) < LAST_ORDER_MINUTES) await close();
      else await this.orderAtTable(shift, waiter, table, session.guests ?? 2, false);
      return;
    }

    for (const o of orders) {
      if (o.status === 'READY' && due(o.readyAt?.getTime() ?? 0, deliverDelay(o.id))) {
        await this.act(() => this.orders.changeStatus(waiter, o.id, 'DELIVERED', null));
      }
    }
    if (!orders.every((o) => isFinalStatus(o.status))) return;

    const served = orders.filter((o) => o.status === 'DELIVERED');
    if (orders.some(isUnpaid)) {
      const delay = served.some((o) => o.paymentStatus === 'PAID')
        ? null
        : addOnDelay(session.id, served.length);
      const lastDelivery = latest(served.map((o) => o.deliveredAt));
      const inTime = (shift.toClose ?? 0) >= LAST_ADD_ON_MINUTES;
      if (delay !== null && inTime && lastDelivery + delay <= shift.now) {
        await this.orderAtTable(shift, waiter, table, session.guests ?? 2, true);
      }
      return;
    }
    const finishedAt = latest(orders.flatMap((o) => [o.paidAt, o.deliveredAt, o.createdAt]));
    if (due(finishedAt, leaveDelay(session.id))) await close();
  }

  private async orderAtTable(
    shift: Shift,
    waiter: RequestUser,
    table: SimTable,
    guests: number,
    addOn: boolean,
  ): Promise<void> {
    const menu = await loadMenu(this.prisma, RESTAURANT_ID, shift.branchId);
    const items = addOn
      ? composeAddOn(menu, guests, Math.random)
      : composeOrder(menu, { guests, light: isLightHour(shift.minutes) }, Math.random);
    if (items.length === 0) return;
    await this.act(() =>
      this.orders.createStaff(waiter, shift.branchId, {
        type: 'DINE_IN',
        tableId: table.id,
        notes: null,
        items,
      }),
    );
  }

  // ── Clientes que llegan ───────────────────────────────────────────────

  private async arrivals(shift: Shift, elapsedMs: number): Promise<void> {
    const toClose = shift.toClose ?? 0;
    if (toClose < LAST_ORDER_MINUTES) return;
    const active = shift.orders.filter((o) => !isFinalStatus(o.status));
    if (active.length >= MAX_ACTIVE_ORDERS) return;
    const pendingFull = active.filter((o) => o.status === 'PENDING').length >= MAX_PENDING_ORDERS;
    const arrives = (perMinute: number) =>
      chance(Math.random, (perMinute * demand(shift.minutes) * elapsedMs) / MINUTE);

    if (toClose >= LAST_TABLE_MINUTES && arrives(TABLES_PER_MINUTE)) {
      await this.seatTable(shift, pendingFull);
    }
    if (shift.acceptsOnline && !pendingFull && arrives(ONLINE_PER_MINUTE)) {
      const items = await this.takeawayItems(shift);
      if (items.length > 0) {
        await this.act(() =>
          this.orders.createPublic({
            branchId: shift.branchId,
            type: 'TAKEAWAY',
            customerName: customerName(Math.random),
            customerPhone: customerPhone(Math.random),
            notes: null,
            items,
          }),
        );
      }
    }
    if (shift.cashier && arrives(COUNTER_PER_MINUTE)) {
      const { cashier } = shift;
      const items = await this.takeawayItems(shift);
      if (items.length > 0) {
        await this.act(() =>
          this.orders.createStaff(cashier, shift.branchId, {
            type: 'TAKEAWAY',
            customerName: customerName(Math.random),
            notes: null,
            items,
          }),
        );
      }
    }
  }

  private async takeawayItems(shift: Shift) {
    const menu = await loadMenu(this.prisma, RESTAURANT_ID, shift.branchId);
    const guests = intBetween(Math.random, 1, 3);
    return composeOrder(menu, { guests, light: isLightHour(shift.minutes) }, Math.random);
  }

  /** Se sientan en una mesa libre: la abre el mozo o piden directo con el QR. */
  private async seatTable(shift: Shift, pendingFull: boolean): Promise<void> {
    const taken = shift.tables.filter((t) => t.sessions.length > 0);
    if (taken.length >= shift.tables.length * MAX_OCCUPANCY) return;
    const byQr = !pendingFull && chance(Math.random, 0.35);
    const options = shift.tables.filter((t) => {
      if (t.status !== 'AVAILABLE' || t.sessions.length > 0) return false;
      if (this.waiterOf(shift, t)) return true;
      const same = taken.filter((o) => o.assignedWaiterId === t.assignedWaiterId);
      return byQr && same.length < MAX_TABLES_FOR_PERSON;
    });
    const table = pick(Math.random, options);
    if (!table) return;
    const guests = intBetween(Math.random, 1, Math.min(table.capacity, 5));

    if (!byQr) {
      const waiter = this.waiterOf(shift, table);
      if (waiter) await this.act(() => this.sessions.open(waiter, table.id, { guests }));
      return;
    }
    const menu = await loadMenu(this.prisma, RESTAURANT_ID, shift.branchId);
    const items = composeOrder(menu, { guests, light: isLightHour(shift.minutes) }, Math.random);
    if (items.length === 0) return;
    await this.act(() =>
      this.orders.createPublic({
        branchId: shift.branchId,
        type: 'DINE_IN',
        qrToken: table.qrToken,
        notes: null,
        items,
      }),
    );
  }

  /** Un rechazo de las reglas (alguien se adelantó, cambió la carta) se ignora: el ciclo sigue. */
  private async act(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
    } catch (err) {
      if (!(err instanceof HttpException)) throw err;
      this.logger.debug(`Acción simulada omitida: ${err.message}`);
    }
  }
}
