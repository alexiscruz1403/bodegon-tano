'use client';

import {
  type CreatedUser,
  type PasswordResetResult,
  type UserCreateInput,
  type UserListQuery,
  type UserUpdateInput,
  type UserView,
} from '@gastro/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api-client';

export const userKeys = {
  all: ['users'] as const,
  list: (query: UserListQuery) => ['users', 'list', query] as const,
};

export function useUsers(query: UserListQuery) {
  const params = new URLSearchParams(
    Object.entries(query).filter((e): e is [string, string] => Boolean(e[1])),
  );
  const qs = params.size > 0 ? `?${params}` : '';
  return useQuery({
    queryKey: userKeys.list(query),
    queryFn: () => api<UserView[]>(`/users${qs}`),
  });
}

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UserCreateInput) => api<CreatedUser>('/users', { method: 'POST', body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: userKeys.all }),
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: UserUpdateInput & { id: string }) =>
      api<UserView>(`/users/${id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: userKeys.all });
      // Desactivar un mozo libera sus mesas.
      void qc.invalidateQueries({ queryKey: ['floor'] });
    },
  });
}

export function useResetPassword() {
  return useMutation({
    mutationFn: (id: string) =>
      api<PasswordResetResult>(`/users/${id}/reset-password`, { method: 'POST' }),
  });
}
