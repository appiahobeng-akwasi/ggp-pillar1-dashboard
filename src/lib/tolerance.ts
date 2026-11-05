// Tolerances, management by exception (decisions 108 and 113, PRINCE2): how far an item's expected
// finish has slipped past its baseline decides who acts. Up to 30 days the owner manages it;
// beyond that the Programme Director decides. The bands are computed in the database
// (delivery_tolerance(), migration 0029); this mirror is for explanations on screen, and a test
// checks the two agree.
export const TOLERANCE_DAYS = { owner: 30 } as const;
export type Tolerance = 'within' | 'director';

export function toleranceOf(slipDays: number | null): Tolerance | null {
  if (slipDays === null || !Number.isFinite(slipDays)) return null;
  return slipDays <= TOLERANCE_DAYS.owner ? 'within' : 'director';
}

export function isTolerance(value: unknown): value is Tolerance {
  return value === 'within' || value === 'director';
}
