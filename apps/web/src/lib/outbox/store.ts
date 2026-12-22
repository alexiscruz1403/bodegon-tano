import { type ItemStatus, type OrderStatus, type PaymentMethod } from '@gastro/shared';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

/**
 * Cola de cambios hechos sin conexión. Vive en localStorage y siempre se lee antes de escribir: así
 * dos pestañas no se pisan los cambios.
 */

export type Change =
  | { kind: 'status'; status: OrderStatus; via: 'orders' | 'kitchen' }
  | { kind: 'item'; itemId: string; status: ItemStatus }
  /** `total`: lo que la persona vio al cobrar. */
  | { kind: 'payment'; method: PaymentMethod; total: string };

export interface OutboxEntry {
  id: string;
  userId: string;
  orderId: string;
  orderNumber: number;
  change: Change;
  createdAt: number;
  /** Errores del servidor seguidos al enviarlo. */
  attempts: number;
  /** La persona eligió "Enviar igual": ya no se frena por antigüedad. */
  confirmed?: boolean;
  /** Por qué no se envió solo. null = pendiente. */
  review: string | null;
  /** Total actual del pedido, si cambió después de cobrarlo. */
  newTotal?: string;
}

const KEY = 'gastro-outbox';
const EMPTY: OutboxEntry[] = [];
const listeners = new Set<() => void>();
let cache: { raw: string | null; entries: OutboxEntry[] } = { raw: null, entries: EMPTY };
/** Sin localStorage (bloqueado o lleno), la cola dura lo que la pestaña. */
let memory: OutboxEntry[] | null = null;

function read(): OutboxEntry[] {
  if (memory) return memory;
  let raw: string | null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw !== cache.raw) {
    let entries = EMPTY;
    try {
      const parsed: unknown = JSON.parse(raw ?? '[]');
      if (Array.isArray(parsed)) entries = parsed as OutboxEntry[];
    } catch {
      // Ilegible: se empieza de nuevo.
    }
    cache = { raw, entries };
  }
  return cache.entries;
}

function update(fn: (entries: OutboxEntry[]) => OutboxEntry[]) {
  const next = fn(read());
  try {
    if (next.length > 0) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
    memory = null;
  } catch {
    memory = next;
  }
  listeners.forEach((l) => l());
}

export const outbox = {
  add(entry: Pick<OutboxEntry, 'userId' | 'orderId' | 'orderNumber' | 'change'>) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    update((all) => [...all, { ...entry, id, createdAt: Date.now(), attempts: 0, review: null }]);
  },
  /** Próximo cambio a enviar, en el orden en que se hicieron. */
  next: (userId: string) => read().find((e) => e.userId === userId && !e.review),
  hasPending: (userId: string, orderId: string) =>
    read().some((e) => e.userId === userId && e.orderId === orderId && !e.review),
  remove: (id: string) => update((all) => all.filter((e) => e.id !== id)),
  failed: (id: string) =>
    update((all) => all.map((e) => (e.id === id ? { ...e, attempts: e.attempts + 1 } : e))),
  /** Frena el cambio y los siguientes del mismo pedido, que dependen de él. */
  review(entry: OutboxEntry, reason: string, newTotal?: string) {
    update((all) => {
      const from = all.findIndex((e) => e.id === entry.id);
      return all.map((e, i) =>
        i < from || e.userId !== entry.userId || e.orderId !== entry.orderId || e.review
          ? e
          : { ...e, review: reason, ...(e.id === entry.id ? { newTotal } : {}) },
      );
    });
  },
  /** "Enviar igual": vuelven a la cola. Un cobro pasa a ser por el total que se mostró. */
  confirm(userId: string, orderId: string) {
    update((all) =>
      all.map((e) => {
        if (e.userId !== userId || e.orderId !== orderId || !e.review) return e;
        const change =
          e.change.kind === 'payment' && e.newTotal ? { ...e.change, total: e.newTotal } : e.change;
        return { ...e, change, review: null, newTotal: undefined, confirmed: true, attempts: 0 };
      }),
    );
  },
  discard(userId: string, orderId: string) {
    update((all) => all.filter((e) => e.userId !== userId || e.orderId !== orderId || !e.review));
  },
};

function subscribe(listener: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) listener();
  };
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Cambios en cola de un usuario: los pendientes y los que esperan una decisión. */
export function useOutbox(userId: string | undefined) {
  const all = useSyncExternalStore(subscribe, read, () => EMPTY);
  return useMemo(() => {
    const mine = all.filter((e) => e.userId === userId);
    return { pending: mine.filter((e) => !e.review), review: mine.filter((e) => e.review) };
  }, [all, userId]);
}

/** `select` de React Query que muestra los datos del servidor con los cambios en cola encima. */
export function useWithPending<T>(
  userId: string | undefined,
  apply: (data: T, pending: readonly OutboxEntry[]) => T,
): (data: T) => T {
  const { pending } = useOutbox(userId);
  return useCallback(
    (data: T) => (pending.length > 0 ? apply(data, pending) : data),
    [pending, apply],
  );
}
