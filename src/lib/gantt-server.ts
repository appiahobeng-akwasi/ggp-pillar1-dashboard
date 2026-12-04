// The server side of changing the plan on the Gantt chart (decision 206): what the editor may
// move, what a change affects (in the reader's words), and sending it. Everything is read as the
// signed-in person, so row-level security decides what they see; the change goes through the
// gate and approval like any other update (CLAUDE.md rule 2).
import type pg from 'pg';
import { formatDate, t, type Lang, type MessageKey } from '../i18n';
import { approverCandidates, checkApproverChoice, type ApproverCandidate } from './approvers';
import {
  changeRows,
  daysBetween,
  editable,
  ganttImpact,
  itemKey,
  needsReason,
  type Change,
  type EditItem,
  type Effect,
  type GanttEdit,
  type Impact,
  type Plan,
  type StageInfo,
} from './gantt-edit';
import type { GanttKind } from './gantt';
import { withoutRowPrefix } from './gate/messages';
import type { GateRow } from './gate/types';
import { asUser } from './server-db';
import { isAdminRole, mayPropose } from './single-record-server';
import { makeLabeller, type LookupRow } from './views';
import { newFormToken, sendUpdate } from './updates';
import { loadWaitingFor, waitingForText } from './waiting-for';

type User = NonNullable<App.Locals['user']>;

export const PROGRAMME = 'programme';
/** The most characters kept of the reason for a change. */
export const MAX_REASON = 2000;

/** The items on one chart as the editor knows them: plan, place, and a milestone's stage. */
export async function loadEditItems(db: pg.PoolClient, chart: string): Promise<EditItem[]> {
  const { rows } = await db.query<{
    kind: GanttKind;
    id: string;
    name: string;
    start_date: string | null;
    due_date: string | null;
    status: string;
    version: string;
    deliverable_id: string | null;
    workstream_id: string | null;
    stage: string | null;
    gate: boolean;
  }>(
    `select v.object_type as kind, v.object_id as id, v.name, v.start_date::text as start_date, v.due_date::text as due_date, v.status,
            v.updated_at::text as version, v.deliverable_id, v.workstream_id, m.pathway_stage as stage, coalesce(m.is_decision_gate, false) as gate
       from v_delivery_items v
       left join milestones m on v.object_type = 'milestone' and m.milestone_id = v.object_id
      where v.status <> 'cancelled'
        and case when $1 = 'programme' then v.object_type = 'milestone' and v.reform_id is null else v.reform_id = $1 end`,
    [chart],
  );
  return rows.map((r) => ({
    kind: r.kind,
    id: r.id,
    name: r.name,
    // A milestone has no start: its one date is its planned date.
    start: r.kind === 'milestone' ? null : r.start_date,
    end: r.due_date,
    status: r.status,
    version: r.version,
    deliverableId: r.kind === 'workstream' ? null : r.deliverable_id,
    workstreamId: r.kind === 'deliverable' ? r.workstream_id : null,
    stage: r.stage,
    gate: r.gate,
  }));
}

/** A reform's stages in order, named in the reader's language. The programme chart has none. */
export async function loadStages(db: pg.PoolClient, chart: string, lang: Lang): Promise<StageInfo[]> {
  if (chart === PROGRAMME) return [];
  const { rows } = await db.query<StageInfo>(
    `select s.stage as code, case when $2 = 'fr' then ps.label_fr else ps.label_en end as label, ps.sort_order as "order",
            s.status, s.entry_date::text as entry, s.exit_date::text as exit
       from reform_stages s join pathway_stages ps on ps.code = s.stage
      where s.reform_id = $1 order by ps.sort_order`,
    [chart, lang],
  );
  return rows;
}

/**
 * Whether this person may send changes for the chart: the rule of user_can_submit() for
 * activities and milestones (rule B11), which the gate applies again when the change is sent.
 * An administrator may change any chart; a reform lead or a contributor only a reform in their
 * scope; the programme chart is for administrators only.
 */
export async function mayEditChart(db: pg.PoolClient, user: Pick<User, 'role'>, chart: string): Promise<boolean> {
  if (!mayPropose(user)) return false;
  if (isAdminRole(user)) return true;
  if (chart === PROGRAMME) return false;
  const { rows } = await db.query<{ ok: boolean }>('select $1 = any (my_reform_ids()) as ok', [chart]);
  return rows[0]?.ok === true;
}

/**
 * A change to an item waiting for approval, as the chart shows it (decision 208): the dates it
 * asks for (only those it changes), whether it is the person's own, when it was sent, and who it is
 * waiting for.
 */
export type WaitingChange = {
  start?: string | null;
  end?: string | null;
  mine: boolean;
  /** When it was sent, in milliseconds, to compare with a change kept on the device. */
  at: number;
  /** "Waiting for Mike Nkongolo"; null once approved and being applied. */
  waitingFor: string | null;
};

const DATE_TEXT = /^\d{4}-\d{2}-\d{2}$/;
const dateOrNull = (v: unknown): string | null => (typeof v === 'string' && DATE_TEXT.test(v) ? v : null);

/**
 * Items with a change waiting for approval, among those the person may see (row-level security
 * decides): for each item the newest such change, the person's own before anyone else's.
 */
export async function waitingItems(db: pg.PoolClient, chart: string, userId: string, lang: Lang): Promise<Map<string, WaitingChange>> {
  const { rows } = await db.query<{ k: string; submission_id: string; status: string; mine: boolean; at: number; kind: string; fields: Record<string, unknown> | null }>(
    `select distinct on (k.k) k.k, s.submission_id::text, s.status, s.submitted_by = $2 as mine,
            (extract(epoch from s.created_at) * 1000)::float8 as at, r.e ->> 'entity' as kind, r.e -> 'fields' as fields
       from submissions s
      cross join lateral jsonb_array_elements(s.payload -> 'rows') as r(e)
      cross join lateral (select (r.e ->> 'entity') || ':' || (r.e ->> 'id') as k) k
      where s.status in ('proposed', 'approved')
        and r.e ->> 'entity' in ('workstream', 'deliverable', 'activity', 'milestone')
        and case when $1 = 'programme' then cardinality(s.reform_ids) = 0 else $1 = any (s.reform_ids) end
      order by k.k, s.submitted_by = $2 desc, s.created_at desc`,
    [chart, userId],
  );
  const proposed = rows.filter((r) => r.status === 'proposed').map((r) => r.submission_id);
  const waitingFor = await loadWaitingFor(db, proposed);
  const found = new Map<string, WaitingChange>();
  for (const r of rows) {
    const fields = r.fields ?? {};
    const change: WaitingChange = { mine: r.mine, at: Number(r.at), waitingFor: null };
    if (r.kind !== 'milestone' && 'start_date' in fields) change.start = dateOrNull(fields['start_date']);
    const endName = r.kind === 'milestone' ? 'planned_date' : 'due_date';
    if (endName in fields) change.end = dateOrNull(fields[endName]);
    const who = waitingFor.get(r.submission_id);
    if (who) change.waitingFor = waitingForText(lang, who);
    found.set(r.k, change);
  }
  return found;
}

const TABLES: Record<GanttKind, { table: string; id: string; rag: (start: string, end: string) => string }> = {
  workstream: { table: 'workstreams', id: 'workstream_id', rag: (s, e) => `coalesce(t.rag_override, computed_rag(t.status, ${s}, ${e}, t.forecast_date, t.progress_pct))` },
  deliverable: { table: 'deliverables', id: 'deliverable_id', rag: (s, e) => `coalesce(t.rag_override, computed_rag(t.status, ${s}, ${e}, t.forecast_date, t.progress_pct))` },
  activity: { table: 'activities', id: 'activity_id', rag: (s, e) => `computed_rag(t.status, ${s}, ${e}, t.forecast_date, t.progress_pct)` },
  milestone: { table: 'milestones', id: 'milestone_id', rag: (_s, e) => `computed_rag(t.status, null, ${e}, t.forecast_date, null)` },
};

/**
 * The rating each item would have with its new plan, worked out by the same function that rates
 * it everywhere (computed_rag, CLAUDE.md rule 10), and the rating it has now. A rating set by
 * hand stays as it is.
 */
async function ratings(db: pg.PoolClient, plans: { item: EditItem; after: Plan }[]): Promise<Map<string, { from: string; to: string }>> {
  const found = new Map<string, { from: string; to: string }>();
  for (const { item, after } of plans) {
    const spec = TABLES[item.kind];
    // A milestone has no start: its rating looks at the planned date only.
    const milestone = item.kind === 'milestone';
    const { rows } = await db.query<{ now: string; next: string }>(
      `select ${milestone ? spec.rag('null', 't.planned_date') : spec.rag('t.start_date', 't.due_date')} as now,
              ${milestone ? spec.rag('null', '$2::date') : spec.rag('$2::date', '$3::date')} as next
         from ${spec.table} t where t.${spec.id} = $1`,
      milestone ? [item.id, after.end] : [item.id, after.start, after.end],
    );
    if (rows[0] && rows[0].now !== rows[0].next) found.set(itemKey(item), { from: rows[0].now, to: rows[0].next });
  }
  return found;
}

/** The edits matched to the items on the chart: unknown, closed or changed-since items are left out. */
function matchEdits(items: EditItem[], edits: GanttEdit[]): { plans: Map<string, Plan>; stale: string[] } {
  const byKey = new Map(items.map((i) => [itemKey(i), i]));
  const plans = new Map<string, Plan>();
  const stale: string[] = [];
  for (const edit of edits) {
    const item = byKey.get(itemKey(edit));
    if (!item || !editable(item)) continue;
    // Someone else changed it since the chart was drawn: the person must see the new dates first.
    if (item.version !== edit.version) {
      stale.push(item.id);
      continue;
    }
    plans.set(itemKey(edit), { start: item.kind === 'milestone' ? null : edit.start, end: edit.end });
  }
  return { plans, stale };
}

// ---- In words ---------------------------------------------------------------------------------

function span(lang: Lang, kind: GanttKind, plan: Plan): string {
  const d = (x: string | null) => (x ? formatDate(x, lang) : t(lang, 'gantt.edit.no_date'));
  return kind === 'milestone' ? d(plan.end) : t(lang, 'gantt.edit.span', { from: d(plan.start), to: d(plan.end) });
}

function days(lang: Lang, n: number): string {
  return t(lang, Math.abs(n) === 1 ? 'gantt.edit.day_one' : 'gantt.edit.day_many', { n: Math.abs(n) });
}

/** How far the item moved, in days: as a whole, or its start and end each. */
function shift(lang: Lang, change: Change): string {
  const { before, after } = change;
  const endDays = before.end && after.end ? daysBetween(before.end, after.end) : 0;
  const startDays = before.start && after.start ? daysBetween(before.start, after.start) : 0;
  if (endDays !== 0 && (change.item.kind === 'milestone' || startDays === endDays)) {
    return t(lang, endDays > 0 ? 'gantt.edit.moved_later' : 'gantt.edit.moved_earlier', { days: days(lang, endDays) });
  }
  const parts: string[] = [];
  if (startDays !== 0) parts.push(t(lang, startDays > 0 ? 'gantt.edit.starts_later' : 'gantt.edit.starts_earlier', { days: days(lang, startDays) }));
  if (endDays !== 0) parts.push(t(lang, endDays > 0 ? 'gantt.edit.ends_later' : 'gantt.edit.ends_earlier', { days: days(lang, endDays) }));
  return parts.join(' ');
}

const kindWord = (lang: Lang, kind: GanttKind) => t(lang, `gantt.edit.kind_${kind}` as MessageKey);

function effectText(lang: Lang, effect: Effect): string {
  const d = (x: string) => formatDate(x, lang);
  switch (effect.type) {
    case 'parent_end':
      return t(lang, 'gantt.edit.effect_parent_end', { item: effect.item.id, date: d(effect.newEnd), kind: kindWord(lang, effect.parent.kind), parent: effect.parent.id, name: effect.parent.name, parentEnd: d(effect.parentEnd) });
    case 'parent_start':
      return t(lang, 'gantt.edit.effect_parent_start', { item: effect.item.id, date: d(effect.newStart), kind: kindWord(lang, effect.parent.kind), parent: effect.parent.id, name: effect.parent.name, parentStart: d(effect.parentStart) });
    case 'children_outside':
      return t(lang, effect.children.length === 1 ? 'gantt.edit.effect_outside_one' : 'gantt.edit.effect_outside_many', {
        parent: effect.parent.id,
        name: effect.parent.name,
        n: effect.children.length,
        list: effect.children.map((c) => c.id).join(', '),
      });
    case 'stage_gate':
      return t(lang, 'gantt.edit.effect_stage_gate', { item: effect.item.id, n: effect.stage.order, stage: effect.stage.label });
    case 'stage_complete':
      return t(lang, 'gantt.edit.effect_stage_complete', { item: effect.item.id, n: effect.stage.order, stage: effect.stage.label });
    case 'after_stage_end':
      return t(lang, 'gantt.edit.effect_after_stage', { item: effect.item.id, n: effect.stage.order, stage: effect.stage.label, exit: d(effect.exit) });
  }
}

function extendLabel(lang: Lang, ext: Impact['extensions'][number]): string {
  const d = (x: string | null) => (x ? formatDate(x, lang) : '');
  const startMoves = ext.after.start !== ext.before.start;
  const endMoves = ext.after.end !== ext.before.end;
  if (startMoves && endMoves) return t(lang, 'gantt.edit.extend_both', { id: ext.item.id, from: d(ext.after.start), to: d(ext.after.end) });
  if (startMoves) return t(lang, 'gantt.edit.extend_start', { id: ext.item.id, date: d(ext.after.start) });
  return t(lang, 'gantt.edit.extend_end', { id: ext.item.id, date: d(ext.after.end) });
}

export type ReviewLine = { key: string; title: string; text: string; rating: string | null };
export type ReviewEffect = { text: string; tone: 'parent' | 'outside' | 'stage' | 'waiting'; extend: { key: string; label: string; rating: string | null } | null };
export type Review = {
  ok: true;
  token: string;
  headline: string;
  changes: ReviewLine[];
  effects: ReviewEffect[];
  needsReason: boolean;
  approvers: { id: string; label: string }[];
  /** Items someone else changed since the chart was drawn: the change cannot be sent until reloaded. */
  staleMessage: string | null;
};
export type ReviewProblem = { ok: false; message: string };

function approverLabel(lang: Lang, c: ApproverCandidate): string {
  return [c.name, [t(lang, `roles.${c.role}` as MessageKey), c.institution].filter(Boolean).join(', ')].join(' · ');
}

/** Everything the review step and the send step both need, read once. */
async function prepare(db: pg.PoolClient, chart: string, lang: Lang, edits: GanttEdit[]) {
  const items = await loadEditItems(db, chart);
  const stages = await loadStages(db, chart, lang);
  const { plans, stale } = matchEdits(items, edits);
  const impact = ganttImpact(items, plans, stages);
  return { impact, stale };
}

/** The rows a change becomes: the items moved, then the parents the person chose to move with them. */
export function rowsFor(impact: Impact, extend: string[], reason: string | null): GateRow[] {
  const kept = impact.extensions.filter((e) => extend.includes(itemKey(e.item)));
  return changeRows([...impact.changes, ...kept], reason);
}

/**
 * The review: what changed, what it affects and who may approve it, in the reader's language. The
 * approver list is worked out from every row the change could carry, the offered parents included.
 */
export async function reviewChange(user: User, lang: Lang, chart: string, edits: GanttEdit[]): Promise<Review | ReviewProblem> {
  const found = await asUser<ReviewProblem | { review: Review; rows: GateRow[] }>(user.claims, async (db) => {
    if (!(await mayEditChart(db, user, chart))) return { ok: false as const, message: t(lang, 'gantt.edit.not_allowed') };
    const { impact, stale } = await prepare(db, chart, lang, edits);
    const { rows: lookups } = await db.query<LookupRow>("select list_name, code, label_en, label_fr from lookup_values where list_name = 'rag'");
    const label = makeLabeller(lookups, lang);
    if (impact.changes.length === 0) {
      return { ok: false as const, message: stale.length > 0 ? t(lang, 'gantt.edit.stale', { ids: stale.join(', ') }) : t(lang, 'gantt.edit.nothing') };
    }
    const rated = await ratings(db, [...impact.changes, ...impact.extensions]);
    const rating = (key: string) => {
      const r = rated.get(key);
      return r ? t(lang, 'gantt.edit.rating', { from: label('rag', r.from), to: label('rag', r.to) }) : null;
    };
    const changes: ReviewLine[] = impact.changes.map((c) => ({
      key: itemKey(c.item),
      title: `${c.item.id} ${c.item.name}`,
      text: [t(lang, 'gantt.edit.now', { span: span(lang, c.item.kind, c.after) }), t(lang, 'gantt.edit.was', { span: span(lang, c.item.kind, c.before) }), shift(lang, c)].filter(Boolean).join(' '),
      rating: rating(itemKey(c.item)),
    }));
    const extensions = new Map(impact.extensions.map((e) => [itemKey(e.item), e]));
    const offered = new Set<string>();
    const effects: ReviewEffect[] = impact.effects.map((e) => {
      if (e.type === 'parent_end' || e.type === 'parent_start') {
        const key = itemKey(e.parent);
        const ext = extensions.get(key);
        // One checkbox per parent, on the first line that asks for it.
        const extend = ext && !offered.has(key) ? { key, label: extendLabel(lang, ext), rating: rating(key) } : null;
        offered.add(key);
        return { text: effectText(lang, e), tone: 'parent' as const, extend };
      }
      return { text: effectText(lang, e), tone: e.type === 'children_outside' ? ('outside' as const) : ('stage' as const), extend: null };
    });
    // A change of the person's own still waiting for an item moved here is replaced by this one
    // (decision 208), so they know before sending, and know its other details stay.
    const waiting = await waitingItems(db, chart, user.userId, lang);
    for (const c of impact.changes) {
      const mine = waiting.get(itemKey(c.item));
      if (!mine?.mine || mine.waitingFor === null) continue;
      effects.push({ text: t(lang, 'gantt.edit.effect_replaces', { id: c.item.id, waiting: mine.waitingFor }), tone: 'waiting', extend: null });
    }
    const n = impact.changes.length;
    const headline = [
      t(lang, n === 1 ? 'gantt.edit.headline_one' : 'gantt.edit.headline_many', { n }),
      t(lang, impact.affected === 0 ? 'gantt.edit.affects_none' : impact.affected === 1 ? 'gantt.edit.affects_one' : 'gantt.edit.affects_many', { n: impact.affected }),
    ].join(' ');
    const review: Review = {
      ok: true as const,
      token: newFormToken(),
      headline,
      changes,
      effects,
      needsReason: needsReason([...impact.changes, ...impact.extensions]),
      approvers: [],
      staleMessage: stale.length > 0 ? t(lang, 'gantt.edit.stale', { ids: stale.join(', ') }) : null,
    };
    return { review, rows: rowsFor(impact, impact.extensions.map((e) => itemKey(e.item)), 'review') };
  });
  if (!('review' in found)) return found;
  // Asked once this connection is back in the pool: the list takes a connection of its own, and
  // holding two at once would wait for ever with a pool of one.
  const candidates = await approverCandidates(user, found.rows);
  return { ...found.review, approvers: candidates.map((c) => ({ id: c.userId, label: approverLabel(lang, c) })) };
}

export type SendInput = { edits: GanttEdit[]; extend: string[]; reason: string | null; approver: string | null; token: string | null; submissionId: string | null };
/**
 * What the check found, by item. Other fields of an item (its owner, its next action) cannot be
 * changed on the chart, so each problem links to the item's page, where they can.
 */
export type Problem = { id: string | null; href: string | null; text: string };

export type SendResult =
  | { ok: true; approver: string | null; replaced: boolean }
  | { ok: false; message: string; problems: Problem[]; submissionId: string | null; field?: 'reason' | 'approver' };

/**
 * Sends the change: the moved items and the parents the person kept ticked, with the reason, to
 * the person they chose. The gate runs as for any update, and a refusal comes back in words.
 */
export async function sendChange(user: User, lang: Lang, chart: string, input: SendInput): Promise<SendResult> {
  const prepared = await asUser(user.claims, async (db) => {
    if (!(await mayEditChart(db, user, chart))) return null;
    return prepare(db, chart, lang, input.edits);
  });
  if (prepared === null) return { ok: false, message: t(lang, 'gantt.edit.not_allowed'), problems: [], submissionId: null };
  const { impact, stale } = prepared;
  if (stale.length > 0) return { ok: false, message: t(lang, 'gantt.edit.stale', { ids: stale.join(', ') }), problems: [], submissionId: null };
  if (impact.changes.length === 0) return { ok: false, message: t(lang, 'gantt.edit.nothing'), problems: [], submissionId: null };
  const kept = impact.extensions.filter((e) => input.extend.includes(itemKey(e.item)));
  const reason = input.reason?.trim().slice(0, MAX_REASON) || null;
  if (needsReason([...impact.changes, ...kept]) && reason === null) {
    return { ok: false, message: t(lang, 'gantt.edit.reason_missing'), problems: [], submissionId: input.submissionId, field: 'reason' };
  }
  const rows = rowsFor(impact, input.extend, reason);
  const candidates = await approverCandidates(user, rows);
  const problem = checkApproverChoice(input.approver, candidates);
  if (problem) return { ok: false, message: t(lang, `approver.${problem}` as MessageKey), problems: [], submissionId: input.submissionId, field: 'approver' };
  const approver = candidates.length > 0 ? input.approver : null;
  // Only dates change on the chart: a waiting change's other details are kept (decision 208).
  const sent = await sendUpdate(user, rows, input.submissionId, null, input.token, approver, { keepFields: true });
  if (sent.result.outcome === 'pass') return { ok: true, approver, replaced: sent.replaced > 0 };
  // The gate numbers rows in the order sent; the person knows them by the item's ID.
  const problems = sent.result.findings
    .filter((f) => f.severity !== 'fixed')
    .map((f): Problem => {
      const text = withoutRowPrefix(lang === 'fr' ? f.messageFr : f.messageEn);
      const row = f.rowRef !== null ? sent.rows[f.rowRef - 1] : undefined;
      return row?.id ? { id: row.id, href: `/items/${row.entity}/${encodeURIComponent(row.id)}`, text } : { id: null, href: null, text };
    });
  return { ok: false, message: t(lang, 'gantt.edit.rejected'), problems, submissionId: sent.submissionId };
}
