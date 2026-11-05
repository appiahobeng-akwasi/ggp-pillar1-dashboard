import { describe, expect, it } from 'vitest';
import { isTolerance, TOLERANCE_DAYS, toleranceOf } from '../../src/lib/tolerance';

describe('tolerance bands (decisions 108 and 113)', () => {
  it('owner up to 30 days, Programme Director beyond', () => {
    expect(TOLERANCE_DAYS).toEqual({ owner: 30 });
    expect([0, 14, 15, 30, 31].map(toleranceOf)).toEqual(['within', 'within', 'within', 'within', 'director']);
    expect(toleranceOf(null)).toBeNull();
    expect(isTolerance('lead')).toBe(false);
    expect(isTolerance('late')).toBe(false);
  });
});
