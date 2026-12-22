import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, NetworkError, api } from './api-client';
import { loadSession } from './session';

const user = { id: 'u1', role: 'COOK', fullName: 'Raúl' };
const json = (status: number, body: unknown = {}) =>
  Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
const fetchMock = vi.fn();
const calls = () => fetchMock.mock.calls.map(([url]) => String(url).replace('/api/v1', ''));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('loadSession', () => {
  it('sin red, con 429 o con el servidor caído usa el último usuario', async () => {
    fetchMock.mockImplementation(() => json(200, { accessToken: 't', user }));
    expect(await loadSession()).toEqual(user);

    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await loadSession()).toEqual(user);
    fetchMock.mockImplementation(() => json(429));
    expect(await loadSession()).toEqual(user);
    fetchMock.mockImplementation(() => Promise.resolve(new Response('x', { status: 502 })));
    expect(await loadSession()).toEqual(user);
  });

  it('no guarda el token', async () => {
    fetchMock.mockImplementation(() => json(200, { accessToken: 'secreto', user }));
    await loadSession();
    expect(JSON.stringify({ ...localStorage })).not.toContain('secreto');
  });

  it('solo un 401 termina la sesión', async () => {
    localStorage.setItem('gastro-session', JSON.stringify(user));
    fetchMock.mockImplementation(() => json(401));
    expect(await loadSession()).toBeNull();
    expect(localStorage.getItem('gastro-session')).toBeNull();
  });

  it('un cierre hecho sin conexión se completa y no recupera la sesión', async () => {
    localStorage.setItem('gastro-logout-pending', '1');
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await loadSession()).toBeNull();
    expect(localStorage.getItem('gastro-logout-pending')).toBe('1');

    fetchMock.mockReset();
    fetchMock.mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
    expect(await loadSession()).toBeNull();
    expect(calls()).toEqual(['/auth/logout']);
    expect(localStorage.getItem('gastro-logout-pending')).toBeNull();
  });
});

describe('api', () => {
  it('distingue un 503 de la API del error del proxy', async () => {
    fetchMock.mockImplementation(() => json(503, { message: 'Imágenes sin configurar.' }));
    await expect(api('/x')).rejects.toBeInstanceOf(ApiRequestError);
    fetchMock.mockImplementation(() =>
      Promise.resolve(new Response('Internal Server Error', { status: 500 })),
    );
    await expect(api('/x')).rejects.toBeInstanceOf(NetworkError);
  });
});
