import { describe, expect, it } from 'vitest';
import { swaps } from '../../src/lib/jostle';

describe('swaps', () => {
  it('lists every arrangement one swap away, each a change of exactly two places', () => {
    const all = swaps([0, 1, 2]);
    expect(all.map((o) => o.join(''))).toEqual(['102', '210', '021']);
    for (const next of all) {
      expect([...next].sort()).toEqual([0, 1, 2]);
      expect(next.filter((p, i) => p !== i)).toHaveLength(2);
    }
  });

  it('works from any arrangement', () => {
    expect(swaps([2, 0, 1]).map((o) => o.join(''))).toEqual(['021', '102', '210']);
  });

  it('has nothing to offer a single chip, or none', () => {
    expect(swaps([0])).toEqual([]);
    expect(swaps([])).toEqual([]);
  });

  it('does not change the order it was given', () => {
    const order = [2, 0, 1];
    swaps(order);
    expect(order).toEqual([2, 0, 1]);
  });
});
