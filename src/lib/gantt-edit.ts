// Changing the plan on the Gantt chart (decision 206). A person who may update a reform drags its
// bars and diamonds to new dates; nothing is written until the change is approved (CLAUDE.md rule
// 2). Before sending, the chart says what else the change affects: a deliverable or workstream the
// item now runs past, items a shortened deliverable no longer holds, and the stage a milestone
// belongs to. Everything here is pure, so the page, the server and the editing script share it.
import { dateAt, type GanttKind, type GanttScale } from './gantt';
import type { GateRow } from './gate/types';

/** The planned dates of an item: a milestone has no start, and its end is its planned date. */
export type Plan = { start: string | null; end: string | null };

/** An item as the editor knows it: its plan, where it sits, and for a milestone its stage. */
export type EditItem = {
  kind: GanttKind;
  id: string;
  name: string;
  start: string | null;
  /** The due date; for a milestone, its planned date. */
  end: string | null;
  status: string;
  /** updated_at as text: sent back so an item changed by someone else in between is caught (W10). */
  version: string;
  deliverableId: string | null;
  workstreamId: string | null;
  /** The pathway stage a milestone belongs to, and whether it is that stage's decision gate. */
  stage: string | null;
  gate: boolean;
};

/** One item's new plan, as the editing script posts it. */
export type GanttEdit = { kind: GanttKind; id: string; start: string | null; end: string | null; version: string };

/** A reform's stage, for what a moved milestone means for it. */
export type StageInfo = { code: string; label: string; order: number; status: string; entry: string | null; exit: string | null };

/** The most items one change may carry. */
export const MAX_EDITS = 50;

const KINDS: readonly GanttKind[] = ['workstream', 'deliverable', 'activity', 'milestone'];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date written YYYY-MM-DD. */
export function isDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DATE.exec(value);
  if (!match) return false;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return d.toISOString().slice(0, 10) === value;
}

/** The date `days` after (or before) a date. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * The day a bar's edge stands for when it is dropped at x. The left edge is the start of the first
 * day and the right edge the end of the last day, so the edge goes to the nearest day boundary:
 * for 'start' the day that begins there, for 'end' the day that ends there. Kept on the chart.
 */
export function edgeDate(scale: GanttScale, x: number, side: 'start' | 'end'): string {
  const day = dateAt(scale, x);
  const from = scale.x(day) ?? 0;
  const to = scale.xEnd(day) ?? from;
  const nearerItsEnd = x - from > to - x;
  if (side === 'start') {
    const last = dateAt(scale, scale.width);
    return nearerItsEnd && day < last ? addDays(day, 1) : day;
  }
  const first = dateAt(scale, 0);
  return nearerItsEnd || day <= first ? day : addDays(day, -1);
}

/** Days from a to b (negative when b is earlier). */
export function daysBetween(a: string, b: string): number {
  const ms = (s: string) => {
    const [y, m, d] = s.split('-').map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** Work that is done or cancelled keeps its dates: only open items move on the chart. */
export function editable(item: { kind: string; status: string }): boolean {
  return (KINDS as readonly string[]).includes(item.kind) && item.status !== 'complete' && item.status !== 'cancelled';
}

export function planOf(item: Pick<EditItem, 'start' | 'end'>): Plan {
  return { start: item.start, end: item.end };
}

/** The whole item moved by some days: start and end together, so its length stays the same. */
export function moveBy(plan: Plan, days: number): Plan {
  return { start: plan.start === null ? null : addDays(plan.start, days), end: plan.end === null ? null : addDays(plan.end, days) };
}

/** A new start; it never passes the end (rule B06), so a bar dragged too far stops at one day. */
export function withStart(plan: Plan, start: string): Plan {
  return { start: plan.end !== null && start > plan.end ? plan.end : start, end: plan.end };
}

/** A new end; it never comes before the start. */
export function withEnd(plan: Plan, end: string): Plan {
  return { start: plan.start, end: plan.start !== null && end < plan.start ? plan.start : end };
}

export function samePlan(a: Plan, b: Plan): boolean {
  return a.start === b.start && a.end === b.end;
}

/** The date field the planned end is stored in: a milestone's planned date, every other item's due date. */
export function endField(kind: GanttKind): 'planned_date' | 'due_date' {
  return kind === 'milestone' ? 'planned_date' : 'due_date';
}

/**
 * The fields a new plan changes, named as the records name them. The end needs a reason (rule
 * B17), the start does not.
 */
export function dateFields(kind: GanttKind, before: Plan, after: Plan): Record<string, string | null> {
  const fields: Record<string, string | null> = {};
  if (kind !== 'milestone' && after.start !== before.start) fields['start_date'] = after.start;
  if (after.end !== before.end) fields[endField(kind)] = after.end;
  return fields;
}

export function endMoves(before: Plan, after: Plan): boolean {
  return before.end !== after.end;
}

/** A change to one item: the item as stored, and its new plan. */
export type Change = { item: EditItem; before: Plan; after: Plan };

/**
 * The update the change becomes: one row per item, in the order given, each carrying the version
 * it was changed from. Every row whose planned end moves carries the reason (rule B17); one reason
 * is given for the whole change.
 */
export function changeRows(changes: Change[], reason: string | null): GateRow[] {
  return changes.map(({ item, before, after }) => {
    const fields: Record<string, unknown> = dateFields(item.kind, before, after);
    if (endMoves(before, after) && reason) fields['date_change_reason'] = reason;
    return { entity: item.kind, op: 'update', id: item.id, fields, base_updated_at: item.version };
  });
}

/**
 * The edits as posted, checked: known kinds, real dates, a start on or before the end, a version,
 * each item once, and at most MAX_EDITS. Null when anything is wrong, so a bad post changes nothing.
 */
export function readEdits(value: unknown): GanttEdit[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_EDITS) return null;
  const seen = new Set<string>();
  const edits: GanttEdit[] = [];
  for (const raw of value) {
    if (typeof raw !== 'object' || raw === null) return null;
    const e = raw as Record<string, unknown>;
    if (!(KINDS as readonly unknown[]).includes(e['kind']) || typeof e['id'] !== 'string' || e['id'].length === 0 || e['id'].length > 40) return null;
    if (typeof e['version'] !== 'string' || e['version'].length > 60) return null;
    const start = e['start'] === null || e['start'] === undefined ? null : e['start'];
    const end = e['end'] === null || e['end'] === undefined ? null : e['end'];
    if ((start !== null && !isDate(start)) || (end !== null && !isDate(end))) return null;
    if (start !== null && end !== null && start > end) return null;
    if (e['kind'] === 'milestone' && start !== null) return null;
    const key = `${e['kind']}:${e['id']}`;
    if (seen.has(key)) return null;
    seen.add(key);
    edits.push({ kind: e['kind'] as GanttKind, id: e['id'], start: start as string | null, end: end as string | null, version: e['version'] });
  }
  return edits;
}

// ---- What a change affects --------------------------------------------------------------------

export type Ref = { kind: GanttKind; id: string; name: string };

export type Effect =
  /** The item now ends after its deliverable or workstream: offered to move the parent's end too. */
  | { type: 'parent_end'; item: Ref; parent: Ref; parentEnd: string; newEnd: string }
  /** The item now starts before its parent: offered to move the parent's start too. */
  | { type: 'parent_start'; item: Ref; parent: Ref; parentStart: string; newStart: string }
  /** A deliverable or workstream the person changed no longer spans some of its items. */
  | { type: 'children_outside'; parent: Ref; children: Ref[] }
  /** A stage's decision gate moved: when the stage can be completed moves with it. */
  | { type: 'stage_gate'; item: Ref; stage: StageInfo }
  /** A milestone of a stage that is already complete moved. */
  | { type: 'stage_complete'; item: Ref; stage: StageInfo }
  /** A milestone now falls after the date its stage ended or is due to end. */
  | { type: 'after_stage_end'; item: Ref; stage: StageInfo; exit: string };

/** A parent the chart offers to move with its item, so the plan still holds together. */
export type Extension = { item: EditItem; before: Plan; after: Plan };

export type Impact = { changes: Change[]; effects: Effect[]; extensions: Extension[]; affected: number };

const ref = (item: EditItem): Ref => ({ kind: item.kind, id: item.id, name: item.name });
export const itemKey = (item: { kind: string; id: string }): string => `${item.kind}:${item.id}`;

/** Where an item sits: an activity or milestone under its deliverable, a deliverable under its workstream. */
function parentOf(item: EditItem, byKey: Map<string, EditItem>): EditItem | undefined {
  if ((item.kind === 'activity' || item.kind === 'milestone') && item.deliverableId) return byKey.get(`deliverable:${item.deliverableId}`);
  if (item.kind === 'deliverable' && item.workstreamId) return byKey.get(`workstream:${item.workstreamId}`);
  return undefined;
}

function childrenOf(parent: EditItem, items: EditItem[]): EditItem[] {
  if (parent.kind === 'deliverable') return items.filter((i) => (i.kind === 'activity' || i.kind === 'milestone') && i.deliverableId === parent.id);
  if (parent.kind === 'workstream') return items.filter((i) => i.kind === 'deliverable' && i.workstreamId === parent.id);
  return [];
}

/** The span an item covers on the chart: a milestone is one day. */
const spanOf = (plan: Plan): { from: string | null; to: string | null } => ({ from: plan.start ?? plan.end, to: plan.end ?? plan.start });

/**
 * What the edits change and what else they affect. `items` are the items on the chart (what the
 * person may see); `edits` their new plans by itemKey. Parents a moved item now runs past are
 * offered as extensions, and a parent's own parent in turn, so the plan holds together; a parent
 * the person moved themselves is never overruled, only reported.
 */
export function ganttImpact(items: EditItem[], edits: Map<string, Plan>, stages: StageInfo[]): Impact {
  const byKey = new Map(items.map((i) => [itemKey(i), i]));
  const changes: Change[] = [];
  for (const [key, after] of edits) {
    const item = byKey.get(key);
    if (!item || !editable(item)) continue;
    const before = planOf(item);
    if (!samePlan(before, after)) changes.push({ item, before, after });
  }
  const planned = new Map<string, Plan>(changes.map((c) => [itemKey(c.item), c.after]));
  const planFor = (item: EditItem) => planned.get(itemKey(item)) ?? planOf(item);
  const edited = new Set(changes.map((c) => itemKey(c.item)));

  const effects: Effect[] = [];
  const extensions = new Map<string, Extension>();
  // Walk up from each moved item; an extended parent is checked against its own parent in turn.
  const queue: EditItem[] = changes.map((c) => c.item);
  while (queue.length > 0) {
    const item = queue.shift()!;
    const parent = parentOf(item, byKey);
    if (!parent || edited.has(itemKey(parent)) || !editable(parent)) continue;
    const span = spanOf(planFor(item));
    const current = planFor(parent);
    let next = current;
    if (span.to !== null && current.end !== null && span.to > current.end) {
      effects.push({ type: 'parent_end', item: ref(item), parent: ref(parent), parentEnd: current.end, newEnd: span.to });
      next = { ...next, end: span.to };
    }
    if (span.from !== null && current.start !== null && span.from < current.start) {
      effects.push({ type: 'parent_start', item: ref(item), parent: ref(parent), parentStart: current.start, newStart: span.from });
      next = { ...next, start: span.from };
    }
    if (!samePlan(next, current)) {
      planned.set(itemKey(parent), next);
      extensions.set(itemKey(parent), { item: parent, before: planOf(parent), after: next });
      queue.push(parent);
    }
  }

  // A parent the person moved: the items it no longer spans.
  for (const change of changes) {
    if (change.item.kind !== 'deliverable' && change.item.kind !== 'workstream') continue;
    const { start, end } = change.after;
    const outside = childrenOf(change.item, items).filter((child) => {
      const s = spanOf(planFor(child));
      return (start !== null && s.from !== null && s.from < start) || (end !== null && s.to !== null && s.to > end);
    });
    if (outside.length > 0) effects.push({ type: 'children_outside', parent: ref(change.item), children: outside.map(ref) });
  }

  // A moved milestone and its stage: a gate, a stage already complete, or past the stage's end.
  const stageByCode = new Map(stages.map((s) => [s.code, s]));
  for (const change of changes) {
    const { item } = change;
    if (item.kind !== 'milestone' || item.stage === null) continue;
    const stage = stageByCode.get(item.stage);
    if (!stage) continue;
    if (stage.status === 'complete') effects.push({ type: 'stage_complete', item: ref(item), stage });
    else if (item.gate) effects.push({ type: 'stage_gate', item: ref(item), stage });
    else if (stage.exit !== null && change.after.end !== null && change.after.end > stage.exit) effects.push({ type: 'after_stage_end', item: ref(item), stage, exit: stage.exit });
  }

  // Everything else touched: parents, items outside a parent, and stages, each counted once.
  const others = new Set<string>();
  for (const e of effects) {
    if (e.type === 'parent_end' || e.type === 'parent_start') others.add(itemKey(e.parent));
    else if (e.type === 'children_outside') for (const c of e.children) others.add(itemKey(c));
    else others.add(`stage:${e.stage.code}`);
  }
  for (const key of edited) others.delete(key);
  return { changes, effects, extensions: [...extensions.values()], affected: others.size };
}

/** True when any row of the change moves a planned end, so a reason is needed (rule B17). */
export function needsReason(changes: Change[]): boolean {
  return changes.some((c) => endMoves(c.before, c.after));
}
