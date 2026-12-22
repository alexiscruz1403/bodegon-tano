import { type ApiError, type AuthResponse } from '@gastro/shared';
import { checkConnection } from './connectivity';

/** Base de la API. Mismo origen: Caddy (prod) o el rewrite de Next (dev) la envían a NestJS. */
export const API_BASE = '/api/v1';

/** El access token vive solo en memoria; el refresh token, en una cookie httpOnly. */
let accessToken: string | null = null;
let refreshing: Promise<AuthResponse | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/** Para el handshake del socket, que no pasa por `api()`. */
export function getAccessToken(): string | null {
  return accessToken;
}

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiError,
  ) {
    super(body.message);
    this.name = 'ApiRequestError';
  }
}

/** No se llegó a la API: sin red, sin respuesta a tiempo o con el servidor caído. */
export class NetworkError extends Error {
  constructor(message = 'Sin conexión. Probá de nuevo cuando vuelva.') {
    super(message);
    this.name = 'NetworkError';
  }
}

const TIMEOUT_MS = 20_000;

/** fetch a la API que distingue "no se llegó" de una respuesta con error. */
async function request(path: string, init: RequestInit): Promise<Response> {
  let res: Response | null = null;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    // Se trata abajo junto con los errores del proxy.
  }
  // Los errores de la API vienen en JSON; el del proxy con la API caída, no.
  const fromGateway =
    res && res.status >= 500 && !res.headers.get('content-type')?.includes('application/json');
  if (res && !fromGateway) return res;
  void checkConnection();
  throw new NetworkError();
}

async function parseError(res: Response): Promise<ApiRequestError> {
  let body: ApiError;
  try {
    body = (await res.json()) as ApiError;
  } catch {
    body = {
      statusCode: res.status,
      error: res.statusText,
      message: 'No pudimos conectar con el servidor.',
    };
  }
  return new ApiRequestError(res.status, body);
}

async function doRefresh(): Promise<AuthResponse | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await request('/auth/refresh', { method: 'POST', credentials: 'include' });
    if (res.ok) {
      const data = (await res.json()) as AuthResponse;
      accessToken = data.accessToken;
      return data;
    }
    // Otra pestaña pudo haber rotado el token un instante antes: un reintento usa la cookie nueva.
    // Solo un 401 termina la sesión: un 429 o un 500 no dicen nada sobre ella.
    if (res.status !== 401) throw await parseError(res);
    if (attempt === 1) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  accessToken = null;
  return null;
}

/**
 * Pide un access token nuevo con la cookie de refresh. null si la sesión terminó; lanza si no se
 * pudo saber. Deduplica llamadas concurrentes.
 */
export function refreshSession(): Promise<AuthResponse | null> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  /** false para endpoints que no llevan access token (login). */
  auth?: boolean;
}

/** fetch con el token: renueva la sesión ante un 401 y reintenta una vez. */
async function send(
  path: string,
  { method = 'GET', body, auth = true }: RequestOptions = {},
): Promise<Response> {
  const once = () =>
    request(path, {
      method,
      credentials: 'include',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

  let res = await once();
  if (res.status === 401 && auth && (await refreshSession())) {
    res = await once();
  }
  if (!res.ok) throw await parseError(res);
  return res;
}

/** fetch tipado de JSON. */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await send(path, options);
  if (res.status === 204) return undefined as T;
  // La respuesta llegó pero el cuerpo se cortó a la mitad.
  return (await res.json().catch(() => {
    throw new NetworkError();
  })) as T;
}

/** Descarga binaria autenticada (por ejemplo, el QR de una mesa). */
export async function apiBlob(path: string): Promise<Blob> {
  return (await send(path)).blob();
}
