import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWakeLock } from './kitchen-device';

function sentinel() {
  return { released: false, release: vi.fn().mockResolvedValue(undefined) };
}

describe('useWakeLock', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete (navigator as { wakeLock?: unknown }).wakeLock;
  });

  it('pide el lock de pantalla y lo suelta al desmontar', async () => {
    const lock = sentinel();
    const request = vi.fn().mockResolvedValue(lock);
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const { unmount } = renderHook(() => useWakeLock());
    await act(async () => {});
    expect(request).toHaveBeenCalledWith('screen');
    unmount();
    expect(lock.release).toHaveBeenCalled();
  });

  it('lo vuelve a pedir al volver a la pestaña si el navegador lo soltó', async () => {
    const first = sentinel();
    const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValue(sentinel());
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    renderHook(() => useWakeLock());
    await act(async () => {});
    first.released = true;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('sin soporte no hace nada ni falla', () => {
    expect(() => renderHook(() => useWakeLock())).not.toThrow();
  });

  it('un rechazo del navegador se ignora', async () => {
    const request = vi.fn().mockRejectedValue(new Error('NotAllowedError'));
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    renderHook(() => useWakeLock());
    await act(async () => {});
    expect(request).toHaveBeenCalled();
  });
});
