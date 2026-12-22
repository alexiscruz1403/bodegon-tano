'use client';

import { type AuthResponse, type AuthUser, type LoginInput } from '@gastro/shared';
import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { NetworkError, api, refreshSession, setAccessToken } from './api-client';
import { clearWorkData } from './persistence';

export const SESSION_KEY = ['session'] as const;

/** Último usuario de este dispositivo, sin tokens: deja abrir el panel sin conexión. */
const USER_KEY = 'gastro-session';
/** De quién son los datos guardados (dos personas pueden compartir la tablet). */
const OWNER_KEY = 'gastro-data-owner';
/** Se salió sin conexión: la cookie sigue viva hasta poder avisarle al servidor. */
const LOGOUT_KEY = 'gastro-logout-pending';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Sin almacenamiento, la sesión funciona solo con conexión.
  }
}

function savedUser(): AuthUser | null {
  try {
    return JSON.parse(read(USER_KEY) ?? 'null') as AuthUser | null;
  } catch {
    return null;
  }
}

let loggingOut: Promise<boolean> | null = null;

/** Termina en el servidor un cierre de sesión hecho sin conexión. false si todavía no se pudo. */
export function completePendingLogout(): Promise<boolean> {
  if (!read(LOGOUT_KEY)) return Promise.resolve(true);
  loggingOut ??= api<void>('/auth/logout', { method: 'POST', auth: false })
    .then(
      () => {
        write(LOGOUT_KEY, null);
        return true;
      },
      () => false,
    )
    .finally(() => {
      loggingOut = null;
    });
  return loggingOut;
}

/**
 * Recupera la sesión con la cookie de refresh. Solo un rechazo del servidor (401) la termina: si no
 * se llega a la API, sigue valiendo el último usuario del dispositivo.
 */
export async function loadSession(): Promise<AuthUser | null> {
  if (read(LOGOUT_KEY)) {
    await completePendingLogout();
    return null;
  }
  try {
    const user = (await refreshSession())?.user ?? null;
    write(USER_KEY, user && JSON.stringify(user));
    return user;
  } catch {
    return savedUser();
  }
}

/** Vuelve a validar la sesión al recuperar la conexión. */
export async function renewSession(qc: QueryClient): Promise<AuthUser | null> {
  const user = await loadSession();
  qc.setQueryData(SESSION_KEY, user);
  return user;
}

const sessionQuery = {
  queryKey: SESSION_KEY,
  queryFn: loadSession,
  staleTime: Infinity,
  gcTime: Infinity,
  retry: false,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  networkMode: 'always',
} as const;

/** Usuario actual. Al cargar la página recupera el access token con la cookie de refresh. */
export function useSession() {
  return useQuery<AuthUser | null>(sessionQuery);
}

/** El usuario, si alguna pantalla ya pidió la sesión. Las públicas no la piden. */
export function useCurrentUser(): AuthUser | null | undefined {
  return useQuery<AuthUser | null>({ ...sessionQuery, enabled: false }).data;
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: LoginInput) => {
      // Antes de entrar: si no, ese cierre borraría la cookie nueva.
      await completePendingLogout();
      return api<AuthResponse>('/auth/login', { method: 'POST', body: input, auth: false });
    },
    onSuccess: async (data) => {
      // Una sesión que se estaba recuperando no puede pisar la nueva.
      await qc.cancelQueries({ queryKey: SESSION_KEY });
      write(LOGOUT_KEY, null);
      if (read(OWNER_KEY) !== data.user.id) clearWorkData(qc);
      write(OWNER_KEY, data.user.id);
      write(USER_KEY, JSON.stringify(data.user));
      setAccessToken(data.accessToken);
      qc.setQueryData(SESSION_KEY, data.user);
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST', auth: false }),
    onSettled: (_data, error) => {
      if (error instanceof NetworkError) write(LOGOUT_KEY, '1');
      write(USER_KEY, null);
      setAccessToken(null);
      qc.setQueryData(SESSION_KEY, null);
      clearWorkData(qc);
    },
  });
}
