'use client';

import {
  type BranchInput,
  type BranchUpdate,
  type BranchView,
  type ClosureInput,
  type ClosureView,
  type OpeningHourView,
  type OpeningHoursInput,
} from '@gastro/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api-client';
import { SESSION_KEY } from './session';

export const branchKeys = {
  all: ['branches'] as const,
  list: () => ['branches', 'list'] as const,
  detail: (id: string) => ['branches', 'detail', id] as const,
  hours: (id: string) => ['branches', 'hours', id] as const,
  closures: (id: string) => ['branches', 'closures', id] as const,
};

export function useBranches() {
  return useQuery({ queryKey: branchKeys.list(), queryFn: () => api<BranchView[]>('/branches') });
}

export function useBranch(id: string) {
  return useQuery({
    queryKey: branchKeys.detail(id),
    queryFn: () => api<BranchView>(`/branches/${id}`),
  });
}

/**
 * Alta o edición. La sesión trae las sucursales del usuario (selector del panel): se vuelve a
 * pedir para que una sucursal nueva o desactivada se refleje sin salir y entrar.
 */
export function useSaveBranch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: (BranchInput | BranchUpdate) & { id?: string }) =>
      id
        ? api<BranchView>(`/branches/${id}`, { method: 'PATCH', body })
        : api<BranchView>('/branches', { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: branchKeys.all });
      void qc.invalidateQueries({ queryKey: SESSION_KEY });
    },
  });
}

export function useOpeningHours(branchId: string) {
  return useQuery({
    queryKey: branchKeys.hours(branchId),
    queryFn: () => api<OpeningHourView[]>(`/branches/${branchId}/opening-hours`),
  });
}

export function useSaveOpeningHours(branchId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: OpeningHoursInput) =>
      api<OpeningHourView[]>(`/branches/${branchId}/opening-hours`, { method: 'PUT', body }),
    onSuccess: (hours) => {
      qc.setQueryData(branchKeys.hours(branchId), hours);
      void qc.invalidateQueries({ queryKey: branchKeys.list() });
      void qc.invalidateQueries({ queryKey: branchKeys.detail(branchId) });
    },
  });
}

export function useClosures(branchId: string) {
  return useQuery({
    queryKey: branchKeys.closures(branchId),
    queryFn: () => api<ClosureView[]>(`/branches/${branchId}/closures`),
  });
}

export function useAddClosure(branchId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ClosureInput) =>
      api<ClosureView>(`/branches/${branchId}/closures`, { method: 'POST', body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: branchKeys.all }),
  });
}

export function useRemoveClosure(branchId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<void>(`/branches/${branchId}/closures/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: branchKeys.all }),
  });
}
