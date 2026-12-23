import { createHash } from 'node:crypto';

/** Devuelve un número en [0, 1), como `Math.random`. */
export type Rng = () => number;

export const chance = (rng: Rng, p: number): boolean => rng() < p;

export const between = (rng: Rng, min: number, max: number): number => min + rng() * (max - min);

/** Entero en [min, max], ambos inclusive. */
export const intBetween = (rng: Rng, min: number, max: number): number =>
  Math.floor(between(rng, min, max + 1));

export function pick<T>(rng: Rng, items: readonly T[]): T | undefined {
  return items[Math.floor(rng() * items.length)];
}

export function pickWeighted<T>(rng: Rng, items: readonly (readonly [T, number])[]): T {
  let left = rng() * items.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [item, weight] of items) {
    left -= weight;
    if (left < 0) return item;
  }
  return items[items.length - 1]![0];
}

/**
 * Azar que se puede volver a calcular: el mismo id y paso dan siempre el mismo número en [0, 1).
 * Evita guardar cuánto tiene que demorar cada pedido, y sobrevive a un reinicio de la API.
 */
export function roll(id: string, step: string): number {
  return createHash('sha256').update(`${id}:${step}`).digest().readUInt32BE(0) / 2 ** 32;
}
