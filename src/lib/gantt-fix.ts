// What the check asks for, filled in on the Gantt chart itself (decision 209). A change of dates
// can fail the check on something the chart does not show: a delayed item with no blocker, an
// open item with no next action. Rather than send the person to the item's page and back, the
// review asks for that detail in place, and it goes with the new dates in the same update. Only
// details of the item's own update card can be given this way, and the gate checks them as always.
// Pure, so the server and the tests share it.
import type { GateRow } from './gate/types';
import { cardFields, formValue, isDeliveryEntity } from './item-rows';

/** The details the review can ask for, and the kind of box each one needs. */
export const FIXABLE = {
  next_action: 'long',
  blocker: 'long',
  comments: 'long',
  acceptance_criteria: 'long',
  owner_institution: 'text',
  forecast_date: 'date',
  status: 'select',
} as const;
export type FixInput = (typeof FIXABLE)[keyof typeof FIXABLE];

/** What the person typed, by item ("activity:AC-RA1-0002") and field. */
export type Fixes = Record<string, Record<string, string>>;

const MAX_ITEMS = 100;
export const MAX_FIX = 2000;
const KEY = /^(workstream|deliverable|activity|milestone):[A-Za-z0-9_.-]{1,40}$/;

/** The box the review shows for a field of an item, or null when the chart cannot take it. */
export function fixInput(entity: string, field: string | null): FixInput | null {
  if (field === null || !(field in FIXABLE) || !isDeliveryEntity(entity)) return null;
  // The fields of the item's own update card, as anyone who may send an update has them.
  if (!cardFields(entity, false).includes(field)) return null;
  return FIXABLE[field as keyof typeof FIXABLE];
}

/** The details as posted, checked: known items and fields, text only, and not too long. */
export function readFixes(value: unknown): Fixes {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const out: Fixes = {};
  for (const [key, fields] of Object.entries(value).slice(0, MAX_ITEMS)) {
    if (!KEY.test(key) || typeof fields !== 'object' || fields === null || Array.isArray(fields)) continue;
    const kept: Record<string, string> = {};
    for (const [field, v] of Object.entries(fields as Record<string, unknown>)) {
      if (field in FIXABLE && typeof v === 'string') kept[field] = v.slice(0, MAX_FIX);
    }
    if (Object.keys(kept).length > 0) out[key] = kept;
  }
  return out;
}

const blank = (v: unknown) => v === null || v === undefined || v === '';
const same = (a: unknown, b: unknown) => (blank(a) && blank(b)) || String(a) === String(b);

const rowKey = (row: GateRow) => `${row.entity}:${row.id ?? ''}`;

/**
 * The rows with the details put on the items they belong to. A detail goes only on an item the
 * change already carries, only for a field of its card, and only when it changes something:
 * a status left as it is, or a box left empty, is not a change. A row given nothing is returned
 * as it came.
 */
export function withFixes(rows: readonly GateRow[], fixes: Fixes, stored: ReadonlyMap<string, Record<string, unknown>>): GateRow[] {
  return rows.map((row) => {
    const key = rowKey(row);
    const given = row.op === 'update' ? fixes[key] : undefined;
    if (!given) return row;
    const record = stored.get(key) ?? {};
    const fields: Record<string, unknown> = { ...row.fields };
    let changed = false;
    for (const [field, raw] of Object.entries(given)) {
      if (fixInput(row.entity, field) === null) continue;
      const value = formValue(field, raw);
      if (same(value, record[field])) continue;
      fields[field] = value;
      changed = true;
    }
    return changed ? { ...row, fields } : row;
  });
}

/**
 * The rows to send: the change's own items with their details, and any item that a waiting change
 * of the person's carries along (decision 208) and that was given a detail too. The review checks
 * the change as it will go, carried items included, so it can ask for a detail on one of them;
 * that item is then sent as it waits, with the detail on top. `merged` is the change once it
 * replaces what waits. A carried item given nothing is left to the replacement, as before.
 */
export function rowsWithFixes(
  own: readonly GateRow[],
  merged: readonly GateRow[],
  fixes: Fixes,
  stored: ReadonlyMap<string, Record<string, unknown>>,
): GateRow[] {
  // A box starts from the item as the change will leave it (what waits, over what is stored), so
  // that is what an answer is compared with.
  const current = new Map(stored);
  for (const row of merged) current.set(rowKey(row), { ...(stored.get(rowKey(row)) ?? {}), ...row.fields });
  const mine = new Set(own.map(rowKey));
  const carried = merged.filter((row) => !mine.has(rowKey(row)));
  const given = withFixes(carried, fixes, current).filter((row, i) => row !== carried[i]);
  return [...withFixes(own, fixes, current), ...given];
}
