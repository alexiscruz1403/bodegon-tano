'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';

/**
 * Pantalla de cocina como app (etapa 6): pantalla completa, pantalla siempre encendida y
 * service worker. Todo degrada en silencio donde el navegador no lo soporta.
 */

function subscribeFullscreen(onChange: () => void) {
  document.addEventListener('fullscreenchange', onChange);
  return () => document.removeEventListener('fullscreenchange', onChange);
}

export function useFullscreen() {
  const supported = useSyncExternalStore(
    subscribeFullscreen,
    () => Boolean(document.fullscreenEnabled),
    () => false,
  );
  const active = useSyncExternalStore(
    subscribeFullscreen,
    () => Boolean(document.fullscreenElement),
    () => false,
  );
  const toggle = useCallback(() => {
    const done = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    void done?.catch(() => undefined);
  }, []);
  return { supported, active, toggle };
}

/** Mantiene la pantalla encendida mientras la página está visible. */
export function useWakeLock(enabled = true) {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const request = async () => {
      if (document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (cancelled) void next.release();
        else lock = next;
      } catch {
        // Sin permiso o con batería baja: la pantalla sigue funcionando igual.
      }
    };
    void request();
    // El navegador suelta el lock al ocultar la pestaña: se pide de nuevo al volver.
    document.addEventListener('visibilitychange', request);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => undefined);
    };
  }, [enabled]);
}

/** Registra el service worker (solo en producción: en dev cachearía chunks que cambian). */
export function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
}
