// Search (decisions 71 and 196): items, risks, decisions and indicators by ID or name, forgiving
// slips of the keyboard (src/lib/fuzzy.ts). One query for the
// Search page and for the suggestions under the home page's search box (decision 193), read
// through row-level security as the person asking, so each finds only what they may see
// (counterparts: their reforms' items only).
import type pg from 'pg';
import { t, type Lang, type MessageKey } from '../i18n';
import { bestOf, matchRecord, prepareQuery, type Match } from './fuzzy';

/** Shorter text matches too much to be useful; longer is cut. */
export const MIN_QUERY = 2;
export const MAX_QUERY = 100;
/** The Search page lists at most this many records. */
export const SEARCH_LIMIT = 50;

export type SearchHit = {
  kind: string;
  id: string;
  name: string;
  reform: string | null;
  is_sample: boolean;
  /** Found only despite a slip of the keyboard (src/lib/fuzzy.ts). */
  close?: boolean;
};

/** The search text as the page and the suggestions use it: trimmed and cut to MAX_QUERY. */
export function cleanQuery(raw: string | null | undefined): string {
  return (raw ?? '').trim().slice(0, MAX_QUERY);
}

/** One record the reader may see, with every word it may be found by. */
export type SearchCandidate = SearchHit & { words: string };

/** The candidates in order of how well they match (decision 196): best first, then kind and ID. */
export function rankRecords(typed: string, candidates: readonly SearchCandidate[], limit: number = SEARCH_LIMIT): SearchHit[] {
  const query = prepareQuery(typed);
  const found: { hit: SearchHit; match: Match }[] = [];
  for (const c of candidates) {
    const match = matchRecord(query, { id: c.id, text: c.words });
    if (!match) continue;
    const { words: _words, ...hit } = c;
    found.push({ hit: { ...hit, close: match.close }, match });
  }
  return bestOf(found)
    .sort((a, b) => b.match.score - a.match.score || a.hit.kind.localeCompare(b.hit.kind) || a.hit.id.localeCompare(b.hit.id, undefined, { numeric: true }))
    .slice(0, Math.max(1, Math.min(limit, SEARCH_LIMIT)))
    .map((f) => f.hit);
}

/**
 * Records that match `q` (decision 196: a slip of the keyboard, a missing accent or a missing
 * hyphen in an ID still finds them), best first. Every record the reader may see is read through
 * row-level security and ranked here: the programme holds a few hundred, so this stays quick.
 * `lang` chooses an indicator's name. Nothing for text shorter than MIN_QUERY.
 */
export async function findRecords(db: pg.ClientBase, q: string, lang: Lang, limit: number = SEARCH_LIMIT): Promise<SearchHit[]> {
  const term = cleanQuery(q);
  if (term.length < MIN_QUERY) return [];
  const { rows } = await db.query<SearchCandidate>(
    `select i.object_type as kind, i.object_id as id, i.name, i.reform_id as reform, i.is_sample,
            i.name || ' ' || coalesce(i.institution, '') as words
       from v_delivery_items i
     union all
     select 'risk', k.risk_id, k.description, null, false, k.description from v_risk_register k
     union all
     select 'decision', d.decision_id, d.summary, null, false, d.summary from v_decision_log d
     union all
     select 'indicator', i.indicator_code, case when $1 = 'fr' and i.name_fr is not null then i.name_fr else i.name_en end, null, false,
            i.name_en || ' ' || coalesce(i.name_fr, '')
       from indicators i
     limit ${CANDIDATE_LIMIT}`,
    [lang],
  );
  return rankRecords(term, rows, limit);
}

/** A ceiling on the records read for one search, far above what the programme holds. */
const CANDIDATE_LIMIT = 5000;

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
