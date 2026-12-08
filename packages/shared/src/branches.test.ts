import { describe, expect, it } from 'vitest';
import { branchInputSchema, closureInputSchema, openingHoursSchema, slugify } from './branches';
import { userCreateSchema } from './users';

describe('sucursales', () => {
  it('sugiere un slug limpio', () => {
    expect(slugify('  Villa Crespo Ñuñoa ')).toBe('villa-crespo-nunoa');
  });

  it('valida slug y aplica defaults', () => {
    const parsed = branchInputSchema.parse({ name: 'Belgrano', slug: 'belgrano' });
    expect(parsed).toMatchObject({ acceptsTakeaway: true, acceptsOnline: true, isActive: true });
    expect(branchInputSchema.safeParse({ name: 'X', slug: 'Mal Slug' }).success).toBe(false);
  });

  it('rechaza franjas que abren y cierran a la misma hora o con formato inválido', () => {
    const ok = { dayOfWeek: 1, opensAt: '20:00', closesAt: '02:00' };
    expect(openingHoursSchema.safeParse({ hours: [ok] }).success).toBe(true);
    expect(openingHoursSchema.safeParse({ hours: [{ ...ok, closesAt: '20:00' }] }).success).toBe(
      false,
    );
    expect(openingHoursSchema.safeParse({ hours: [{ ...ok, opensAt: '25:00' }] }).success).toBe(
      false,
    );
  });

  it('un cierre necesita fecha', () => {
    expect(
      closureInputSchema.safeParse({ date: '2026-12-25', reason: '' }).data?.reason,
    ).toBeNull();
    expect(closureInputSchema.safeParse({ date: '' }).success).toBe(false);
  });
});

describe('usuarios', () => {
  it('pide sucursal y contraseña larga', () => {
    const base = {
      email: 'Nuevo@Local.com',
      fullName: 'Nuevo Mozo',
      role: 'WAITER',
      password: 'una-clave-larga',
      branchIds: ['6f1c2a51-6a39-4d5c-9d0b-3c6a9b1b2c3d'],
    };
    expect(userCreateSchema.parse(base).email).toBe('nuevo@local.com');
    expect(userCreateSchema.safeParse({ ...base, branchIds: [] }).success).toBe(false);
    expect(userCreateSchema.safeParse({ ...base, password: 'corta' }).success).toBe(false);
  });
});
