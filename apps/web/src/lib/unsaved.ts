'use client';

import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { create } from 'zustand';

export interface UnsavedOptions {
  dirty: boolean;
  /**
   * Guarda y devuelve si se puede seguir. `false` deja a la persona donde está (error de
   * validación o del servidor). Sin `onSave` el aviso no ofrece "Guardar".
   */
  onSave?: () => boolean | Promise<boolean>;
  /** Descarta los cambios. Tiene que dejar el formulario limpio o cerrarlo. */
  onDiscard?: () => void;
  /** Qué se pierde. Por defecto, un texto genérico. */
  description?: string | (() => string);
}

export type UnsavedGuard = RefObject<UnsavedOptions>;

interface UnsavedState {
  /** Formularios con cambios; el último es el de más arriba (un diálogo sobre una página). */
  guards: readonly UnsavedGuard[];
  /** Aviso abierto: qué formulario lo frenó y cómo seguir. */
  pending: { guard: UnsavedGuard; proceed: () => void } | null;
}

export const useUnsavedStore = create<UnsavedState>(() => ({ guards: [], pending: null }));

const { getState, setState } = useUnsavedStore;

export function releaseGuard(guard: UnsavedGuard) {
  setState((s) => ({ guards: s.guards.filter((g) => g !== guard) }));
}

export const hasUnsavedChanges = () => getState().guards.length > 0;

/**
 * Ejecuta `action` si no hay cambios sin guardar; si los hay, primero pregunta. Con `only` mira un
 * solo formulario (cerrar un diálogo no pregunta por la página de atrás).
 */
export function requestLeave(action: () => void, only?: UnsavedGuard) {
  const { guards } = getState();
  const guard = only ? guards.find((g) => g === only) : guards.at(-1);
  if (!guard) {
    action();
    return;
  }
  setState({ pending: { guard, proceed: () => requestLeave(action, only) } });
}

/**
 * Registra un formulario con cambios sin guardar. Devuelve `leave(accion)`, para lo que cierra ese
 * formulario en particular (X, Esc o clic afuera de un diálogo).
 */
export function useUnsavedGuard(options: UnsavedOptions) {
  const guard = useRef(options);
  const { dirty } = options;

  useEffect(() => {
    guard.current = options;
  });

  useEffect(() => {
    if (!dirty) return;
    setState((s) => ({ guards: [...s.guards, guard] }));
    return () => {
      releaseGuard(guard);
      if (getState().pending?.guard === guard) setState({ pending: null });
    };
  }, [dirty]);

  return useCallback((action: () => void) => requestLeave(action, guard), []);
}

/**
 * Adapta el `handleSubmit` de React Hook Form a `onSave`: `true` solo si validó y `submit` guardó.
 */
export function saveForm<T>(
  handleSubmit: (onValid: (values: T) => Promise<void>) => () => Promise<void>,
  submit: (values: T) => Promise<boolean>,
): () => Promise<boolean> {
  return async () => {
    let saved = false;
    await handleSubmit(async (values) => {
      saved = await submit(values);
    })();
    return saved;
  };
}
