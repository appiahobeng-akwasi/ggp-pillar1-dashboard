// Data quality's Needs attention as a to-do list (decision 163): what goes on it, in what order.
import { describe, expect, it } from 'vitest';
import { attentionItems, FIX_PLACES, ruleTotals } from '../../src/lib/admin/attention';
import type { Report, RuleRow } from '../../src/lib/admin/data-quality';
import { RULE_SET_V1 } from '../../src/lib/gate/rules';

const OPTIONS = { pass: RULE_SET_V1.threshold, reviewPct: 30, window: 5 };
const rule = (ruleId: string, month: string, failures: number, usersAffected: number, pctOfActiveUsers: number | null): RuleRow => ({
  month,
  ruleId,
  tier: 'blocking',
  failures,
  usersAffected,
  pctOfActiveUsers,
  exampleEn: '',
  exampleFr: '',
});
const headline = (averageScore: number | null, rejects = 0, attempts = 0) => ({ attempts, firstAttempts: attempts, firstTimePassRate: null, averageScore, rejects });
const empty: Pick<Report, 'headline' | 'training' | 'rules' | 'stale'> = { headline: headline(null), training: [], rules: [], stale: [] };

describe('ruleTotals', () => {
  it('adds a check up across months, keeps the most people in one month and the highest share', () => {
    const totals = ruleTotals([rule('B08', '2026-10', 2, 1, 10), rule('B08', '2026-11', 3, 2, 40), rule('B04', '2026-11', 1, 1, null)]);
    expect(totals).toEqual([
      { ruleId: 'B08', failures: 5, users: 2, pctOfActiveUsers: 40 },
      { ruleId: 'B04', failures: 1, users: 1, pctOfActiveUsers: null },
    ]);
  });
});

describe('attentionItems', () => {
  it('is empty when nothing needs doing', () => {
    expect(attentionItems(empty, OPTIONS)).toEqual([]);
    expect(attentionItems({ ...empty, headline: headline(OPTIONS.pass, 0, 4) }, OPTIONS)).toEqual([]);
  });

  it('puts the score first, then the people to help, the checks, then stale items: the screen Mike reviewed', () => {
    const items = attentionItems(
      {
        headline: headline(68.3, 12, 18),
        training: [{ userId: 'u1', passes: 2, topRules: ['B08'], lastNoticeAt: null }],
        rules: [rule('B08', '2026-11', 1, 1, 10)],
        stale: [
          { personId: 'p1', name: 'A', items: 2, oldestDays: 41 },
          { personId: 'p2', name: 'B', items: 1, oldestDays: 33 },
        ],
      },
      OPTIONS,
    );
    expect(items.map((i) => i.kind)).toEqual(['below_pass', 'coach', 'rule', 'stale']);
    expect(items[0]).toEqual({ kind: 'below_pass', score: 68.3, pass: OPTIONS.pass, rejects: 12, attempts: 18 });
    expect(items[1]).toMatchObject({ kind: 'coach', userId: 'u1', passes: 2, window: 5, rules: ['B08'] });
    expect(items[2]).toMatchObject({ kind: 'rule', ruleId: 'B08', unclear: false });
    expect(items[3]).toEqual({ kind: 'stale', items: 3, owners: 2, oldestDays: 41 });
  });

  it('lists a check that stops many people first, as unclear, and at most three checks', () => {
    const items = attentionItems(
      { ...empty, rules: [rule('B01', '2026-11', 9, 2, 10), rule('B02', '2026-11', 5, 1, 5), rule('Q03', '2026-11', 2, 4, 45), rule('Q04', '2026-11', 1, 1, 5)] },
      OPTIONS,
    );
    expect(items.map((i) => (i.kind === 'rule' ? `${i.ruleId}${i.unclear ? '!' : ''}` : i.kind))).toEqual(['Q03!', 'B01', 'B02']);
  });

  it('leaves out checks that did not fail', () => {
    expect(attentionItems({ ...empty, rules: [rule('B01', '2026-11', 0, 0, 0)] }, OPTIONS)).toEqual([]);
  });
});

describe('FIX_PLACES', () => {
  it('names only checks the rule set has', () => {
    const ids = new Set(RULE_SET_V1.rules.map((r) => r.id));
    for (const id of Object.keys(FIX_PLACES)) expect(ids.has(id)).toBe(true);
  });

  it('sends B08 to the items with no named owner, not to the whole exception list', () => {
    expect(FIX_PLACES['B08']?.href).toBe('/my-items?tab=reforms&no_owner=1');
  });
});
