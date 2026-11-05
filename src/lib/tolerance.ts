// Tolerances, management by exception (decision 108, PRINCE2): how far an item's expected finish
// has slipped past its baseline decides who acts. The bands are computed in the database
// (delivery_tolerance() in migration 0026); this mirror is for explanations on screen, and a test
// checks the two agree. Proposed until the project lead confirms them.
export const TOLERANCE_DAYS = { owner: 14, lead: 30 } as const;
export type Tolerance = 'within' | 'lead' | 'director';

export function toleranceOf(slipDays: number | null): Tolerance | null {
  if (slipDays === null || !Number.isFinite(slipDays)) return null;
  if (slipDays <= TOLERANCE_DAYS.owner) return 'within';
  if (slipDays <= TOLERANCE_DAYS.lead) return 'lead';
  return 'director';
}

export function isTolerance(value: unknown): value is Tolerance {
  return value === 'within' || value === 'lead' || value === 'director';
}
