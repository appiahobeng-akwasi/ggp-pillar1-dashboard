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
import { assertRuleSetSupported, runGate } from './gate/engine';
import { parseRuleSet } from './gate/rules';
import type { Finding, GateRow } from './gate/types';
import { loadGateContext } from './gate-server/context';
import { fixInput, rowsWithFixes, type FixInput, type Fixes } from './gantt-fix';
import { isDeliveryEntity } from './item-rows';
import { loadItem } from './items';
import { asUser, inServerTransaction } from './server-db';
import { isAdminRole, mayPropose } from './single-record-server';
import { makeLabeller, type LookupRow } from './views';
import { newFormToken, rowsAfterReplacement, sendUpdate } from './updates';
import { loadWaitingFor, waitingForText } from './waiting-for';

type User = NonNullable<App.Locals['user']>;

export const PROGRAMME = 'programme';
/** The most characters kept of the reason for a change. */
export const MAX_REASON = 2000;

/**
 * Whether this person may send changes for the chart: the rule of user_can_submit() for
 * activities and milestones (rule B11), which the gate applies again when the change is sent.
 * An administrator may change any chart; a reform lead or a contributor only a reform in their
 * scope; the programme chart is for administrators only.
 */
async function mayEditChart(db: pg.PoolClient, user: Pick<User, 'role'>, chart: string): Promise<boolean> {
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

export type RawWaitingRow = {
  k: string;
  submission_id: string;
  status: string;
  mine: boolean;
  at: number;
  kind: string;
  fields: Record<string, unknown> | null;
};

/** Maps raw waiting submission rows and approver names into the per-item WaitingChange map. */
export async function hydrateWaitingRows(db: pg.PoolClient, rows: RawWaitingRow[], lang: Lang): Promise<Map<string, WaitingChange>> {
  const proposed = rows.filter((r) => r.status === 'proposed').map((r) => r.submission_id);
  const waitingFor = proposed.length > 0 ? await loadWaitingFor(db, proposed) : new Map();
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

/**
 * Items with a change waiting for approval, among those the person may see (row-level security
 * decides): for each item the newest such change, the person's own before anyone else's.
 */
export async function waitingItems(db: pg.PoolClient, chart: string, userId: string, lang: Lang): Promise<Map<string, WaitingChange>> {
  const { rows } = await db.query<RawWaitingRow>(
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
  return hydrateWaitingRows(db, rows, lang);
}

/**
 * The rating each item would have with its new plan, worked out by the same function that rates
 * it everywhere (computed_rag, CLAUDE.md rule 10), and the rating it has now. Batched into one
 * query instead of one round trip per item. A rating set by hand stays as it is.
 */
async function ratings(db: pg.PoolClient, plans: { item: EditItem; after: Plan }[]): Promise<Map<string, { from: string; to: string }>> {
  const found = new Map<string, { from: string; to: string }>();
  if (plans.length === 0) return found;
  const payload = plans.map(({ item, after }) => ({
    kind: item.kind,
    id: item.id,
    start_date: item.kind === 'milestone' ? null : after.start,
    end_date: after.end,
  }));
  const { rows } = await db.query<{ k: string; now: string; next: string }>(
    `with input as (
       select kind, id, start_date, end_date
         from jsonb_to_recordset($1::jsonb) as x(kind text, id text, start_date date, end_date date)
     )
     select 'workstream:' || t.workstream_id as k,
            coalesce(t.rag_override, computed_rag(t.status, t.start_date, t.due_date, t.forecast_date, t.progress_pct)) as now,
            coalesce(t.rag_override, computed_rag(t.status, i.start_date, i.end_date, t.forecast_date, t.progress_pct)) as next
       from input i join workstreams t on i.kind = 'workstream' and t.workstream_id = i.id
     union all
     select 'deliverable:' || t.deliverable_id,
            coalesce(t.rag_override, computed_rag(t.status, t.start_date, t.due_date, t.forecast_date, t.progress_pct)),
            coalesce(t.rag_override, computed_rag(t.status, i.start_date, i.end_date, t.forecast_date, t.progress_pct))
       from input i join deliverables t on i.kind = 'deliverable' and t.deliverable_id = i.id
     union all
     select 'activity:' || t.activity_id,
            computed_rag(t.status, t.start_date, t.due_date, t.forecast_date, t.progress_pct),
            computed_rag(t.status, i.start_date, i.end_date, t.forecast_date, t.progress_pct)
       from input i join activities t on i.kind = 'activity' and t.activity_id = i.id
     union all
     select 'milestone:' || t.milestone_id,
            computed_rag(t.status, null, t.planned_date, t.forecast_date, null),
            computed_rag(t.status, null, i.end_date, t.forecast_date, null)
       from input i join milestones t on i.kind = 'milestone' and t.milestone_id = i.id`,
    [JSON.stringify(payload)],
  );
  for (const r of rows) {
    if (r.now !== r.next) found.set(r.k, { from: r.now, to: r.next });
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
  /** What the check would find, with a box for each detail the chart can take (decision 209). */
  needs: Problem[];
};
export type ReviewProblem = { ok: false; message: string };

function approverLabel(lang: Lang, c: ApproverCandidate): string {
  return [c.name, [t(lang, `roles.${c.role}` as MessageKey), c.institution].filter(Boolean).join(', ')].join(' · ');
}

/** Everything the review step and the send step both need, read in one round trip. */
async function prepare(db: pg.PoolClient, chart: string, lang: Lang, edits: GanttEdit[]) {
  const { rows } = await db.query<{
    items: {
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
    }[];
    stages: StageInfo[];
  }>(
    `select
       coalesce((select json_agg(t) from (
         select v.object_type as kind, v.object_id as id, v.name, v.start_date::text as start_date, v.due_date::text as due_date, v.status,
                v.updated_at::text as version, v.deliverable_id, v.workstream_id, m.pathway_stage as stage, coalesce(m.is_decision_gate, false) as gate
           from v_delivery_items v
           left join milestones m on v.object_type = 'milestone' and m.milestone_id = v.object_id
          where v.status <> 'cancelled'
            and case when $1 = 'programme' then v.object_type = 'milestone' and v.reform_id is null else v.reform_id = $1 end
       ) t), '[]'::json) as items,
       case when $1 = 'programme' then '[]'::json else coalesce((select json_agg(t) from (
         select s.stage as code, case when $2 = 'fr' then ps.label_fr else ps.label_en end as label, ps.sort_order as "order",
                s.status, s.entry_date::text as entry, s.exit_date::text as exit
           from reform_stages s join pathway_stages ps on ps.code = s.stage
          where s.reform_id = $1 order by ps.sort_order
       ) t), '[]'::json) end as stages`,
    [chart, lang],
  );
  const raw = rows[0]!;
  const items: EditItem[] = raw.items.map((r) => ({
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
  const { plans, stale } = matchEdits(items, edits);
  const impact = ganttImpact(items, plans, raw.stages);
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
      needs: [],
    };
    return { review, rows: rowsFor(impact, impact.extensions.map((e) => itemKey(e.item)), 'review') };
  });
  if (!('review' in found)) return found;
  // Asked once this connection is back in the pool: the list takes a connection of its own, and
  // holding two at once would wait for ever with a pool of one.
  const candidates = await approverCandidates(user, found.rows);
  // Only for a change that can be sent: a stale one must be reloaded first.
  const needs = found.review.staleMessage === null ? await checkBeforeSending(user, lang, found.rows) : [];
  return { ...found.review, needs, approvers: candidates.map((c) => ({ id: c.userId, label: approverLabel(lang, c) })) };
}

export type SendInput = {
  edits: GanttEdit[];
  extend: string[];
  reason: string | null;
  approver: string | null;
  token: string | null;
  submissionId: string | null;
  /** Details filled in on the review because the check asked for them (decision 209). */
  fixes: Fixes;
};

/** A box on the review for a detail the check asks for: which item and field, and its value now. */
export type Fix = { key: string; field: string; label: string; input: FixInput; options: { value: string; label: string }[]; value: string };
/**
 * What the check found, by item. A detail the chart can take (a blocker, a next action) comes with
 * a box to fill in on the review itself (decision 209); anything else links to the item's page.
 */
export type Problem = { id: string | null; href: string | null; text: string; fix: Fix | null };

/** The items' records as they are stored, read as the person: what a box starts from. */
async function loadRecords(db: pg.PoolClient, rows: readonly GateRow[]): Promise<Map<string, Record<string, unknown>>> {
  const records = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    if (row.op !== 'update' || !row.id || !isDeliveryEntity(row.entity)) continue;
    const item = await loadItem(db, row.entity, row.id);
    if (item) records.set(`${row.entity}:${row.id}`, item.record);
  }
  return records;
}

/** The statuses, in the reader's language, for a status box. */
async function statusOptions(db: pg.PoolClient, lang: Lang): Promise<{ value: string; label: string }[]> {
  const { rows } = await db.query<{ code: string; label_en: string; label_fr: string }>(
    "select code, label_en, label_fr from lookup_values where list_name = 'delivery_status' and is_active order by sort_order",
  );
  return rows.map((r) => ({ value: r.code, label: lang === 'fr' ? r.label_fr : r.label_en }));
}

/**
 * The check's findings in words, by item, with a box where the chart can take the detail. The
 * reason has its own box on the review, so a finding about it is left to that box. One box per
 * item and field, however many findings name it.
 */
function problemsFrom(
  findings: readonly Finding[],
  rows: readonly GateRow[],
  lang: Lang,
  records: ReadonlyMap<string, Record<string, unknown>>,
  statuses: { value: string; label: string }[],
): Problem[] {
  const boxed = new Set<string>();
  return findings
    .filter((f) => f.severity !== 'fixed' && f.field !== 'date_change_reason')
    .map((f): Problem => {
      const text = withoutRowPrefix(lang === 'fr' ? f.messageFr : f.messageEn);
      // The gate numbers rows in the order sent; the person knows them by the item's ID.
      const row = f.rowRef !== null ? rows[f.rowRef - 1] : undefined;
      if (!row?.id) return { id: null, href: null, text, fix: null };
      const href = `/items/${row.entity}/${encodeURIComponent(row.id)}`;
      const key = `${row.entity}:${row.id}`;
      const input = fixInput(row.entity, f.field);
      if (input === null || f.field === null || boxed.has(`${key}|${f.field}`)) return { id: row.id, href, text, fix: null };
      boxed.add(`${key}|${f.field}`);
      const now = row.fields?.[f.field] ?? records.get(key)?.[f.field] ?? null;
      return {
        id: row.id,
        href,
        text,
        fix: { key, field: f.field, label: t(lang, `card.${f.field}` as MessageKey), input, options: input === 'select' ? statuses : [], value: now === null ? '' : String(now) },
      };
    });
}

/**
 * What the check would say if the change were sent now, as a hint before sending, like the update
 * card's live check: nothing is saved or logged, and the check on sending decides (CLAUDE.md rule 3).
 */
async function checkBeforeSending(user: User, lang: Lang, rows: GateRow[]): Promise<Problem[]> {
  const sent = await rowsAfterReplacement(user, rows, { keepFields: true });
  const result = await inServerTransaction(async (db) => {
    const { rows: current } = await db.query<{ rules: unknown }>('select rules from dq_rulesets where is_current');
    if (!current[0]) return null;
    const ruleSet = parseRuleSet(current[0].rules);
    assertRuleSetSupported(ruleSet);
    const context = await loadGateContext(db, { submissionId: '00000000-0000-0000-0000-000000000000', submittedBy: user.userId, onBehalfOfPersonId: null, batchId: null }, sent, ruleSet);
    return runGate({ route: 'web_form', rows: sent }, context, ruleSet);
  });
  if (result === null || result.outcome === 'pass') return [];
  return asUser(user.claims, async (db) => problemsFrom(result.findings, result.rows, lang, await loadRecords(db, result.rows), await statusOptions(db, lang)));
}

/**
 * The change with the details given on the review: on its own items, and on any item a waiting
 * change of the person's carries along, since the review asks about those too (decision 209).
 */
async function withGivenDetails(user: User, planned: GateRow[], fixes: Fixes): Promise<GateRow[]> {
  const merged = await rowsAfterReplacement(user, planned, { keepFields: true });
  return rowsWithFixes(planned, merged, fixes, await asUser(user.claims, (db) => loadRecords(db, merged)));
}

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
  // The details the person filled in on the review go with the dates (decision 209).
  const planned = rowsFor(impact, input.extend, reason);
  const rows = Object.keys(input.fixes).length > 0 ? await withGivenDetails(user, planned, input.fixes) : planned;
  const candidates = await approverCandidates(user, rows);
  const problem = checkApproverChoice(input.approver, candidates);
  if (problem) return { ok: false, message: t(lang, `approver.${problem}` as MessageKey), problems: [], submissionId: input.submissionId, field: 'approver' };
  const approver = candidates.length > 0 ? input.approver : null;
  // Only dates change on the chart: a waiting change's other details are kept (decision 208).
  const sent = await sendUpdate(user, rows, input.submissionId, null, input.token, approver, { keepFields: true });
  if (sent.result.outcome === 'pass') return { ok: true, approver, replaced: sent.replaced > 0 };
  const problems = await asUser(user.claims, async (db) => problemsFrom(sent.result.findings, sent.rows, lang, await loadRecords(db, sent.rows), await statusOptions(db, lang)));
  return { ok: false, message: t(lang, problems.some((p) => p.fix) ? 'gantt.edit.rejected' : 'gantt.edit.rejected_open'), problems, submissionId: sent.submissionId };
}
