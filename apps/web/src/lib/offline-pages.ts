'use client';

import { type AuthUser, type DiningArea, type PublicMenu, navForRole } from '@gastro/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from './api-client';
import { useOnline } from './connectivity';
import { saveForOffline } from './install';
import { orderKeys } from './orders';

/** Ya pedidas en esta visita: el service worker las renueva solo cada vez que se abren. */
const requested = new Set<string>();

function savePages(pages: string[]) {
  const fresh = pages.filter((p) => !requested.has(p));
  if (fresh.length === 0) return;
  fresh.forEach((p) => requested.add(p));
  saveForOffline(fresh);
}

const canTakeOrders = (user: AuthUser) => user.role !== 'COOK';

/** Deja listas para abrir sin conexión las secciones del rol, la carta y la pantalla actual. */
export function useOfflinePages(
  user: AuthUser | undefined,
  branchId: string | undefined,
  pathname: string,
): void {
  const qc = useQueryClient();
  const online = useOnline();
  const role = user?.role;
  const takesOrders = Boolean(user && canTakeOrders(user));

  useEffect(() => {
    if (!role || !online) return;
    savePages([
      pathname,
      '/login',
      ...navForRole(role).map((r) => r.href),
      ...(role === 'ADMIN' || role === 'CASHIER' ? ['/caja/nuevo'] : []),
    ]);
  }, [role, online, pathname]);

  useEffect(() => {
    if (!takesOrders || !branchId || !online) return;
    void qc.prefetchQuery({
      queryKey: orderKeys.staffMenu(branchId),
      queryFn: () => api<PublicMenu>(`/branches/${branchId}/menu`),
    });
  }, [qc, takesOrders, branchId, online]);
}

/** Primero que el salón termine de cargar: son muchas pantallas. */
const TABLES_DELAY_MS = 5_000;

/** Las mesas se abren cada una en su dirección: se guardan todas las del salón. */
export function useOfflineTables(areas: DiningArea[] | undefined): void {
  const online = useOnline();
  useEffect(() => {
    if (!areas || !online) return;
    const pages = areas.flatMap((a) =>
      a.tables.flatMap((t) => [`/salon/mesa/${t.id}`, `/salon/mesa/${t.id}/nuevo`]),
    );
    const id = setTimeout(() => savePages(pages), TABLES_DELAY_MS);
    return () => clearTimeout(id);
  }, [areas, online]);
}
