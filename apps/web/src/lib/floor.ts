'use client';

import {
  type AreaInput,
  type AreaUpdate,
  type DiningArea,
  type DiningTable,
  type LayoutInput,
  type OpenSessionInput,
  type PaymentMethod,
  type StaffRef,
  type TableSessionDetail,
  type TableStatusInput,
  type TransferInput,
} from '@gastro/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api-client';
import { OPS_REFRESH_MS, useFallbackInterval } from './orders';
import { applyToSession } from './outbox/overlay';
import { useWithPending } from './outbox/store';
import { useCurrentUser } from './session';

/** Todo lo del salón cuelga de `['floor']`: los eventos del socket lo invalidan entero. */
export const floorKeys = {
  all: ['floor'] as const,
  areas: (branchId: string, includeInactive = false) =>
    ['floor', 'areas', branchId, includeInactive] as const,
  session: (tableId: string) => ['floor', 'session', tableId] as const,
  waiters: (branchId: string) => ['floor', 'waiters', branchId] as const,
};

/** Plano de la sucursal. `live` activa el respaldo por intervalo mientras no hay socket. */
export function useAreas(
  branchId: string | undefined,
  opts: { includeInactive?: boolean; live?: boolean } = {},
) {
  const refetchInterval = useFallbackInterval('staff', OPS_REFRESH_MS, opts.live ?? false);
  const suffix = opts.includeInactive ? '?includeInactive=true' : '';
  return useQuery({
    queryKey: floorKeys.areas(branchId ?? '-', opts.includeInactive),
    queryFn: () => api<DiningArea[]>(`/branches/${branchId}/areas${suffix}`),
    enabled: Boolean(branchId),
    refetchInterval,
  });
}

/** Sesión abierta de la mesa. `null` si la mesa no está abierta. */
export function useCurrentSession(tableId: string | undefined, enabled = true) {
  const refetchInterval = useFallbackInterval('staff', OPS_REFRESH_MS, enabled);
  const select = useWithPending(useCurrentUser()?.id, applyToSession);
  return useQuery({
    select,
    queryKey: floorKeys.session(tableId ?? '-'),
    queryFn: async () => {
      try {
        return await api<TableSessionDetail>(`/tables/${tableId}/sessions/current`);
      } catch (error) {
        if ((error as { status?: number }).status === 404) return null;
        throw error;
      }
    },
    enabled: Boolean(tableId) && enabled,
    refetchInterval,
  });
}

export function useWaiters(branchId: string | undefined) {
  return useQuery({
    queryKey: floorKeys.waiters(branchId ?? '-'),
    queryFn: () => api<StaffRef[]>(`/branches/${branchId}/waiters`),
    enabled: Boolean(branchId),
    staleTime: 5 * 60_000,
  });
}

/** Las mutaciones del salón refrescan el plano y los pedidos (el total de la mesa depende de ambos). */
function useFloorMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: floorKeys.all }),
        qc.invalidateQueries({ queryKey: ['orders'] }),
      ]);
    },
  });
}

// ── Salones y plano ─────────────────────────────────────────────────────

export function useCreateArea(branchId: string) {
  return useFloorMutation((body: AreaInput) =>
    api<DiningArea>(`/branches/${branchId}/areas`, { method: 'POST', body }),
  );
}

export function useUpdateArea() {
  return useFloorMutation(({ id, ...body }: AreaUpdate & { id: string }) =>
    api<DiningArea>(`/areas/${id}`, { method: 'PATCH', body }),
  );
}

export function useSaveLayout(areaId: string) {
  return useFloorMutation((body: LayoutInput) =>
    api<DiningArea>(`/areas/${areaId}/layout`, { method: 'PUT', body }),
  );
}

export function useRegenerateQr() {
  return useFloorMutation((id: string) =>
    api<DiningTable>(`/tables/${id}/qr/regenerate`, { method: 'POST' }),
  );
}

// ── Operación del salón ─────────────────────────────────────────────────

export function useSetTableStatus() {
  return useFloorMutation(({ tableId, ...body }: TableStatusInput & { tableId: string }) =>
    api<DiningTable>(`/tables/${tableId}/status`, { method: 'PATCH', body }),
  );
}

export function useAssignWaiter() {
  return useFloorMutation(({ tableId, waiterId }: { tableId: string; waiterId: string | null }) =>
    api<DiningTable>(`/tables/${tableId}/waiter`, { method: 'PATCH', body: { waiterId } }),
  );
}

export function useOpenSession() {
  return useFloorMutation(({ tableId, ...body }: OpenSessionInput & { tableId: string }) =>
    api<TableSessionDetail>(`/tables/${tableId}/sessions`, { method: 'POST', body }),
  );
}

export function useCloseSession() {
  return useFloorMutation(
    ({ tableId, paymentMethod }: { tableId: string; paymentMethod?: PaymentMethod }) =>
      api<void>(`/tables/${tableId}/sessions/current/close`, {
        method: 'POST',
        body: paymentMethod ? { paymentMethod } : {},
      }),
  );
}

export function useTransfer() {
  return useFloorMutation(({ tableId, ...body }: TransferInput & { tableId: string }) =>
    api<TableSessionDetail>(`/tables/${tableId}/transfer`, { method: 'POST', body }),
  );
}
