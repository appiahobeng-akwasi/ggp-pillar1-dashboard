// Search (decision 71): items, risks, decisions and indicators by ID or name. One query for the
// Search page and for the suggestions under the home page's search box (decision 193), read
// through row-level security as the person asking, so each finds only what they may see
// (counterparts: their reforms' items only).
import type pg from 'pg';
import { t, type Lang, type MessageKey } from '../i18n';

/** Shorter text matches too much to be useful; longer is cut. */
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
/** The Search page lists at most this many records. */
export const SEARCH_LIMIT = 50;

export type SearchHit = { kind: string; id: string; name: string; reform: string | null; is_sample: boolean };

/** The search text as the page and the suggestions use it: trimmed and cut to MAX_QUERY. */
export function cleanQuery(raw: string | null | undefined): string {
  return (raw ?? '').trim().slice(0, MAX_QUERY);
}

/**
 * Records whose ID or name holds `q`, an exact ID first, then IDs that start with it. `lang`
 * chooses an indicator's name. Nothing for text shorter than MIN_QUERY.
 */
export async function findRecords(db: pg.ClientBase, q: string, lang: Lang, limit: number = SEARCH_LIMIT): Promise<SearchHit[]> {
  const term = cleanQuery(q);
  if (term.length < MIN_QUERY) return [];
  const { rows } = await db.query<SearchHit>(
    `with term as (select lower($1) as t)
     select * from (
       select i.object_type as kind, i.object_id as id, i.name, i.reform_id as reform, i.is_sample
         from v_delivery_items i, term where position(t in lower(i.object_id || ' ' || i.name || ' ' || coalesce(i.institution, ''))) > 0
       union all
       select 'risk', k.risk_id, k.description, null, false from v_risk_register k, term where position(t in lower(k.risk_id || ' ' || k.description)) > 0
       union all
       select 'decision', d.decision_id, d.summary, null, false from v_decision_log d, term where position(t in lower(d.decision_id || ' ' || d.summary)) > 0
       union all
       select 'indicator', i.indicator_code, case when $2 = 'fr' and i.name_fr is not null then i.name_fr else i.name_en end, null, false
         from indicators i, term where position(t in lower(i.indicator_code || ' ' || i.name_en || ' ' || coalesce(i.name_fr, ''))) > 0
     ) found
     order by lower(id) = (select t from term) desc, position((select t from term) in lower(id)) = 1 desc, kind, id
     limit $3`,
    [term, lang, Math.max(1, Math.min(limit, SEARCH_LIMIT))],
  );
  return rows;
}

const DELIVERY = ['workstream', 'deliverable', 'activity', 'milestone'];

/** Where a record found opens: an item's page, or the panel of a risk, decision or indicator. */
export function hitHref(hit: Pick<SearchHit, 'kind' | 'id'>): string {
  const id = encodeURIComponent(hit.id);
  if (DELIVERY.includes(hit.kind)) return `/items/${hit.kind}/${id}`;
  if (hit.kind === 'risk') return `/risks?risk=${id}`;
  if (hit.kind === 'decision') return `/governance?decision=${id}`;
  return `/merl?indicator=${id}`;
}

/** The kind of record, in the reader's language ("Milestone", "Risk"). */
export function kindLabel(lang: Lang, kind: string): string {
  return DELIVERY.includes(kind) ? t(lang, `items.type_${kind}` as MessageKey) : t(lang, `search.kind_${kind}` as MessageKey);
}
