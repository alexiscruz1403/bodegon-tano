import { describe, expect, it } from 'vitest';
import { pickBranch } from './branch';

const A = { id: 'a', name: 'Palermo', slug: 'palermo' };
const B = { id: 'b', name: 'Belgrano', slug: 'belgrano' };

describe('sucursal actual', () => {
  it('usa la elegida si el usuario la tiene', () => {
    expect(pickBranch([A, B], 'b')).toBe(B);
  });

  it('vuelve a la primera si la elegida ya no es suya', () => {
    expect(pickBranch([A, B], 'x')).toBe(A);
    expect(pickBranch([A, B])).toBe(A);
    expect(pickBranch([], 'a')).toBeUndefined();
  });
});
