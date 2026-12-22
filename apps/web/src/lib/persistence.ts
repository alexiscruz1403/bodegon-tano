import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { type Query, QueryClient } from '@tanstack/react-query';
import { type PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { del, get, set } from 'idb-keyval';
import { NetworkError } from './api-client';

/**
 * Datos operativos guardados en el dispositivo (IndexedDB) para abrir la app sin conexión. Se
 * borran al salir. Los tokens nunca se guardan.
 */

const PERSISTED_KEYS = ['orders', 'floor', 'staff-menu', 'tracking'] as const;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'gastro-queries';
/** Subir cuando cambie la forma de las respuestas: descarta lo guardado por la versión anterior. */
const VERSION = '1';
const READ_TIMEOUT_MS = 2_000;

export function isPersisted(query: Pick<Query, 'queryKey'>): boolean {
  return PERSISTED_KEYS.some((k) => k === query.queryKey[0]);
}

/**
 * Si IndexedDB no está o falla (modo privado, disco lleno), la app sigue sin datos guardados.
 * idb-keyval puede lanzar antes de devolver la promesa: por eso el async.
 */
async function attempt<T>(action: () => Promise<T>): Promise<T | undefined> {
  try {
    return await action();
  } catch {
    return undefined;
  }
}

const storage = {
  getItem: (key: string) =>
    Promise.race([
      attempt(() => get<string>(key)),
      new Promise<undefined>((resolve) => setTimeout(resolve, READ_TIMEOUT_MS)),
    ]),
  setItem: (key: string, value: string) => attempt(() => set(key, value)),
  removeItem: (key: string) => attempt(() => del(key)),
};

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister: createAsyncStoragePersister({
    storage,
    key: STORAGE_KEY,
    throttleTime: 2_000,
  }),
  maxAge: MAX_AGE_MS,
  buster: VERSION,
  dehydrateOptions: {
    shouldDehydrateQuery: (q) => q.state.status === 'success' && isPersisted(q),
    shouldDehydrateMutation: () => false,
  },
};

export function createQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Un corte se reintenta sin perder lo que está en pantalla; al confirmarse, se pausa.
        retry: (count, error) => count < (error instanceof NetworkError ? 5 : 1),
      },
      // Sin conexión fallan en el acto. Por defecto quedarían pausadas y saldrían solas al
      // volver, sin que nadie lo sepa: lo que se puede diferir va por la cola (lib/outbox).
      mutations: { networkMode: 'always' },
    },
  });
  for (const key of PERSISTED_KEYS) client.setQueryDefaults([key], { gcTime: MAX_AGE_MS });
  return client;
}

/** Borra los datos de trabajo de la memoria y del dispositivo. La sesión queda como está. */
export function clearWorkData(client: QueryClient): void {
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
  void storage.removeItem(STORAGE_KEY);
}

/** Hora de lo último que llegó del servidor entre los datos guardados. */
export function lastUpdate(client: QueryClient): number {
  return client
    .getQueryCache()
    .getAll()
    .filter(isPersisted)
    .reduce((max, q) => Math.max(max, q.state.dataUpdatedAt), 0);
}
