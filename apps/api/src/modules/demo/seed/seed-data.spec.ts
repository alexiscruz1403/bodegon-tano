import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { crossesMidnight } from '@gastro/shared';
import { describe, expect, it } from 'vitest';
import { BRANCHES } from './branches.data';
import { CATEGORIES, GROUPS, PRODUCTS } from './catalog.data';
import { demoId, demoQrToken } from './ids';
import { SEED_ASSETS_DIR } from './images';

const unique = (values: string[]) => expect(new Set(values).size).toBe(values.length);

describe('datos del seed', () => {
  it('tiene las 10 categorías con 5 a 8 productos cada una', () => {
    expect(CATEGORIES).toHaveLength(10);
    for (const c of CATEGORIES) {
      const count = PRODUCTS.filter((p) => p.category === c.key).length;
      expect(count, c.name).toBeGreaterThanOrEqual(5);
      expect(count, c.name).toBeLessThanOrEqual(8);
    }
  });

  it('productos con claves únicas, una variante por defecto y foto', () => {
    unique(PRODUCTS.map((p) => p.key));
    unique(PRODUCTS.map((p) => p.name));
    for (const p of PRODUCTS) {
      if (p.variants)
        expect(
          p.variants.filter((v) => v[2]),
          p.key,
        ).toHaveLength(1);
      expect(existsSync(join(SEED_ASSETS_DIR, `${p.key}.webp`)), p.key).toBe(true);
    }
  });

  it('usa todos los grupos de adicionales', () => {
    const used = new Set(PRODUCTS.flatMap((p) => p.groups ?? []));
    expect([...used].sort()).toEqual(Object.keys(GROUPS).sort());
  });

  it('cada sucursal tiene su personal, salones, mesas y disponibilidad', () => {
    expect(BRANCHES.length).toBeGreaterThanOrEqual(3);
    const keys = new Set(PRODUCTS.map((p) => p.key));
    unique(BRANCHES.flatMap((b) => [...b.staff, ...b.waiters].map((u) => u.email)));
    for (const b of BRANCHES) {
      expect(b.staff.map((u) => u.role).sort()).toEqual(['CASHIER', 'COOK']);
      const tables = b.areas.flatMap((a) => a.tables);
      unique(tables.map((t) => t.label));
      expect(tables.every((t) => b.waiters[t.waiter])).toBe(true);
      for (const a of b.areas) {
        for (const t of a.tables) {
          expect(t.posX + t.width, `${b.slug} ${t.label}`).toBeLessThanOrEqual(a.width);
          expect(t.posY + t.height, `${b.slug} ${t.label}`).toBeLessThanOrEqual(a.height);
        }
      }
      expect([...b.unavailable, ...b.available].every((k) => keys.has(k))).toBe(true);
      expect(b.hours.some((h) => crossesMidnight(h))).toBe(false);
    }
  });

  it('los ids son fijos y con formato UUID', () => {
    expect(demoId('a')).toBe(demoId('a'));
    expect(demoId('a', 'b')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(demoQrToken('palermo', '1')).toMatch(/^[\w-]{16}$/);
  });
});
