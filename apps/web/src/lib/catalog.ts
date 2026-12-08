'use client';

import {
  type AvailabilityInput,
  type Category,
  type CategoryInput,
  type CategoryUpdate,
  type ModifierGroup,
  type ModifierGroupInput,
  type ModifierGroupUpdate,
  type ModifierOptionUpdate,
  type Product,
  type ProductInput,
  type ProductSummary,
  type ProductUpdate,
  type RestaurantSettings,
  type RestaurantUpdate,
} from '@gastro/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api-client';

/** Query keys del catálogo. Toda mutación invalida la raíz: el catálogo es chico. */
export const catalogKeys = {
  all: ['catalog'] as const,
  categories: () => [...catalogKeys.all, 'categories'] as const,
  products: () => [...catalogKeys.all, 'products'] as const,
  product: (id: string) => [...catalogKeys.all, 'product', id] as const,
  groups: () => [...catalogKeys.all, 'groups'] as const,
  group: (id: string) => [...catalogKeys.all, 'group', id] as const,
  restaurant: () => ['restaurant'] as const,
};

export function useCategories() {
  return useQuery({
    queryKey: catalogKeys.categories(),
    queryFn: () => api<Category[]>('/categories'),
  });
}

/** Con `branchId`, `isAvailable` es el efectivo en esa sucursal. */
export function useProducts(branchId?: string) {
  return useQuery({
    queryKey: [...catalogKeys.products(), branchId ?? 'global'],
    queryFn: () => api<ProductSummary[]>(branchId ? `/products?branchId=${branchId}` : '/products'),
  });
}

export function useProduct(id: string | undefined) {
  return useQuery({
    queryKey: catalogKeys.product(id ?? 'nuevo'),
    queryFn: () => api<Product>(`/products/${id}`),
    enabled: Boolean(id),
  });
}

export function useModifierGroups() {
  return useQuery({
    queryKey: catalogKeys.groups(),
    queryFn: () => api<ModifierGroup[]>('/modifier-groups'),
  });
}

export function useModifierGroup(id: string | undefined) {
  return useQuery({
    queryKey: catalogKeys.group(id ?? 'nuevo'),
    queryFn: () => api<ModifierGroup>(`/modifier-groups/${id}`),
    enabled: Boolean(id),
  });
}

export function useRestaurant() {
  return useQuery({
    queryKey: catalogKeys.restaurant(),
    queryFn: () => api<RestaurantSettings>('/restaurant'),
  });
}

function useCatalogMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => qc.invalidateQueries({ queryKey: catalogKeys.all }),
  });
}

export function useSaveCategory() {
  return useCatalogMutation(
    ({ id, ...body }: (CategoryInput | CategoryUpdate) & { id?: string }) =>
      id
        ? api<Category>(`/categories/${id}`, { method: 'PATCH', body })
        : api<Category>('/categories', { method: 'POST', body }),
  );
}

export function useDeleteCategory() {
  return useCatalogMutation((id: string) => api<void>(`/categories/${id}`, { method: 'DELETE' }));
}

/** Reordena con actualización optimista para que la lista no salte al soltar. */
export function useReorderCategories() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) =>
      api<Category[]>('/categories/order', { method: 'PUT', body: { ids } }),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: catalogKeys.categories() });
      const previous = qc.getQueryData<Category[]>(catalogKeys.categories());
      if (previous) {
        const byId = new Map(previous.map((c) => [c.id, c]));
        qc.setQueryData(
          catalogKeys.categories(),
          ids.flatMap((id, sortOrder) => {
            const c = byId.get(id);
            return c ? [{ ...c, sortOrder }] : [];
          }),
        );
      }
      return { previous };
    },
    onError: (_e, _ids, context) => {
      if (context?.previous) qc.setQueryData(catalogKeys.categories(), context.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: catalogKeys.all }),
  });
}

export function useSaveProduct() {
  return useCatalogMutation(({ id, ...body }: (ProductInput | ProductUpdate) & { id?: string }) =>
    id
      ? api<Product>(`/products/${id}`, { method: 'PATCH', body })
      : api<Product>('/products', { method: 'POST', body }),
  );
}

export function useDeleteProduct() {
  return useCatalogMutation((id: string) => api<void>(`/products/${id}`, { method: 'DELETE' }));
}

/** Interruptor de disponibilidad: optimista, sin confirmación. */
export function useProductAvailability() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: AvailabilityInput & { id: string }) =>
      api<Product>(`/products/${id}/availability`, { method: 'PATCH', body }),
    onMutate: async ({ id, isAvailable, branchId }) => {
      const key = [...catalogKeys.products(), branchId ?? 'global'];
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<ProductSummary[]>(key);
      qc.setQueryData<ProductSummary[]>(key, (list) =>
        list?.map((p) => (p.id === id ? { ...p, isAvailable } : p)),
      );
      return { previous, key };
    },
    onError: (_e, _v, context) => {
      if (context?.previous) qc.setQueryData(context.key, context.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: catalogKeys.all }),
  });
}

export function useSaveModifierGroup() {
  return useCatalogMutation(
    ({ id, ...body }: (ModifierGroupInput | ModifierGroupUpdate) & { id?: string }) =>
      id
        ? api<ModifierGroup>(`/modifier-groups/${id}`, { method: 'PATCH', body })
        : api<ModifierGroup>('/modifier-groups', { method: 'POST', body }),
  );
}

export function useDeleteModifierGroup() {
  return useCatalogMutation((id: string) =>
    api<void>(`/modifier-groups/${id}`, { method: 'DELETE' }),
  );
}

export function useOptionAvailability() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isAvailable }: ModifierOptionUpdate & { id: string }) =>
      api<ModifierGroup>(`/modifier-options/${id}`, { method: 'PATCH', body: { isAvailable } }),
    onMutate: async ({ id, isAvailable }) => {
      await qc.cancelQueries({ queryKey: catalogKeys.groups() });
      const previous = qc.getQueryData<ModifierGroup[]>(catalogKeys.groups());
      qc.setQueryData<ModifierGroup[]>(catalogKeys.groups(), (list) =>
        list?.map((g) => ({
          ...g,
          options: g.options.map((o) =>
            o.id === id ? { ...o, isAvailable: Boolean(isAvailable) } : o,
          ),
        })),
      );
      return { previous };
    },
    onError: (_e, _v, context) => {
      if (context?.previous) qc.setQueryData(catalogKeys.groups(), context.previous);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: catalogKeys.groups() }),
  });
}

export function useUpdateRestaurant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RestaurantUpdate) =>
      api<RestaurantSettings>('/restaurant', { method: 'PATCH', body }),
    onSuccess: (data) => qc.setQueryData(catalogKeys.restaurant(), data),
  });
}
