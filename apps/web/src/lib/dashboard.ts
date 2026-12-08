'use client';

import { type DashboardSummary } from '@gastro/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from './api-client';

/**
 * Mini dashboard del admin. La key cuelga de ['orders'] para que cada evento de pedido del
 * socket (useStaffRealtime) lo refresque solo. Sin fecha, la API toma hoy.
 */
export const dashboardKey = (branchId: string, date: string | undefined) =>
  ['orders', 'dashboard', branchId, date ?? 'today'] as const;

export function useDashboard(branchId: string | undefined, date: string | undefined) {
  return useQuery({
    queryKey: dashboardKey(branchId ?? '-', date),
    queryFn: () =>
      api<DashboardSummary>(
        `/branches/${branchId}/dashboard${date ? `?date=${encodeURIComponent(date)}` : ''}`,
      ),
    enabled: Boolean(branchId),
    placeholderData: keepPreviousData,
  });
}

/** Fecha local `YYYY-MM-DD`, `daysAgo` días atrás. */
export function localDate(daysAgo = 0, now = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}
