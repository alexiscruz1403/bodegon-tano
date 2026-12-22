import {
  type ItemStatus,
  type KitchenOrder,
  type OrderDetail,
  type OrderStatus,
  type OrderSummary,
  type Paginated,
  type TableSessionDetail,
  canTransition,
  fromCents,
  nextOrderStatusFromItems,
  statusTimestampField,
  toCents,
} from '@gastro/shared';
import { type OutboxEntry } from './store';

/**
 * Aplica los cambios en cola sobre lo último que mandó el servidor, con las mismas reglas que la
 * API. Un cambio que ya no corresponde (el pedido avanzó por otro lado) se ignora. Funciones puras:
 * los datos guardados no se tocan, así un refresco no pisa lo pendiente.
 */

type Pending = readonly OutboxEntry[];

const of = (pending: Pending, orderId: string) => pending.filter((e) => e.orderId === orderId);
const time = (e: OutboxEntry) => new Date(e.createdAt).toISOString();

function enter<T extends { status: OrderStatus }>(order: T, status: OrderStatus, at: string): T {
  if (!canTransition(order.status, status)) return order;
  const field = statusTimestampField(status);
  return { ...order, status, ...(field && field in order ? { [field]: at } : {}) };
}

function applyItem<T extends { status: OrderStatus; items: { id: string; status: ItemStatus }[] }>(
  order: T,
  itemId: string,
  status: ItemStatus,
  at: string,
): T {
  if (order.status !== 'CONFIRMED' && order.status !== 'PREPARING') return order;
  const items = order.items.map((i) => (i.id === itemId ? { ...i, status } : i));
  const next = nextOrderStatusFromItems(order.status, items);
  let result = { ...order, items };
  if (next === 'READY') result = enter(result, 'PREPARING', at);
  return next ? enter(result, next, at) : result;
}

function applyPayment<T extends OrderSummary>(order: T, e: OutboxEntry): T {
  if (e.change.kind !== 'payment') return order;
  if (order.paymentStatus !== 'UNPAID' || order.status === 'CANCELLED') return order;
  return { ...order, paymentStatus: 'PAID', paymentMethod: e.change.method, paidAt: time(e) };
}

export function applyToDetail(order: OrderDetail, pending: Pending): OrderDetail {
  return of(pending, order.id).reduce((o, e) => {
    if (e.change.kind === 'status') return enter(o, e.change.status, time(e));
    if (e.change.kind === 'item') return applyItem(o, e.change.itemId, e.change.status, time(e));
    return applyPayment(o, e);
  }, order);
}

/** El resumen no trae los ítems: solo refleja cambios de estado y cobros. */
export function applyToSummary(order: OrderSummary, pending: Pending): OrderSummary {
  return of(pending, order.id).reduce(
    (o, e) =>
      e.change.kind === 'status' ? enter(o, e.change.status, time(e)) : applyPayment(o, e),
    order,
  );
}

export function applyToList(
  list: Paginated<OrderSummary>,
  pending: Pending,
): Paginated<OrderSummary> {
  return { ...list, data: list.data.map((o) => applyToSummary(o, pending)) };
}

/** Lo que queda listo sale del tablero, igual que con conexión. */
export function applyToKitchen(orders: KitchenOrder[], pending: Pending): KitchenOrder[] {
  return orders.flatMap((order) => {
    const changes = of(pending, order.id);
    if (changes.length === 0) return [order];
    const { status, ...rest } = changes.reduce<
      Omit<KitchenOrder, 'status'> & { status: OrderStatus }
    >((o, e) => {
      if (e.change.kind === 'status') return enter(o, e.change.status, time(e));
      if (e.change.kind === 'item') {
        return applyItem(o, e.change.itemId, e.change.status, time(e));
      }
      return o;
    }, order);
    if (status === 'CONFIRMED') return [{ ...rest, status }];
    // Una vez empezado, la cocina ya vio la modificación.
    if (status === 'PREPARING') return [{ ...rest, status, modified: false }];
    return [];
  });
}

function withOrders(session: TableSessionDetail, orders: OrderSummary[]): TableSessionDetail {
  const unpaid = orders
    .filter((o) => o.paymentStatus === 'UNPAID' && o.status !== 'CANCELLED')
    .reduce((sum, o) => sum + toCents(o.total), 0);
  return { ...session, orders, unpaidTotal: fromCents(unpaid) };
}

export function applyToSession(
  session: TableSessionDetail | null,
  pending: Pending,
): TableSessionDetail | null {
  if (!session?.orders.some((o) => of(pending, o.id).length > 0)) return session;
  return withOrders(
    session,
    session.orders.map((o) => applyToSummary(o, pending)),
  );
}

// ── Respuesta del servidor sobre los datos guardados ─────────────────────

const mergeSummary = (o: OrderSummary, fresh: OrderDetail): OrderSummary =>
  o.id === fresh.id
    ? {
        ...o,
        status: fresh.status,
        total: fresh.total,
        paymentStatus: fresh.paymentStatus,
        paymentMethod: fresh.paymentMethod,
        paidAt: fresh.paidAt,
      }
    : o;

export const mergeList = (list: Paginated<OrderSummary>, fresh: OrderDetail) => ({
  ...list,
  data: list.data.map((o) => mergeSummary(o, fresh)),
});

export function mergeKitchen(orders: KitchenOrder[], fresh: OrderDetail): KitchenOrder[] {
  const { status } = fresh;
  return orders.flatMap((o) => {
    if (o.id !== fresh.id) return [o];
    if (status !== 'CONFIRMED' && status !== 'PREPARING') return [];
    const statuses = new Map(fresh.items.map((i) => [i.id, i.status]));
    return [
      {
        ...o,
        status,
        preparingAt: fresh.preparingAt,
        modified: o.modified && status === 'CONFIRMED',
        items: o.items.map((i) => ({ ...i, status: statuses.get(i.id) ?? i.status })),
      },
    ];
  });
}

export function mergeSession(
  session: TableSessionDetail | null,
  fresh: OrderDetail,
): TableSessionDetail | null {
  if (!session?.orders.some((o) => o.id === fresh.id)) return session;
  return withOrders(
    session,
    session.orders.map((o) => mergeSummary(o, fresh)),
  );
}
