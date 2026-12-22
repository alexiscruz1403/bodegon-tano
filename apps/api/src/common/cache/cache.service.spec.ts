import { type ConfigService } from '@nestjs/config';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Env } from '../../config/env';
import { CacheService } from './cache.service';

const withUrl = (url?: string) =>
  new CacheService({ get: () => url } as unknown as ConfigService<Env, true>);

describe('CacheService sin Redis', () => {
  let cache: CacheService;
  afterEach(() => cache.onModuleDestroy());

  it('sin REDIS_URL lee siempre del origen', async () => {
    cache = withUrl();
    const load = vi.fn().mockResolvedValue([1]);
    expect(await cache.wrap('r', 'k', load)).toEqual([1]);
    expect(await cache.wrap('r', 'k', load)).toEqual([1]);
    expect(load).toHaveBeenCalledTimes(2);
    expect(await cache.status()).toBe('off');
  });

  it('con Redis caído responde igual, sin demoras', async () => {
    cache = withUrl('redis://127.0.0.1:1');
    const load = vi.fn().mockResolvedValue({ ok: true });
    const start = Date.now();
    expect(await cache.wrap('r', 'k', load)).toEqual({ ok: true });
    await expect(cache.invalidate('r')).resolves.toBeUndefined();
    expect(await cache.status()).toBe('down');
    expect(load).toHaveBeenCalledTimes(1);
    expect(Date.now() - start).toBeLessThan(1_000);
  });

  it('un error del origen se propaga y no se reintenta', async () => {
    cache = withUrl();
    const load = vi.fn().mockRejectedValue(new Error('base caída'));
    await expect(cache.wrap('r', 'k', load)).rejects.toThrow('base caída');
    expect(load).toHaveBeenCalledTimes(1);
  });
});
