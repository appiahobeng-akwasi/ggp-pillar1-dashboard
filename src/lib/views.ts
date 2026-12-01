// Shared reads for the management views (spec 01 section 8): every view says how fresh the data
// is, and shows list values in the reader's language from lookup_values.
import type pg from 'pg';
import type { Lang } from '../i18n';

/** What a view's freshness date measures (decision 92): each view says how fresh its own data is. */
export type AsOfKind = 'delivery' | 'risks' | 'merl' | 'governance' | 'portfolio';
export type AsOf = { kind: AsOfKind; asOf: string | null; period?: string | null; stale: number };

/**
 * How fresh a view's data is (spec 01 section 8, decision 92). Delivery: the most recent
 * confirmation (last_confirmed_at only: an ordinary edit is not a confirmation). Risks, MERL,
 * governance and portfolio use their own records. The stale count is always the delivery
 * items not confirmed for over 30 days.
 */
export async function dataAsOf(db: pg.ClientBase, kind: AsOfKind = 'delivery'): Promise<AsOf> {
  // Single round-trip query for both stale count and view-specific freshness timestamp.
  const ownExpr = {
    delivery: 'd.confirmed as as_of, null::text as period',
    risks: "(select max(updated_at)::text from v_risk_register where status <> 'closed') as as_of, null::text as period",
    merl: "(select max(approved_at)::text from indicator_values where approval_status = 'approved') as as_of, (select max(period_end)::text from indicator_values where approval_status = 'approved') as period",
    governance: 'greatest((select max(updated_at) from v_decision_log), (select max(updated_at) from adaptations))::text as as_of, null::text as period',
    portfolio: '(select max(assessment_date)::text from readiness_assessments) as as_of, null::text as period',
  }[kind];
  const { rows } = await db.query<{ as_of: string | null; period: string | null; stale: number }>(
    `with d as (
       select max(last_confirmed_at)::text as confirmed,
              count(*) filter (where is_stale and status not in ('complete', 'cancelled'))::int as stale
         from v_delivery_flags
     )
     select ${ownExpr}, d.stale from d`,
  );
  const row = rows[0];
  return kind === 'delivery'
    ? { kind, asOf: row?.as_of ?? null, stale: row?.stale ?? 0 }
    : { kind, asOf: row?.as_of ?? null, period: row?.period ?? null, stale: row?.stale ?? 0 };
}

export type Labeller = (list: string, code: string | null) => string;

export type LookupRow = { list_name: string; code: string; label_en: string; label_fr: string | null };

/** Builds a labeller from already-fetched lookup_values rows. */
export function makeLabeller(rows: LookupRow[], lang: Lang): Labeller {
  const map = new Map(rows.map((r) => [`${r.list_name}:${r.code}`, lang === 'fr' && r.label_fr ? r.label_fr : r.label_en]));
  return (list, code) => (code === null ? '' : (map.get(`${list}:${code}`) ?? code));
}

/** Labels for list values, falling back to the code itself. */
export async function loadLabels(db: pg.ClientBase, lists: string[], lang: Lang): Promise<Labeller> {
  const { rows } = await db.query<LookupRow>(
    'select list_name, code, label_en, label_fr from lookup_values where list_name = any ($1)',
    [lists],
  );
  return makeLabeller(rows, lang);
}
