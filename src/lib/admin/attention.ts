// What the Data quality page asks an administrator to do (decision 163). The report's figures
// become a short to-do list, most pressing first: each item says what is wrong, why it matters and
// what to do, with the button or link that does it. Pure: no database, no i18n, so it is tested
// in tests/unit/attention.test.ts.
import type { Report, RuleRow } from './data-quality';

/** Each check once, its failures added up across months, with the most people it stopped in a month. */
export type RuleTotal = { ruleId: string; failures: number; users: number; pctOfActiveUsers: number | null };

export function ruleTotals(rules: RuleRow[]): RuleTotal[] {
  const all = new Map<string, RuleTotal>();
  for (const r of rules) {
    const seen = all.get(r.ruleId);
    const pct = r.pctOfActiveUsers === null ? (seen?.pctOfActiveUsers ?? null) : Math.max(seen?.pctOfActiveUsers ?? 0, r.pctOfActiveUsers);
    all.set(r.ruleId, { ruleId: r.ruleId, failures: (seen?.failures ?? 0) + r.failures, users: Math.max(seen?.users ?? 0, r.usersAffected), pctOfActiveUsers: pct });
  }
  return [...all.values()].sort((a, b) => b.failures - a.failures || a.ruleId.localeCompare(b.ruleId));
}

export type AttentionItem =
  /** The average score is under the pass mark: the period's headline problem. */
  | { kind: 'below_pass'; score: number; pass: number; rejects: number; attempts: number }
  /** Someone's recent updates keep failing: help them (a training notice), and see what they sent. */
  | { kind: 'coach'; userId: string; passes: number; window: number; rules: string[]; lastNoticeAt: string | null }
  /**
   * A check stops updates often. `unclear` when it stops a large share of the people sending
   * updates: the check, the template or the form may be the problem, not the people.
   */
  | { kind: 'rule'; ruleId: string; failures: number; users: number; unclear: boolean; pct: number | null }
  /** Items nobody has confirmed for 30 days. */
  | { kind: 'stale'; items: number; owners: number; oldestDays: number };

export type AttentionOptions = { pass: number; reviewPct: number; window: number; maxRules?: number };

/**
 * The to-do list, in order: the score, the people to help, the checks to look at, then stale
 * items. A check that is unclear for many people comes before the others, because fixing it helps
 * everyone at once.
 */
export function attentionItems(report: Pick<Report, 'headline' | 'training' | 'rules' | 'stale'>, options: AttentionOptions): AttentionItem[] {
  const items: AttentionItem[] = [];
  const { headline } = report;
  if (headline.averageScore !== null && headline.averageScore < options.pass) {
    items.push({ kind: 'below_pass', score: headline.averageScore, pass: options.pass, rejects: headline.rejects, attempts: headline.attempts });
  }
  for (const flag of report.training) {
    items.push({ kind: 'coach', userId: flag.userId, passes: flag.passes, window: options.window, rules: flag.topRules, lastNoticeAt: flag.lastNoticeAt });
  }
  const rules = ruleTotals(report.rules)
    .filter((r) => r.failures > 0)
    .map((r) => ({ ...r, unclear: r.pctOfActiveUsers !== null && r.pctOfActiveUsers > options.reviewPct }));
  const ordered = [...rules.filter((r) => r.unclear), ...rules.filter((r) => !r.unclear)].slice(0, options.maxRules ?? 3);
  for (const r of ordered) items.push({ kind: 'rule', ruleId: r.ruleId, failures: r.failures, users: r.users, unclear: r.unclear, pct: r.pctOfActiveUsers });
  const staleItems = report.stale.reduce((n, s) => n + s.items, 0);
  if (staleItems > 0) {
    items.push({ kind: 'stale', items: staleItems, owners: report.stale.length, oldestDays: Math.max(...report.stale.map((s) => s.oldestDays)) });
  }
  return items;
}

/**
 * Where a check's problem is usually put right, for the few checks that point at records rather
 * than at how an update was written. The link takes the administrator to those records.
 */
export const FIX_PLACES: Record<string, { href: string; label: 'no_owner' }> = {
  B08: { href: '/my-items?tab=reforms&no_owner=1', label: 'no_owner' },
};
