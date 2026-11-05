import { describe, expect, it } from 'vitest';
import { isTolerance, TOLERANCE_DAYS, toleranceOf } from '../../src/lib/tolerance';

describe('tolerance bands (decision 108)', () => {
  it('owner up to 14 days, reform lead up to 30, Programme Director beyond', () => {
    expect(TOLERANCE_DAYS).toEqual({ owner: 14, lead: 30 });
    expect([0, 14, 15, 30, 31].map(toleranceOf)).toEqual(['within', 'within', 'lead', 'lead', 'director']);
    expect(toleranceOf(null)).toBeNull();
    expect(isTolerance('lead')).toBe(true);
    expect(isTolerance('late')).toBe(false);
  });
});
