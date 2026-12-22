'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { InstallableApp } from './app-manifest';

/**
 * Instalación de las apps (PWA). En Chrome y Edge el navegador entrega un evento con el que se
 * abre su diálogo de instalación; en iOS no existe y solo se pueden mostrar los pasos.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
}

interface StoredPrompt {
  event: BeforeInstallPromptEvent;
  /** Manifest enlazado cuando llegó: al cambiar de app, el evento anterior ya no sirve. */
  manifest: string | null;
}

declare global {
  interface Window {
    __installPrompt?: StoredPrompt | null;
  }
}

export type InstallMode = 'prompt' | 'ios' | null;

export const INSTALL_EVENT = 'gastro-install-change';
export const DISMISS_DAYS = 30;
const DISMISS_MS = DISMISS_DAYS * 24 * 60 * 60 * 1000;
const STANDALONE_QUERIES = ['(display-mode: standalone)', '(display-mode: fullscreen)'];

/** Script inline para <head>: el evento puede llegar antes de que hidrate React. */
export const INSTALL_INIT_SCRIPT = `(function(){function n(){window.dispatchEvent(new Event('${INSTALL_EVENT}'));}window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();var l=document.querySelector('link[rel="manifest"]');window.__installPrompt={event:e,manifest:l&&l.getAttribute('href')};n();});window.addEventListener('appinstalled',function(){window.__installPrompt=null;n();});})();`;

const dismissKey = (id: string) => `gastro.install.${id}`;

function isStandalone() {
  return (
    STANDALONE_QUERIES.some((q) => window.matchMedia?.(q).matches) ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

function isIos() {
  const ua = navigator.userAgent;
  // Los navegadores embebidos (Instagram, Facebook) no pueden agregar al inicio.
  if (/FBAN|FBAV|Instagram|Line\//.test(ua)) return false;
  // iPadOS se presenta como Mac: se distingue por la pantalla táctil.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function readMode(manifest: string): InstallMode {
  if (isStandalone()) return null;
  if (window.__installPrompt?.manifest === manifest) return 'prompt';
  return isIos() ? 'ios' : null;
}

function readDismissed(id: string) {
  try {
    const at = Number(localStorage.getItem(dismissKey(id)));
    return at > 0 && Date.now() - at < DISMISS_MS;
  } catch {
    return false;
  }
}

const notify = () => window.dispatchEvent(new Event(INSTALL_EVENT));

function subscribe(onChange: () => void) {
  const media = STANDALONE_QUERIES.map((q) => window.matchMedia?.(q));
  window.addEventListener(INSTALL_EVENT, onChange);
  media.forEach((m) => m?.addEventListener('change', onChange));
  return () => {
    window.removeEventListener(INSTALL_EVENT, onChange);
    media.forEach((m) => m?.removeEventListener('change', onChange));
  };
}

/** Cómo se puede instalar la app en este dispositivo; `mode` es null si no se puede o ya está. */
export function useInstall(app: InstallableApp) {
  const mode = useSyncExternalStore(
    subscribe,
    () => readMode(app.manifest),
    () => null,
  );
  const dismissed = useSyncExternalStore(
    subscribe,
    () => readDismissed(app.id),
    () => true,
  );
  const install = useCallback(() => {
    const stored = window.__installPrompt;
    if (!stored) return;
    // El evento sirve una sola vez.
    window.__installPrompt = null;
    void stored.event.prompt().catch(() => undefined);
    notify();
  }, []);
  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(dismissKey(app.id), String(Date.now()));
    } catch {
      // Sin almacenamiento no se puede recordar.
    }
    notify();
  }, [app.id]);
  return { mode, dismissed, install, dismiss };
}

/** Pide guardar pantallas para abrirlas sin conexión (ver public/sw.js). */
export function saveForOffline(urls: readonly string[]): void {
  if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage({ type: 'save', urls }));
}

/** Registra el service worker (solo en producción: en dev cachearía chunks que cambian). */
export function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    // La primera visita cargó antes de que el service worker pudiera guardarla.
    saveForOffline([window.location.pathname]);
  }, []);
}
