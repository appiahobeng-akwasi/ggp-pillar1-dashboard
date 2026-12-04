// One waiting change per item for each sender (decision 208). When someone sends a change to an
// item while their earlier change to it is still waiting for approval, the new one replaces the
// earlier one: the approver sees one request, the latest, and nobody has to withdraw anything by
// hand. Nothing waiting is lost on the way: the parts of the earlier request the new one does not
// redo (other items, evidence) travel with the new one. The gate checks everything sent, as always.
import type { GateRow } from './gate/types';

/** One of the sender's requests still waiting for approval, oldest first, and who it was sent to. */
export type Waiting = { submissionId: string; rows: GateRow[]; approver: string | null };

export type Replacement = {
  /** What to send: the new rows first, then what is kept from the requests it replaces. */
  rows: GateRow[];
  /** The waiting requests the new one replaces, once it passes the checks. */
  replaces: string[];
  /** A waiting request that is exactly this change, sent to the same person: nothing new is sent. */
  sameAs: string | null;
};

/**
 * How a new change replaces a waiting one.
 *
 * keepFields: the form shows only some fields (the Gantt chart's dates), so the other details of a
 * waiting change to the same item (its blocker, its owner) are kept, with the new values on top.
 * seen: the waiting requests the form showed in full (the update card). It sends the whole change,
 * so a field it no longer carries was taken out on purpose. A waiting request it did not show (sent
 * from another tab after the card opened, or for someone else) keeps its details all the same:
 * nothing the sender never saw is dropped.
 */
export type Replace = { keepFields: boolean; seen?: readonly string[] };

export const itemKeyOf = (row: GateRow): string => `${row.entity}:${row.id ?? ''}`;

/**
 * An update that changes something. "Nothing changed" (an update with no fields) confirms the item
 * as it stands, so it never replaces a change that is waiting.
 */
const changes = (row: GateRow): boolean => row.op === 'update' && typeof row.id === 'string' && row.id !== '' && Object.keys(row.fields ?? {}).length > 0;

/** The same value written the same way, whatever the order of its keys. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** The same rows, in any order. */
export function sameRows(a: readonly GateRow[], b: readonly GateRow[]): boolean {
  if (a.length !== b.length) return false;
  const left = a.map(canonical).sort();
  const right = b.map(canonical).sort();
  return left.every((row, i) => row === right[i]);
}

/**
 * The change to send in place of the sender's waiting ones.
 *
 * approver: who the new change is sent to (null: anyone who may approve it). keepFields and seen:
 * see Replace.
 */
export function replaceWaiting(rows: readonly GateRow[], waiting: readonly Waiting[], options: Replace & { approver: string | null }): Replacement {
  const touched = new Set(rows.filter(changes).map(itemKeyOf));
  const relevant = waiting.filter((w) => w.rows.some((r) => changes(r) && touched.has(itemKeyOf(r))));
  if (relevant.length === 0) return { rows: [...rows], replaces: [], sameAs: null };

  const keeps = (w: Waiting) => options.keepFields || (options.seen !== undefined && !options.seen.includes(w.submissionId));
  const out: GateRow[] = rows.map((row) => {
    if (!changes(row)) return row;
    // Oldest first, so the latest waiting value of a field wins, and the new change over all.
    const kept: Record<string, unknown> = {};
    for (const w of relevant) if (keeps(w)) for (const r of w.rows) if (changes(r) && itemKeyOf(r) === itemKeyOf(row)) Object.assign(kept, r.fields);
    return Object.keys(kept).length === 0 ? row : { ...row, fields: { ...kept, ...row.fields } };
  });
  const seen = new Set(out.map(canonical));
  for (const w of relevant) {
    for (const r of w.rows) {
      // The new change redoes this item; anything else waiting with it comes along.
      if (changes(r) && touched.has(itemKeyOf(r))) continue;
      const key = canonical(r);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(r);
    }
  }
  // Sent to someone else this time, it is a new request, even with the same details.
  const same = relevant.find((w) => w.approver === options.approver && sameRows(w.rows, out));
  return { rows: out, replaces: relevant.map((w) => w.submissionId), sameAs: same?.submissionId ?? null };
}
