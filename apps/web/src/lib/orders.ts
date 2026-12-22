'use client';

import {
  type AuthUser,
  type CreatedPublicOrder,
  type ItemStatus,
  type KitchenOrder,
  type OrderDetail,
  type OrderItemInput,
  type OrderListQuery,
  type OrderStatus,
  type OrderSummary,
  type PaymentMethod,
  type Paginated,
  type PickupBoardScreen,
  type PickupInput,
  type PublicMenu,
  type PublicOrder,
  type PublicOrderInput,
  type StaffOrderInput,
} from '@gastro/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { NetworkError, api } from './api-client';
import { isOnline, useOnline } from './connectivity';
import { applyToDetail, applyToKitchen, applyToList } from './outbox/overlay';
import { type Change, outbox, useOutbox, useWithPending } from './outbox/store';
import { sendChange, storeOrder } from './outbox/sync';
import { type ChannelKind, useRealtimeStatus } from './realtime';
import { SESSION_KEY, useCurrentUser } from './session';

/**
 * Pedidos. Las vistas operativas se actualizan por socket (ver `useStaffRealtime`); si el socket
 * se cae, vuelven a refrescarse solas cada pocos segundos hasta que reconecta.
 */
export const OPS_REFRESH_MS = 10_000;
export const TRACKING_REFRESH_MS = 5_000;

/** Intervalo de respaldo: solo mientras no hay socket. */
export function useFallbackInterval(kind: ChannelKind, ms: number, live = true): number | false {
  const { connected } = useRealtimeStatus(kind);
  return live && !connected ? ms : false;
}

export const orderKeys = {
  all: ['orders'] as const,
  list: (branchId: string, query: OrderListQuery) => ['orders', 'list', branchId, query] as const,
  detail: (id: string) => ['orders', 'detail', id] as const,
  kitchen: (branchId: string) => ['orders', 'kitchen', branchId] as const,
  tracking: (token: string) => ['tracking', token] as const,
  pickupBoard: (restaurant: string, branch: string) =>
    ['pickup-board', restaurant, branch] as const,
  staffMenu: (branchId: string) => ['staff-menu', branchId] as const,
};

function toSearch(query: OrderListQuery): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export function useBranchOrders(
  branchId: string | undefined,
  query: OrderListQuery,
  { live = false }: { live?: boolean } = {},
) {
  const refetchInterval = useFallbackInterval('staff', OPS_REFRESH_MS, live);
  const select = useWithPending(useCurrentUser()?.id, applyToList);
  return useQuery({
    select,
    queryKey: orderKeys.list(branchId ?? '-', query),
    queryFn: () => api<Paginated<OrderSummary>>(`/branches/${branchId}/orders${toSearch(query)}`),
    enabled: Boolean(branchId),
    placeholderData: keepPreviousData,
    refetchInterval,
  });
}

export function useOrder(id: string | null | undefined, { live = false } = {}) {
  const refetchInterval = useFallbackInterval('staff', OPS_REFRESH_MS, live);
  const select = useWithPending(useCurrentUser()?.id, applyToDetail);
  return useQuery({
    select,
    queryKey: orderKeys.detail(id ?? '-'),
    queryFn: () => api<OrderDetail>(`/orders/${id}`),
    enabled: Boolean(id),
    refetchInterval,
  });
}

/** De a uno por segundo: la API limita los pedidos por minuto de todo el local. */
const SAVE_DETAIL_EVERY_MS = 1_000;

/**
 * Guarda el detalle de los pedidos abiertos, para poder cobrarlos o entregarlos sin conexión aunque
 * nadie los haya abierto. Vuelve a pedir solo los que cambiaron.
 */
export function useSavedDetails(orders: readonly OrderSummary[]): void {
  const qc = useQueryClient();
  const online = useOnline();
  const { pending } = useOutbox(useCurrentUser()?.id);
  const enabled = online && pending.length === 0;
  useEffect(() => {
    if (!enabled) return;
    const isSaved = (o: OrderSummary) => {
      const saved = qc.getQueryData<OrderDetail>(orderKeys.detail(o.id));
      return (
        saved?.status === o.status &&
        saved.paymentStatus === o.paymentStatus &&
        saved.total === o.total
      );
    };
    const queue = [...orders];
    const id = setInterval(() => {
      let next = queue.shift();
      while (next && isSaved(next)) next = queue.shift();
      if (!next) {
        clearInterval(id);
        return;
      }
      const { id: orderId } = next;
      void qc.prefetchQuery({
        queryKey: orderKeys.detail(orderId),
        queryFn: () => api<OrderDetail>(`/orders/${orderId}`),
        staleTime: 0,
      });
    }, SAVE_DETAIL_EVERY_MS);
    return () => clearInterval(id);
  }, [qc, orders, enabled]);
}

// ── Cocina ───────────────────────────────────────────────────────────────

export function useKitchenOrders(branchId: string | undefined) {
  const refetchInterval = useFallbackInterval('staff', OPS_REFRESH_MS);
  const select = useWithPending(useCurrentUser()?.id, applyToKitchen);
  return useQuery({
    select,
    queryKey: orderKeys.kitchen(branchId ?? '-'),
    queryFn: () => api<KitchenOrder[]>(`/branches/${branchId}/kitchen/orders`),
    enabled: Boolean(branchId),
    refetchInterval,
    // El reloj de cada ticket se calcula desde la hora en que llegó la respuesta.
    staleTime: 0,
  });
}

/** Cambios que pueden esperar sin conexión: van a la cola si no se llega al servidor. */
interface QueueableOrder {
  id: string;
  orderNumber: number;
}

/**
 * Envía un cambio o lo deja en la cola. Con otros cambios de ese pedido en cola también espera, para
 * no adelantarse. Devuelve el pedido, o null si quedó guardado para después.
 */
function useSendOrQueue() {
  const qc = useQueryClient();
  return async (order: QueueableOrder, change: Change): Promise<OrderDetail | null> => {
    const userId = qc.getQueryData<AuthUser | null>(SESSION_KEY)?.id;
    if (!userId) return sendChange(order.id, change);
    if (isOnline() && !outbox.hasPending(userId, order.id)) {
      try {
        return await sendChange(order.id, change);
      } catch (error) {
        // Si llegó igual, la sincronización lo encuentra hecho y no lo repite.
        if (!(error instanceof NetworkError)) throw error;
      }
    }
    outbox.add({ userId, orderId: order.id, orderNumber: order.orderNumber, change });
    return null;
  };
}

export function useKitchenStatus() {
  const qc = useQueryClient();
  const send = useSendOrQueue();
  return useMutation({
    mutationFn: ({ status, ...order }: QueueableOrder & { status: 'PREPARING' | 'READY' }) =>
      send(order, { kind: 'status', status, via: 'kitchen' }),
    // El ticket cambia o se va sin esperar el evento del socket.
    onSuccess: (order) => {
      if (order) storeOrder(qc, order);
    },
    onSettled: (order) => {
      if (order !== null) return qc.invalidateQueries({ queryKey: orderKeys.all });
    },
  });
}

/** Estado de un ítem en cocina. Si todos quedan listos, el pedido pasa a Listo y sale del tablero. */
export function useItemStatus(branchId: string | undefined) {
  const qc = useQueryClient();
  const send = useSendOrQueue();
  const key = orderKeys.kitchen(branchId ?? '-');
  return useMutation({
    mutationFn: ({
      orderId,
      orderNumber,
      itemId,
      status,
    }: {
      orderId: string;
      orderNumber: number;
      itemId: string;
      status: ItemStatus;
    }) => send({ id: orderId, orderNumber }, { kind: 'item', itemId, status }),
    onMutate: async ({ orderId, itemId, status }) => {
      // Sin conexión lo muestra la cola, encima de los datos del servidor.
      if (!isOnline()) return {};
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<KitchenOrder[]>(key);
      qc.setQueryData<KitchenOrder[]>(key, (prev) =>
        prev?.map((o) =>
          o.id === orderId
            ? { ...o, items: o.items.map((i) => (i.id === itemId ? { ...i, status } : i)) }
            : o,
        ),
      );
      return { previous };
    },
    onError: (_e, _v, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
    onSuccess: (order, _v, context) => {
      if (order) storeOrder(qc, order);
      else if (context?.previous) qc.setQueryData(key, context.previous);
    },
    onSettled: (order) => {
      if (order !== null) return qc.invalidateQueries({ queryKey: orderKeys.all });
    },
  });
}

// ── Entrega por número + código ──────────────────────────────────────────

export function useFindPickup(branchId: string | undefined) {
  return useMutation({
    mutationFn: ({ orderNumber, pickupCode }: PickupInput) =>
      api<OrderDetail>(
        `/branches/${branchId}/orders/pickup?${new URLSearchParams({
          orderNumber: String(orderNumber),
          pickupCode,
        }).toString()}`,
      ),
  });
}

export function useDeliverPickup(branchId: string | undefined) {
  return useOrderMutation((input: PickupInput) =>
    api<OrderDetail>(`/branches/${branchId}/orders/pickup`, { method: 'POST', body: input }),
  );
}

/** Carta completa de la sucursal, con lo no disponible, para el mostrador y las modificaciones. */
export function useStaffMenu(branchId: string | undefined) {
  return useQuery({
    queryKey: orderKeys.staffMenu(branchId ?? '-'),
    queryFn: () => api<PublicMenu>(`/branches/${branchId}/menu`),
    enabled: Boolean(branchId),
  });
}

/** Toda mutación de pedidos deja el detalle actualizado y refresca las listas. */
function useOrderMutation<TVars, TResult extends OrderDetail | null>(
  fn: (vars: TVars) => Promise<TResult>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (order) => {
      if (order) storeOrder(qc, order);
    },
    // El plano también: los puntos de cada mesa y el total dependen de los pedidos.
    onSettled: async (order) => {
      if (order === null) return;
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['orders', 'list'] }),
        qc.invalidateQueries({ queryKey: ['floor'] }),
      ]);
    },
  });
}

export function useChangeStatus() {
  const send = useSendOrQueue();
  return useOrderMutation(({ status, ...order }: QueueableOrder & { status: OrderStatus }) =>
    send(order, { kind: 'status', status, via: 'orders' }),
  );
}

export function useCancelOrder() {
  return useOrderMutation(({ id, reason }: { id: string; reason: string }) =>
    api<OrderDetail>(`/orders/${id}/cancel`, { method: 'POST', body: { reason } }),
  );
}

export function useRegisterPayment() {
  const send = useSendOrQueue();
  return useOrderMutation(
    ({ method, total, ...order }: QueueableOrder & { method: PaymentMethod; total: string }) =>
      send(order, { kind: 'payment', method, total }),
  );
}

export function useUpdateItems() {
  return useOrderMutation(({ id, items }: { id: string; items: OrderItemInput[] }) =>
    api<OrderDetail>(`/orders/${id}/items`, { method: 'PATCH', body: { items } }),
  );
}

/** Si se corta al crear un pedido no se sabe si entró: reintentar a ciegas podría duplicarlo. */
async function creating<T>(request: Promise<T>, message: string): Promise<T> {
  try {
    return await request;
  } catch (error) {
    throw error instanceof NetworkError ? new NetworkError(message) : error;
  }
}

export function useCreateStaffOrder(branchId: string | undefined) {
  return useOrderMutation((input: StaffOrderInput) =>
    creating(
      api<OrderDetail>(`/branches/${branchId}/orders`, { method: 'POST', body: input }),
      'Se cortó la conexión al enviar. Fijate en la lista si el pedido entró antes de mandarlo de nuevo.',
    ),
  );
}

// ── Cliente (sin login) ──────────────────────────────────────────────────

export function usePlaceOrder() {
  return useMutation({
    mutationFn: (input: PublicOrderInput) =>
      creating(
        api<CreatedPublicOrder>('/public/orders', { method: 'POST', body: input, auth: false }),
        'Se cortó la conexión al enviar. Preguntá en el local si el pedido entró antes de mandarlo de nuevo.',
      ),
  });
}

export function useTracking(token: string) {
  const fallback = useFallbackInterval('public', TRACKING_REFRESH_MS);
  return useQuery({
    queryKey: orderKeys.tracking(token),
    queryFn: () => api<PublicOrder>(`/public/orders/${token}`, { auth: false }),
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return status === 'DELIVERED' || status === 'CANCELLED' ? false : fallback;
    },
    retry: (count, error) =>
      !(error instanceof Error && 'status' in error && error.status === 404) &&
      count < (error instanceof NetworkError ? 5 : 2),
  });
}

export function useCancelTracking(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<PublicOrder>(`/public/orders/${token}/cancel`, { method: 'POST', auth: false }),
    onSuccess: (order) => qc.setQueryData(orderKeys.tracking(token), order),
  });
}

/** Pantalla de retiro (TV). Arranca con lo que trajo el servidor y se actualiza por socket. */
export function usePickupBoard(restaurant: string, branch: string, initial: PickupBoardScreen) {
  const refetchInterval = useFallbackInterval('public', OPS_REFRESH_MS);
  return useQuery({
    queryKey: orderKeys.pickupBoard(restaurant, branch),
    queryFn: () =>
      api<PickupBoardScreen>(`/public/restaurants/${restaurant}/branches/${branch}/pickup-board`, {
        auth: false,
      }),
    initialData: initial,
    refetchInterval,
  });
}
