// Possible duplicates of a risk or decision (decision 180): the records already there whose
// wording is closest, for a warning while someone writes a new one and for the approver. The
// database compares the wording (migration 0044) as the person asking, so only records they may
// read are suggested. A suggestion is never acted on by itself: the person decides.
import type pg from 'pg';

export const SIMILAR_KINDS = ['risk', 'decision'] as const;
export type SimilarKind = (typeof SIMILAR_KINDS)[number];
export const isSimilarKind = (value: unknown): value is SimilarKind => typeof value === 'string' && (SIMILAR_KINDS as readonly string[]).includes(value);

/** Shorter text says too little to compare; longer is cut, as the form allows 2,000 characters. */
export const MIN_TEXT = 12;
export const MAX_TEXT = 2000;
/** A shown text is cut to this, so the warning stays short. */
const SHOWN = 160;

/** `status` is the status's label in the reader's language. */
export type SimilarRecord = { id: string; text: string; status: string; reforms: string[]; href: string };

/** The field that holds a record's wording. */
export const TEXT_FIELD: Record<SimilarKind, string> = { risk: 'description', decision: 'summary' };

/** Where a suggested record opens: a risk's own page, a decision's panel on Decisions and actions. */
export const similarHref = (kind: SimilarKind, id: string): string =>
  kind === 'risk' ? `/records/risk/${encodeURIComponent(id)}` : `/governance?tab=decisions&decision=${encodeURIComponent(id)}`;

const cut = (text: string) => (text.length > SHOWN ? `${text.slice(0, SHOWN - 1).trimEnd()}…` : text);

/** Up to three records worded like `text`, closest first; none for text too short to compare. */
export async function findSimilar(db: pg.ClientBase, kind: SimilarKind, text: string, lang: 'en' | 'fr', exclude: string | null = null): Promise<SimilarRecord[]> {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
  if (clean.length < MIN_TEXT) return [];
  const { rows } = await db.query<{ record_id: string; record_text: string; status: string; reforms: string[] }>(
    `select s.record_id, s.record_text, s.reforms,
            coalesce((select case when $4 = 'fr' then coalesce(l.label_fr, l.label_en) else l.label_en end
                        from lookup_values l where l.list_name = $1 || '_status' and l.code = s.status), s.status) as status
       from similar_records($1, $2, $3, 3) s`,
    [kind, clean, exclude, lang],
  );
  return rows.map((r) => ({ id: r.record_id, text: cut(r.record_text), status: r.status, reforms: r.reforms, href: similarHref(kind, r.record_id) }));
}
