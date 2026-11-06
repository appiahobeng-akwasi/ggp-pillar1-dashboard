// The headline number count-up (decision 117).
import { describe, expect, it } from 'vitest';
import { countAt, countTarget } from '../../src/lib/count-up';

describe('countTarget', () => {
  it('counts plain whole numbers from 1 to 9999', () => {
    expect(countTarget('8')).toBe(8);
    expect(countTarget(' 14 ')).toBe(14);
    expect(countTarget('9999')).toBe(9999);
  });
  it('leaves everything else alone', () => {
    for (const t of ['0', '012', '12%', '?', '', '3.5', '-2', '10000', '1,204', 'n/a', '4 days']) expect(countTarget(t), t).toBeNull();
  });
});

describe('countAt', () => {
  it('starts at 0, rises without passing the target, and ends exactly on it', () => {
    expect(countAt(14, 0, 600)).toBe(0);
    let last = 0;
    for (let ms = 0; ms <= 600; ms += 16) {
      const n = countAt(14, ms, 600);
      expect(n).toBeGreaterThanOrEqual(last);
      expect(n).toBeLessThanOrEqual(14);
      last = n;
    }
    expect(countAt(14, 600, 600)).toBe(14);
    expect(countAt(14, 5000, 600)).toBe(14);
  });
  it('shows the target at once when there is no time to count', () => {
    expect(countAt(7, 0, 0)).toBe(7);
  });
});
