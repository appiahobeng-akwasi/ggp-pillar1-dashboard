import { describe, expect, it } from 'vitest';
import { nextOrder } from '../../src/lib/jostle';

const seq = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] as number;
};

describe('nextOrder', () => {
  it('swaps two different places, so the order always changes', () => {
    for (const r of [0, 0.2, 0.34, 0.5, 0.67, 0.9, 0.9999]) {
      for (const s of [0, 0.3, 0.5, 0.7, 0.9999]) {
        const next = nextOrder([0, 1, 2], seq(r, s));
        expect(next).not.toEqual([0, 1, 2]);
        expect([...next].sort()).toEqual([0, 1, 2]);
        expect(next.filter((p, i) => p !== i)).toHaveLength(2);
      }
    }
  });

  it('can reach every pair', () => {
    const seen = new Set<string>();
    for (const r of [0, 0.4, 0.8]) for (const s of [0, 0.6]) seen.add(nextOrder([0, 1, 2], seq(r, s)).join(''));
    expect(seen).toEqual(new Set(['102', '210', '021']));
  });

  it('leaves a single chip, or none, where it is', () => {
    expect(nextOrder([0])).toEqual([0]);
    expect(nextOrder([])).toEqual([]);
  });

  it('does not change the order it was given', () => {
    const order = [2, 0, 1];
    nextOrder(order, seq(0, 0));
    expect(order).toEqual([2, 0, 1]);
  });
});
