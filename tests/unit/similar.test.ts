// Possible duplicates (decision 180): which records are compared, by which field, and where a
// suggestion opens. The matching itself is in the database and tested in tests/db/similar.test.ts.
import { describe, expect, it } from 'vitest';
import { isSimilarKind, similarHref, TEXT_FIELD } from '../../src/lib/similar';
import { sectionsFor } from '../../src/lib/records';

describe('possible duplicates', () => {
  it('compares risks and decisions only', () => {
    expect(isSimilarKind('risk')).toBe(true);
    expect(isSimilarKind('decision')).toBe(true);
    expect(isSimilarKind('milestone')).toBe(false);
    expect(isSimilarKind(undefined)).toBe(false);
  });

  it('compares the field the form asks the wording in', () => {
    for (const kind of ['risk', 'decision'] as const) {
      const names = sectionsFor(kind).flatMap((s) => s.fields.map((f) => f.name));
      expect(names).toContain(TEXT_FIELD[kind]);
    }
  });

  it('opens a risk on its page and a decision in its panel, with the ID made safe for an address', () => {
    expect(similarHref('risk', 'RK-004')).toBe('/records/risk/RK-004');
    expect(similarHref('decision', 'DC-002')).toBe('/governance?tab=decisions&decision=DC-002');
    expect(similarHref('risk', 'RK 1&x')).toBe('/records/risk/RK%201%26x');
  });
});
