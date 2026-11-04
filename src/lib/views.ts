// Shared reads for the management views (spec 01 section 8): every view says how fresh the data
// is, and shows list values in the reader's language from lookup_values.
import type pg from 'pg';
import type { Lang } from '../i18n';

export type AsOf = { asOf: string | null; stale: number };

/** The most recent confirmed update, and how many open items are stale (spec 01 section 8). */
export async function dataAsOf(db: pg.ClientBase): Promise<AsOf> {
  const { rows } = await db.query<{ as_of: string | null; stale: number }>(
    `select max(coalesce(last_confirmed_at, updated_at))::text as as_of,
            count(*) filter (where is_stale and status not in ('complete', 'cancelled'))::int as stale
       from v_delivery_flags`,
  );
  return { asOf: rows[0]?.as_of ?? null, stale: rows[0]?.stale ?? 0 };
}

export type Labeller = (list: string, code: string | null) => string;

/** Labels for list values, falling back to the code itself. */
export async function loadLabels(db: pg.ClientBase, lists: string[], lang: Lang): Promise<Labeller> {
  const { rows } = await db.query<{ list_name: string; code: string; label_en: string; label_fr: string | null }>(
    'select list_name, code, label_en, label_fr from lookup_values where list_name = any ($1)',
    [lists],
  );
  const map = new Map(rows.map((r) => [`${r.list_name}:${r.code}`, lang === 'fr' && r.label_fr ? r.label_fr : r.label_en]));
  return (list, code) => (code === null ? '' : (map.get(`${list}:${code}`) ?? code));
}
