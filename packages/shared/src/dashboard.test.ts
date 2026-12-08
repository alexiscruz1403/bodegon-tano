import { describe, expect, it } from 'vitest';
import { dashboardQuerySchema } from './dashboard';

describe('dashboardQuerySchema', () => {
  it('acepta sin fecha o con YYYY-MM-DD', () => {
    expect(dashboardQuerySchema.parse({})).toEqual({});
    expect(dashboardQuerySchema.parse({ date: '2026-12-08' })).toEqual({ date: '2026-12-08' });
  });

  it('rechaza otros formatos', () => {
    expect(dashboardQuerySchema.safeParse({ date: '08/12/2026' }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ date: '2026-12-8' }).success).toBe(false);
  });
});
