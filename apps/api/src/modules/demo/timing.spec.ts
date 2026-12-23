import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { roll } from './random';
import {
  MAX_KITCHEN_MINUTES,
  MINUTE,
  MIN_KITCHEN_MINUTES,
  addOnDelay,
  demand,
  eatingTime,
  itemProgress,
  kitchenTime,
  shiftClock,
  wantsReject,
} from './timing';

const ids = Array.from({ length: 5000 }, () => randomUUID());
const share = (match: (id: string) => boolean) => ids.filter(match).length / ids.length;

describe('tiempos de la simulación', () => {
  it('el mismo id da siempre el mismo resultado', () => {
    expect(roll('a', 'x')).toBe(roll('a', 'x'));
    expect(roll('a', 'x')).not.toBe(roll('a', 'y'));
  });

  it('la cocina tarda entre el mínimo y el máximo, para cualquier plato', () => {
    for (const estimated of [1, 12, 20, 28, 240]) {
      const times = ids.map((id) => kitchenTime(id, estimated) / MINUTE);
      expect(Math.min(...times)).toBeGreaterThanOrEqual(MIN_KITCHEN_MINUTES);
      expect(Math.max(...times)).toBeLessThanOrEqual(MAX_KITCHEN_MINUTES);
    }
  });

  it('la mayoría sale a tiempo y una parte, demorada', () => {
    const late = share((id) => kitchenTime(id, 20) > 20 * MINUTE);
    expect(late).toBeGreaterThan(0.25);
    expect(late).toBeLessThan(0.35);
  });

  it('rechaza pocos pedidos', () => {
    expect(share(wantsReject)).toBeLessThan(0.12);
  });

  it('las mesas comen un rato y algunas suman algo, dos veces como mucho', () => {
    const minutes = ids.map((id) => eatingTime(id) / MINUTE);
    expect(Math.min(...minutes)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...minutes)).toBeLessThanOrEqual(45);
    expect(share((id) => addOnDelay(id, 1) !== null)).toBeCloseTo(0.35, 1);
    expect(share((id) => addOnDelay(id, 3) !== null)).toBe(0);
    // Lo piden antes de terminar de comer.
    expect(ids.every((id) => (addOnDelay(id, 1) ?? 0) < eatingTime(id))).toBe(true);
  });

  it('el ítem más lento termina con el pedido', () => {
    expect(itemProgress(20, 20)).toBe(1);
    expect(itemProgress(1, 20)).toBeLessThan(0.5);
    expect(itemProgress(0, 0)).toBe(1);
  });

  it('hay más gente al almuerzo y a la cena', () => {
    expect(demand(13 * 60)).toBeGreaterThan(2 * demand(17 * 60));
    expect(demand(21 * 60)).toBeGreaterThan(2 * demand(10 * 60));
  });

  it('ubica la hora respecto del cierre', () => {
    const hours = [
      { id: '1', dayOfWeek: 2, opensAt: '12:00', closesAt: '15:30' },
      { id: '2', dayOfWeek: 2, opensAt: '19:30', closesAt: '23:30' },
    ];
    expect(shiftClock(hours, 2, 15 * 60)).toEqual({ toClose: 30, sinceClose: null });
    expect(shiftClock(hours, 2, 16 * 60)).toEqual({ toClose: null, sinceClose: 30 });
    expect(shiftClock(hours, 2, 20 * 60)).toEqual({ toClose: 210, sinceClose: null });
    expect(shiftClock(hours, 2, 9 * 60)).toEqual({ toClose: null, sinceClose: null });
    expect(shiftClock(hours, 1, 13 * 60)).toEqual({ toClose: null, sinceClose: null });
    // Sin horarios deja un margen antes del reinicio.
    expect(shiftClock([], 1, 23 * 60)).toEqual({ toClose: 30, sinceClose: null });
  });
});
