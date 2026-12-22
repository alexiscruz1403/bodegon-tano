import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETRY_DELAYS_MS, checkConnection, isOnline, startConnectivity } from './connectivity';

const fetchMock = vi.fn();
let stop: () => void;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockResolvedValue(new Response('{}'));
  stop = startConnectivity();
});

afterEach(async () => {
  fetchMock.mockResolvedValue(new Response('{}'));
  await checkConnection();
  stop();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('conectividad', () => {
  it('el evento del navegador corta en el acto', () => {
    window.dispatchEvent(new Event('offline'));
    expect(isOnline()).toBe(false);
  });

  it('con red pero sin servidor también es sin conexión, y se recupera sola', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await checkConnection()).toBe(false);
    expect(isOnline()).toBe(false);

    fetchMock.mockResolvedValue(new Response('{}'));
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]!);
    expect(isOnline()).toBe(true);
  });

  it('un error del proxy no cuenta como conexión', async () => {
    fetchMock.mockResolvedValue(new Response('', { status: 502 }));
    expect(await checkConnection()).toBe(false);
  });

  it('al volver la red confirma con el servidor antes de darla por buena', async () => {
    window.dispatchEvent(new Event('offline'));
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    window.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(0);
    expect(isOnline()).toBe(false);
  });
});
