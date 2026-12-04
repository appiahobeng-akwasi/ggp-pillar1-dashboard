// Filled and missing fields on the update card (decision 207). Nothing here says which fields the
// card needs: a field counts as needed when the gate engine has a finding on it, so the rule set
// stays the one place that decides (CLAUDE.md rule 3). The server and the browser both use this.

/**
 * How a field shows on the card:
 *   - filled: it has a value and the checks are content (light green);
 *   - missing: it is empty and the checks ask for it (light red, "Needed");
 *   - check: it has a value the checks question (light red, "Check this");
 *   - optional: it is empty and nothing asks for it (plain).
 */
export type FieldFill = 'filled' | 'missing' | 'check' | 'optional';

export function fieldFill(value: string, flagged: boolean): FieldFill {
  const has = value.trim() !== '';
  if (flagged) return has ? 'check' : 'missing';
  return has ? 'filled' : 'optional';
}

/** A point the checks raised, as the card shows it. Row 1 (or none) is the item itself. */
export type CardProblem = { field: string | null; row: number | null; severity: string };

/** The card's fields that the checks raised a point on. Points that were put right for the person do not count. */
export function flaggedFields(problems: readonly CardProblem[]): Set<string> {
  const flagged = new Set<string>();
  for (const p of problems) {
    if (p.field !== null && p.severity !== 'fixed' && (p.row === null || p.row === 1)) flagged.add(p.field);
  }
  return flagged;
}

/** One section's count, for its heading: how many fields have a value, and how many needed ones are empty. */
export type Tally = { filled: number; total: number; missing: number };

export function tally(states: readonly FieldFill[]): Tally {
  return {
    total: states.length,
    filled: states.filter((s) => s === 'filled' || s === 'check').length,
    missing: states.filter((s) => s === 'missing').length,
  };
}
