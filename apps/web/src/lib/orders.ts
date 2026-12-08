'use client';

import {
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
import { api } from './api-client';
import { type ChannelKind, useRealtimeStatus } from './realtime';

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
  return useQuery({
    queryKey: orderKeys.list(branchId ?? '-', query),
    queryFn: () => api<Paginated<OrderSummary>>(`/branches/${branchId}/orders${toSearch(query)}`),
    enabled: Boolean(branchId),
    placeholderData: keepPreviousData,
    refetchInterval,
  });
}

export function useOrder(id: string | null | undefined, { live = false } = {}) {
  const refetchInterval = useFallbackInterval('staff', OPS_REFRESH_MS, live);
  return useQuery({
    queryKey: orderKeys.detail(id ?? '-'),
    queryFn: () => api<OrderDetail>(`/orders/${id}`),
    enabled: Boolean(id),
    refetchInterval,
  });
}

// ── Cocina ───────────────────────────────────────────────────────────────

export function useKitchenOrders(branchId: string | undefined) {
  const refetchInterval = useFallbackInterval('staff', OPS_REFRESH_MS);
  return useQuery({
    queryKey: orderKeys.kitchen(branchId ?? '-'),
    queryFn: () => api<KitchenOrder[]>(`/branches/${branchId}/kitchen/orders`),
    enabled: Boolean(branchId),
    refetchInterval,
    // El reloj de cada ticket se calcula desde la hora en que llegó la respuesta.
    staleTime: 0,
  });
}

export function useKitchenStatus(branchId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'PREPARING' | 'READY' }) =>
      api<OrderDetail>(`/kitchen/orders/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: (order) => {
      qc.setQueryData(orderKeys.detail(order.id), order);
      // Respuesta optimista local: el ticket cambia o se va sin esperar el evento del socket.
      qc.setQueryData<KitchenOrder[]>(orderKeys.kitchen(branchId ?? '-'), (prev) =>
        prev
          ?.filter((o) => o.id !== order.id || order.status === 'PREPARING')
          .map((o) =>
            o.id === order.id ? { ...o, status: 'PREPARING', preparingAt: order.preparingAt } : o,
          ),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: orderKeys.all }),
  });
}

/** Estado de un ítem en cocina. Si todos quedan listos, el pedido pasa a Listo y sale del tablero. */
export function useItemStatus(branchId: string | undefined) {
  const qc = useQueryClient();
  const key = orderKeys.kitchen(branchId ?? '-');
  return useMutation({
    mutationFn: ({ itemId, status }: { orderId: string; itemId: string; status: ItemStatus }) =>
      api<OrderDetail>(`/kitchen/order-items/${itemId}/status`, {
        method: 'PATCH',
        body: { status },
      }),
    onMutate: async ({ orderId, itemId, status }) => {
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
    onSuccess: (order) => {
      qc.setQueryData(orderKeys.detail(order.id), order);
      qc.setQueryData<KitchenOrder[]>(key, (prev) =>
        prev
          ?.filter((o) => o.id !== order.id || order.status !== 'READY')
          .map((o) =>
            o.id === order.id && order.status === 'PREPARING'
              ? { ...o, status: 'PREPARING', preparingAt: order.preparingAt }
              : o,
          ),
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: orderKeys.all }),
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
function useOrderMutation<TVars>(fn: (vars: TVars) => Promise<OrderDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (order) => qc.setQueryData(orderKeys.detail(order.id), order),
    // El plano también: los puntos de cada mesa y el total dependen de los pedidos.
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['orders', 'list'] }),
        qc.invalidateQueries({ queryKey: ['floor'] }),
      ]),
  });
}

export function useChangeStatus() {
  return useOrderMutation(({ id, status }: { id: string; status: OrderStatus }) =>
    api<OrderDetail>(`/orders/${id}/status`, { method: 'PATCH', body: { status } }),
  );
}

export function useCancelOrder() {
  return useOrderMutation(({ id, reason }: { id: string; reason: string }) =>
    api<OrderDetail>(`/orders/${id}/cancel`, { method: 'POST', body: { reason } }),
  );
}

export function useRegisterPayment() {
  return useOrderMutation(({ id, method }: { id: string; method: PaymentMethod }) =>
    api<OrderDetail>(`/orders/${id}/payment`, { method: 'POST', body: { method } }),
  );
}

export function useUpdateItems() {
  return useOrderMutation(({ id, items }: { id: string; items: OrderItemInput[] }) =>
    api<OrderDetail>(`/orders/${id}/items`, { method: 'PATCH', body: { items } }),
  );
}

export function useCreateStaffOrder(branchId: string | undefined) {
  return useOrderMutation((input: StaffOrderInput) =>
    api<OrderDetail>(`/branches/${branchId}/orders`, { method: 'POST', body: input }),
  );
}

// ── Cliente (sin login) ──────────────────────────────────────────────────

export function usePlaceOrder() {
  return useMutation({
    mutationFn: (input: PublicOrderInput) =>
      api<CreatedPublicOrder>('/public/orders', { method: 'POST', body: input, auth: false }),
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
      !(error instanceof Error && 'status' in error && error.status === 404) && count < 2,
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
