import { MAX_AGO_SECONDS, type OrderDetail, type OrderStatus } from '@gastro/shared';
import { type QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { ApiRequestError, NetworkError, api } from '../api-client';
import { formatMoney } from '../format';
import { SESSION_KEY } from '../session';
import { mergeKitchen, mergeList, mergeSession } from './overlay';
import { type Change, type OutboxEntry, outbox } from './store';

/**
 * Envío de la cola al volver la conexión: en orden y desde una sola pestaña. Ante un rechazo gana el
 * servidor: si el pedido ya está como se pedía, el cambio se da por hecho; si no, queda para revisar.
 */

/** Más viejo que esto no sale solo: el local pudo haber seguido sin este dispositivo. */
export const STALE_MS = 30 * 60_000;
const RETRY_MS = 10_000;
const MAX_ATTEMPTS = 3;
const FLOW: OrderStatus[] = ['PENDING', 'CONFIRMED', 'PREPARING', 'READY', 'DELIVERED'];

export const useSyncing = create<{ syncing: boolean }>(() => ({ syncing: false }));

/** Envía un cambio. `createdAt` lleva la hora real de los que esperaron en la cola. */
export function sendChange(
  orderId: string,
  change: Change,
  createdAt?: number,
): Promise<OrderDetail> {
  const elapsed = createdAt === undefined ? 0 : Math.floor((Date.now() - createdAt) / 1000);
  const ago = elapsed > 0 ? { agoSeconds: Math.min(MAX_AGO_SECONDS, elapsed) } : {};
  switch (change.kind) {
    case 'status':
      return api(`${change.via === 'kitchen' ? '/kitchen' : ''}/orders/${orderId}/status`, {
        method: 'PATCH',
        body: { status: change.status, ...ago },
      });
    case 'item':
      return api(`/kitchen/order-items/${change.itemId}/status`, {
        method: 'PATCH',
        body: { status: change.status, ...ago },
      });
    case 'payment':
      return api(`/orders/${orderId}/payment`, {
        method: 'POST',
        body: { method: change.method, ...ago },
      });
  }
}

/** Lleva la respuesta del servidor a todas las vistas guardadas de ese pedido. */
export function storeOrder(qc: QueryClient, order: OrderDetail): void {
  qc.setQueryData(['orders', 'detail', order.id], order);
  const merge = <T>(queryKey: string[], fn: (data: T, fresh: OrderDetail) => T) =>
    qc.setQueriesData<T>({ queryKey }, (data) => data && fn(data, order));
  merge(['orders', 'kitchen'], mergeKitchen);
  merge(['orders', 'list'], mergeList);
  merge(['floor', 'session'], mergeSession);
}

/** El pedido ya está como pedía el cambio: lo hizo otra persona o la respuesta se perdió. */
function alreadyApplied(order: OrderDetail, change: Change): boolean {
  const reached = (status: OrderStatus) => FLOW.indexOf(order.status) >= FLOW.indexOf(status);
  switch (change.kind) {
    case 'status':
      return order.status !== 'CANCELLED' && reached(change.status);
    case 'item':
      return (
        order.items.some((i) => i.id === change.itemId && i.status === change.status) ||
        (change.status !== 'PENDING' && reached('READY'))
      );
    case 'payment':
      return order.paymentStatus === 'PAID' && order.paymentMethod === change.method;
  }
}

type Outcome = { done: OrderDetail } | { review: string; newTotal?: string };

/** El servidor entendió el pedido y dijo que no. */
function isRejection(error: unknown): error is ApiRequestError {
  return (
    error instanceof ApiRequestError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 401 &&
    error.status !== 429
  );
}

async function attempt({ orderId, change, createdAt }: OutboxEntry): Promise<Outcome> {
  if (change.kind === 'payment') {
    const order = await api<OrderDetail>(`/orders/${orderId}`);
    if (alreadyApplied(order, change)) return { done: order };
    if (order.paymentStatus === 'PAID') return { review: 'Ya se cobró con otro medio de pago.' };
    if (order.total !== change.total) {
      return {
        review: `El total cambió de ${formatMoney(change.total)} a ${formatMoney(order.total)}.`,
        newTotal: order.total,
      };
    }
  }
  try {
    return { done: await sendChange(orderId, change, createdAt) };
  } catch (error) {
    if (!isRejection(error)) throw error;
    const order = await api<OrderDetail>(`/orders/${orderId}`);
    if (alreadyApplied(order, change)) return { done: order };
    return { review: order.status === 'CANCELLED' ? 'El pedido se canceló.' : error.message };
  }
}

interface SyncResult {
  sent: number;
  /** Quedaron cambios que hay que volver a intentar en un rato. */
  retry: boolean;
}

async function drain(qc: QueryClient, userId: string): Promise<SyncResult> {
  let sent = 0;
  let touched = false;
  let retry = false;
  const isCurrentUser = () => qc.getQueryData<{ id: string }>(SESSION_KEY)?.id === userId;

  for (let entry = outbox.next(userId); entry && isCurrentUser(); entry = outbox.next(userId)) {
    if (!entry.confirmed && Date.now() - entry.createdAt > STALE_MS) {
      outbox.review(entry, 'Pasaron más de 30 minutos.');
      continue;
    }
    try {
      const outcome = await attempt(entry);
      touched = true;
      if ('done' in outcome) {
        storeOrder(qc, outcome.done);
        outbox.remove(entry.id);
        sent++;
      } else {
        outbox.review(entry, outcome.review, outcome.newTotal);
      }
    } catch (error) {
      if (isRejection(error)) {
        outbox.review(entry, error.message);
        continue;
      }
      // Sesión vencida: la cola espera a que la persona vuelva a entrar.
      if (error instanceof ApiRequestError && error.status === 401) break;
      const serverError = error instanceof ApiRequestError && error.status >= 500;
      if (serverError) outbox.failed(entry.id);
      if (
        (serverError && entry.attempts + 1 >= MAX_ATTEMPTS) ||
        !(error instanceof ApiRequestError || error instanceof NetworkError)
      ) {
        outbox.review(entry, 'El servidor no pudo procesarlo.');
        continue;
      }
      retry = true;
      break;
    }
  }
  if (touched) {
    void qc.invalidateQueries({ queryKey: ['orders'] });
    void qc.invalidateQueries({ queryKey: ['floor'] });
  }
  return { sent, retry };
}

let running = false;
/** Se pidió otra vuelta mientras corría una. */
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Envía lo pendiente del usuario. `onSent` recibe cuántos cambios salieron. */
export async function syncOutbox(
  qc: QueryClient,
  userId: string,
  onSent: (count: number) => void,
): Promise<void> {
  if (running) {
    again = true;
    return;
  }
  if (!outbox.next(userId)) return;
  running = true;
  again = false;
  if (timer) clearTimeout(timer);
  useSyncing.setState({ syncing: true });
  let result: SyncResult = { sent: 0, retry: false };
  try {
    const run = () => drain(qc, userId);
    // Sin `locks` (http en la red local) alcanza con la verificación contra el servidor.
    result = await ('locks' in navigator ? navigator.locks.request('gastro-outbox', run) : run());
  } finally {
    running = false;
    useSyncing.setState({ syncing: false });
  }
  if (result.sent > 0) onSent(result.sent);
  if (result.retry) timer = setTimeout(() => void syncOutbox(qc, userId, onSent), RETRY_MS);
  else if (again) void syncOutbox(qc, userId, onSent);
}
