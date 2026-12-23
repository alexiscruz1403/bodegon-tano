import { randomInt, randomUUID } from 'node:crypto';
import {
  addDays,
  businessDate,
  fromCents,
  generatePickupCode,
  timeToMinutes,
} from '@gastro/shared';
import {
  type OrderStatus,
  type PaymentMethod,
  type Prisma,
} from '../../../generated/prisma/client';
import { priceOrderItems } from '../../orders/order-pricing';
import { type MenuItem, composeOrder } from '../order-composer';
import { REJECT_REASONS, customerName, customerPhone } from '../people';
import { type Rng, between, chance, intBetween, pick, pickWeighted } from '../random';
import { LAST_ORDER_MINUTES, MINUTE, demand, isLightHour, kitchenTime } from '../timing';
import { type SeedBranch } from './branches.data';

export const HISTORY_DAYS = 7;
const TIMEZONE = 'America/Argentina/Buenos_Aires';

export interface HistoryBranch {
  id: string;
  data: SeedBranch;
  menu: MenuItem[];
  cashierId: string;
  cookId: string;
  tables: { id: string; capacity: number; waiterId: string }[];
}

interface HistoryRows {
  sessions: Prisma.TableSessionCreateManyInput[];
  orders: Prisma.OrderCreateManyInput[];
  items: Prisma.OrderItemCreateManyInput[];
  modifiers: Prisma.OrderItemModifierCreateManyInput[];
  statuses: Prisma.OrderStatusHistoryCreateManyInput[];
  counters: Prisma.OrderCounterCreateManyInput[];
}

export const paymentMethod = (rng: Rng): PaymentMethod =>
  pickWeighted<PaymentMethod>(rng, [
    ['CARD', 5],
    ['CASH', 3],
    ['TRANSFER', 3],
    ['OTHER', 0.3],
  ]);

/** Pedidos ya cerrados de los días anteriores, distintos cada vez que corre el seed. */
export function buildHistory(branches: HistoryBranch[], now: Date, rng: Rng): HistoryRows {
  const rows: HistoryRows = {
    sessions: [],
    orders: [],
    items: [],
    modifiers: [],
    statuses: [],
    counters: [],
  };
  const today = businessDate(now, TIMEZONE);
  for (const branch of branches) {
    for (let ago = HISTORY_DAYS; ago > 0; ago--) addDay(rows, branch, addDays(today, -ago), rng);
  }
  return rows;
}

function addDay(rows: HistoryRows, branch: HistoryBranch, date: string, rng: Rng): void {
  const day = new Date(`${date}T00:00:00Z`);
  const slots = branch.data.hours.filter((h) => h.days.includes(day.getUTCDay()));
  if (slots.length === 0 || branch.data.closures.some((c) => date.endsWith(c.date))) return;

  // Argentina no cambia la hora: la medianoche local es siempre UTC-3.
  const midnight = new Date(`${date}T00:00:00-03:00`).getTime();
  const busiest = [0, 5, 6].includes(day.getUTCDay()) ? 1.25 : 1;
  const starts: number[] = [];
  for (const slot of slots) {
    const end = timeToMinutes(slot.closesAt) - LAST_ORDER_MINUTES;
    for (let m = timeToMinutes(slot.opensAt) + 5; m < end; m += between(rng, 1.5, 3.5)) {
      if (chance(rng, demand(m) * 0.8 * busiest)) starts.push(m);
    }
  }

  const busyUntil = new Map<string, number>();
  let number = 0;
  for (const minutes of starts) {
    const createdAt = midnight + minutes * MINUTE;
    const free = branch.tables.filter((t) => (busyUntil.get(t.id) ?? 0) < createdAt);
    const table = chance(rng, 0.62) ? pick(rng, free) : undefined;
    const guests = table ? intBetween(rng, 1, Math.min(table.capacity, 5)) : intBetween(rng, 1, 3);
    const input = composeOrder(branch.menu, { guests, light: isLightHour(minutes) }, rng);
    const priced = priceOrderItems(branch.menu, input);
    if (input.length === 0 || !priced.ok) continue;

    const id = randomUUID();
    const source = table
      ? chance(rng, 0.3)
        ? 'QR'
        : 'STAFF'
      : chance(rng, 0.7)
        ? 'ONLINE'
        : 'STAFF';
    const cancelled = source === 'ONLINE' && chance(rng, 0.08);
    const at = (from: number, min: number, max: number) => from + between(rng, min, max) * MINUTE;
    const confirmedAt = source === 'STAFF' ? createdAt : at(createdAt, 0.5, 3);
    const preparingAt = at(confirmedAt, 0.5, 2.5);
    const readyAt = Math.max(
      preparingAt + 2 * MINUTE,
      confirmedAt + kitchenTime(id, priced.estimatedMinutes),
    );
    const deliveredAt = table ? at(readyAt, 0.5, 3) : at(readyAt, 2, 12);
    const paidAt = table ? at(deliveredAt, 20, 45) : deliveredAt - 0.3 * MINUTE;

    let sessionId: string | null = null;
    if (table) {
      sessionId = randomUUID();
      const closedAt = at(paidAt, 1, 4);
      busyUntil.set(table.id, closedAt + 5 * MINUTE);
      rows.sessions.push({
        id: sessionId,
        tableId: table.id,
        waiterId: table.waiterId,
        guests,
        openedAt: new Date(source === 'QR' ? createdAt : createdAt - 4 * MINUTE),
        closedAt: new Date(closedAt),
      });
    }

    const status: OrderStatus = cancelled ? 'CANCELLED' : 'DELIVERED';
    const reason = cancelled ? pick(rng, REJECT_REASONS)! : null;
    const total = fromCents(priced.subtotalCents);
    const createdById = source !== 'STAFF' ? null : (table?.waiterId ?? branch.cashierId);
    rows.orders.push({
      id,
      branchId: branch.id,
      orderNumber: ++number,
      businessDate: day,
      pickupCode: generatePickupCode((n) => randomInt(n)),
      type: table ? 'DINE_IN' : 'TAKEAWAY',
      source,
      status,
      tableId: table?.id ?? null,
      tableSessionId: sessionId,
      waiterId: table?.waiterId ?? null,
      createdById,
      customerName: table ? null : customerName(rng),
      customerPhone: source === 'ONLINE' ? customerPhone(rng) : null,
      subtotal: total,
      total,
      paymentStatus: cancelled ? 'UNPAID' : 'PAID',
      paymentMethod: cancelled ? null : paymentMethod(rng),
      cancelReason: reason,
      confirmedAt: cancelled ? null : new Date(confirmedAt),
      preparingAt: cancelled ? null : new Date(preparingAt),
      readyAt: cancelled ? null : new Date(readyAt),
      deliveredAt: cancelled ? null : new Date(deliveredAt),
      cancelledAt: cancelled ? new Date(confirmedAt) : null,
      paidAt: cancelled ? null : new Date(paidAt),
      createdAt: new Date(createdAt),
      updatedAt: new Date(cancelled ? confirmedAt : paidAt),
    });

    const step = (
      fromStatus: OrderStatus | null,
      toStatus: OrderStatus,
      when: number,
      changedById: string | null,
      note: string | null = null,
    ) =>
      rows.statuses.push({
        orderId: id,
        fromStatus,
        toStatus,
        changedById,
        note,
        createdAt: new Date(when),
      });
    step(null, source === 'STAFF' ? 'CONFIRMED' : 'PENDING', createdAt, createdById);
    if (cancelled) {
      step('PENDING', 'CANCELLED', confirmedAt, branch.cashierId, reason);
    } else {
      if (source !== 'STAFF') step('PENDING', 'CONFIRMED', confirmedAt, branch.cashierId);
      step('CONFIRMED', 'PREPARING', preparingAt, branch.cookId);
      step('PREPARING', 'READY', readyAt, branch.cookId);
      step('READY', 'DELIVERED', deliveredAt, table?.waiterId ?? branch.cashierId);
    }

    priced.lines.forEach((l, position) => {
      const orderItemId = randomUUID();
      rows.items.push({
        id: orderItemId,
        orderId: id,
        position,
        productId: l.productId,
        variantId: l.variantId,
        productName: l.productName,
        variantName: l.variantName,
        unitPrice: fromCents(l.unitPriceCents),
        quantity: l.quantity,
        subtotal: fromCents(l.subtotalCents),
        notes: l.notes,
        status: cancelled ? 'PENDING' : 'READY',
      });
      for (const m of l.modifiers) {
        rows.modifiers.push({
          orderItemId,
          modifierOptionId: m.modifierOptionId,
          name: m.name,
          priceDelta: fromCents(m.priceDeltaCents),
        });
      }
    });
  }
  if (number > 0)
    rows.counters.push({ branchId: branch.id, businessDate: day, lastNumber: number });
}
