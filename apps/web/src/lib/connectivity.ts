import { onlineManager } from '@tanstack/react-query';
import { create } from 'zustand';

/**
 * Hay conexión con el servidor o no. `navigator.onLine` solo sabe si hay red, no si se llega a la
 * API: además del evento del navegador, un pedido que falla dispara una consulta a `/health`, que
 * es la que decide. Mientras no hay conexión se reintenta solo.
 */

const HEALTH_URL = '/api/v1/health';
const PING_TIMEOUT_MS = 5_000;
export const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000];

interface ConnectivityState {
  online: boolean;
}

export const useConnectivity = create<ConnectivityState>(() => ({ online: true }));

export const isOnline = () => useConnectivity.getState().online;
export const useOnline = () => useConnectivity((s) => s.online);

let checking: Promise<boolean> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let attempt = 0;

async function ping(): Promise<boolean> {
  try {
    const res = await fetch(HEALTH_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function setOnline(online: boolean) {
  if (isOnline() !== online) useConnectivity.setState({ online });
}

function schedule() {
  if (timer) clearTimeout(timer);
  const delay = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
  attempt++;
  timer = setTimeout(() => void checkConnection(), delay);
}

/** Consulta si se llega al servidor y actualiza el estado. Deduplica llamadas concurrentes. */
export function checkConnection(): Promise<boolean> {
  checking ??= ping()
    .then((ok) => {
      if (ok) {
        attempt = 0;
        if (timer) clearTimeout(timer);
        timer = null;
      } else {
        schedule();
      }
      setOnline(ok);
      return ok;
    })
    .finally(() => {
      checking = null;
    });
  return checking;
}

/** Escucha al navegador y le pasa el estado a React Query, que pausa y retoma las consultas. */
export function startConnectivity(): () => void {
  const onOffline = () => {
    attempt = 0;
    setOnline(false);
    schedule();
  };
  const onOnline = () => {
    attempt = 0;
    void checkConnection();
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible' && !isOnline()) onOnline();
  };
  onlineManager.setEventListener((notify) => useConnectivity.subscribe((s) => notify(s.online)));
  window.addEventListener('offline', onOffline);
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);
  if (!navigator.onLine) onOffline();
  return () => {
    window.removeEventListener('offline', onOffline);
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
    if (timer) clearTimeout(timer);
    timer = null;
  };
}
