'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Modo de color. "system" sigue al sistema operativo (Mise); "light" es Mise claro
 * (cocina y TV incluidas); "dark" fuerza oscuro. Se guarda por dispositivo.
 */
export type ThemePref = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'gastro-theme';
export const THEME_PREFS: readonly ThemePref[] = ['system', 'light', 'dark'];
export const THEME_LABEL: Record<ThemePref, string> = {
  system: 'Sistema',
  light: 'Claro',
  dark: 'Oscuro',
};
const THEME_COLOR: Record<ResolvedTheme, string> = { light: '#f7f6f4', dark: '#0f0f0f' };
const CHANGE_EVENT = 'gastro-theme-change';
const DARK_QUERY = '(prefers-color-scheme: dark)';

export function isThemePref(value: unknown): value is ThemePref {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function readThemePref(): ThemePref {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return isThemePref(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

function systemTheme(): ResolvedTheme {
  return typeof window !== 'undefined' && window.matchMedia?.(DARK_QUERY).matches
    ? 'dark'
    : 'light';
}

export function resolveTheme(pref: ThemePref): ResolvedTheme {
  return pref === 'system' ? systemTheme() : pref;
}

/** Aplica la preferencia en <html> y en la barra del navegador, sin guardarla. */
export function applyTheme(pref: ThemePref) {
  const root = document.documentElement;
  if (pref === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', pref);
  // Next emite una meta theme-color por modo del sistema (con media). Con un modo forzado
  // se quita el media y todas toman el mismo color; con "system" se restauran.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    const media = meta.getAttribute('media');
    if (media && meta.dataset.media === undefined) meta.dataset.media = media;
    const original = meta.dataset.media;
    if (pref === 'system' && original) {
      meta.setAttribute('media', original);
      meta.setAttribute('content', THEME_COLOR[original.includes('dark') ? 'dark' : 'light']);
    } else {
      meta.removeAttribute('media');
      meta.setAttribute('content', THEME_COLOR[resolveTheme(pref)]);
    }
  });
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    // Sin almacenamiento (modo privado estricto): se aplica solo en esta pestaña.
  }
  applyTheme(pref);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/**
 * Script inline para <head>: aplica el modo guardado antes del primer pintado (sin destello).
 * También acepta ?tema=claro|oscuro|sistema para configurar una pantalla sin UI (TV).
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k='${THEME_KEY}',m={claro:'light',oscuro:'dark',sistema:'system',light:'light',dark:'dark',system:'system'};var q=new URLSearchParams(location.search).get('tema');if(q&&m[q]){if(m[q]==='system')localStorage.removeItem(k);else localStorage.setItem(k,m[q]);}var t=localStorage.getItem(k);if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t);}catch(e){}})();`;

function subscribe(onChange: () => void) {
  const media = window.matchMedia?.(DARK_QUERY);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_KEY) return;
    applyTheme(readThemePref());
    onChange();
  };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  media?.addEventListener('change', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
    media?.removeEventListener('change', onChange);
  };
}

/** Preferencia y modo efectivo; en el servidor devuelve "system"/"light". */
export function useTheme() {
  const pref = useSyncExternalStore(subscribe, readThemePref, () => 'system' as ThemePref);
  const resolved = useSyncExternalStore(
    subscribe,
    () => resolveTheme(readThemePref()),
    () => 'light' as ResolvedTheme,
  );
  const setPref = useCallback((next: ThemePref) => setThemePref(next), []);
  return { pref, resolved, setPref };
}
