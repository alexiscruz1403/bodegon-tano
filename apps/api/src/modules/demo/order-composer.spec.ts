import { validateSelection } from '@gastro/shared';
import { describe, expect, it } from 'vitest';
import { MAX_UNITS, type MenuItem, composeAddOn, composeOrder } from './order-composer';
import { type ProductRole } from './seed/catalog.data';

const group = (id: string, minSelect: number, maxSelect: number, isAvailable = true) => ({
  id,
  name: id,
  minSelect,
  maxSelect,
  options: ['a', 'b', 'c'].map((o) => ({
    id: `${id}-${o}`,
    name: o,
    priceDelta: '0.00',
    isAvailable: isAvailable && o !== 'c',
  })),
});

const item = (id: string, role: ProductRole, extra: Partial<MenuItem> = {}): MenuItem => ({
  id,
  role,
  name: id,
  serves: 1,
  prepTimeMinutes: 10,
  basePrice: '1000.00',
  isAvailable: true,
  variants: [],
  modifierGroups: [],
  ...extra,
});

const MENU: MenuItem[] = [
  item('milanesa', 'main', { modifierGroups: [group('guarnicion', 1, 1), group('extras', 0, 3)] }),
  item('asado', 'main', { prepTimeMinutes: 28 }),
  item('pizza', 'main', {
    serves: 2,
    variants: [
      { id: 'chica', name: 'Chica', price: '1.00', isDefault: false },
      { id: 'grande', name: 'Grande', price: '2.00', isDefault: true },
    ],
  }),
  item('agotado', 'main', { isAvailable: false }),
  item('sin-guarnicion', 'main', { modifierGroups: [group('agotada', 1, 1, false)] }),
  item('empanada', 'share'),
  item('papas', 'side'),
  item('agua', 'drink'),
  item('flan', 'dessert'),
];
const byId = new Map(MENU.map((p) => [p.id, p]));

describe('composeOrder', () => {
  const orders = Array.from({ length: 4000 }, (_, i) =>
    composeOrder(MENU, { guests: (i % 8) + 1, light: i % 3 === 0 }, Math.random),
  );

  it('siempre lleva comida: nunca solo bebida o postre', () => {
    for (const o of orders) {
      const roles = o.map((l) => byId.get(l.productId)!.role);
      expect(roles.some((r) => r === 'main' || r === 'share')).toBe(true);
    }
  });

  it('no arma pedidos enormes', () => {
    const units = orders.map((o) => o.reduce((n, l) => n + l.quantity, 0));
    expect(Math.max(...units)).toBeLessThanOrEqual(MAX_UNITS);
    expect(Math.min(...units)).toBeGreaterThan(0);
  });

  it('respeta disponibilidad, variantes y límites de adicionales', () => {
    for (const line of orders.flat()) {
      expect(validateSelection(byId.get(line.productId)!, line)).toEqual([]);
      expect(line.productId).not.toBe('sin-guarnicion');
    }
  });

  it('no repite siempre lo mismo', () => {
    const distinct = new Set(orders.map((o) => JSON.stringify(o)));
    expect(distinct.size).toBeGreaterThan(500);
  });

  it('sin comida disponible no pide nada', () => {
    const drinks = MENU.filter((p) => p.role === 'drink' || p.role === 'dessert');
    expect(composeOrder(drinks, { guests: 2 }, Math.random)).toEqual([]);
  });
});

describe('composeAddOn', () => {
  it('suma algo chico: postre, bebida o picada', () => {
    for (let i = 0; i < 500; i++) {
      const items = composeAddOn(MENU, 4, Math.random);
      const units = items.reduce((n, l) => n + l.quantity, 0);
      expect(units).toBeGreaterThan(0);
      expect(units).toBeLessThanOrEqual(3);
      for (const l of items) {
        expect(['dessert', 'drink', 'side']).toContain(byId.get(l.productId)!.role);
      }
    }
  });
});
