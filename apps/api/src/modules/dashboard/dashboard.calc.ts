import { type DashboardSummary, OrderStatus, fromCents, toCents } from '@gastro/shared';

export interface DashboardOrderRow {
  status: OrderStatus;
  total: string;
  createdAt: Date;
  preparingAt: Date | null;
  readyAt: Date | null;
}

export interface DashboardItemRow {
  productName: string;
  quantity: number;
  subtotal: string;
}

const TOP_LIMIT = 5;

/** Hora local (0-23) de un instante en la zona horaria del restaurante. */
export function localHour(at: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(at)
    .find((p) => p.type === 'hour')?.value;
  return Number(hour ?? 0) % 24;
}

/**
 * Resume un día de pedidos. `items` son los de pedidos no cancelados.
 * Trabaja en centavos para no arrastrar errores de punto flotante.
 */
export function summarizeDay(
  date: string,
  timeZone: string,
  orders: readonly DashboardOrderRow[],
  items: readonly DashboardItemRow[],
): DashboardSummary {
  const byStatus = Object.fromEntries(Object.values(OrderStatus).map((s) => [s, 0])) as Record<
    OrderStatus,
    number
  >;
  const byHour: number[] = Array.from({ length: 24 }, () => 0);
  let revenueCents = 0;
  let active = 0;
  let prepMs = 0;
  let prepCount = 0;

  for (const order of orders) {
    byStatus[order.status] += 1;
    if (order.status === 'CANCELLED') continue;
    active += 1;
    revenueCents += toCents(order.total);
    byHour[localHour(order.createdAt, timeZone)]! += 1;
    if (order.preparingAt && order.readyAt && order.readyAt >= order.preparingAt) {
      prepMs += order.readyAt.getTime() - order.preparingAt.getTime();
      prepCount += 1;
    }
  }

  const products = new Map<string, { quantity: number; cents: number }>();
  for (const item of items) {
    const entry = products.get(item.productName) ?? { quantity: 0, cents: 0 };
    entry.quantity += item.quantity;
    entry.cents += toCents(item.subtotal);
    products.set(item.productName, entry);
  }
  const topProducts = [...products.entries()]
    .sort(
      ([an, a], [bn, b]) => b.quantity - a.quantity || b.cents - a.cents || an.localeCompare(bn),
    )
    .slice(0, TOP_LIMIT)
    .map(([productName, p]) => ({
      productName,
      quantity: p.quantity,
      revenue: fromCents(p.cents),
    }));

  return {
    date,
    ordersCount: active,
    cancelledCount: byStatus.CANCELLED,
    byStatus,
    revenue: fromCents(revenueCents),
    avgTicket: active > 0 ? fromCents(Math.round(revenueCents / active)) : null,
    topProducts,
    avgPrepMinutes: prepCount > 0 ? Math.round(prepMs / prepCount / 60_000) : null,
    byHour,
  };
}
