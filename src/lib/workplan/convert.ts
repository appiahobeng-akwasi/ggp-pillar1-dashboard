// Turns a work plan into bulk upload rows (decision 202). Pure: what it needs from the dashboard
// comes in as a WorkplanContext. It never guesses a person or a deliverable; what it cannot tell
// is left blank and named in the check sheet, and the upload's checks catch anything left.
//   - A row with the same start and end date is a milestone (the template's own rule), any other
//     row with an activity name is an activity, and a row without a name is not converted.
//   - A row goes to the deliverable its Livrable cell names (ID or exact name), else to the
//     default deliverable the person chose, else to none.
//   - A row whose name is already used under that deliverable updates that item and keeps its ID;
//     the others take the next free IDs, which are only read, never reserved.
//   - Status comes from the dates and Avancement as the work plan itself works it out.
import { fold } from './read';
import type { Workplan, WorkplanCounts, WorkplanIssue, WorkplanLine } from './types';

export type ContextDeliverable = { id: string; name: string; reformId: string };
export type ContextItem = { id: string; name: string; deliverableId: string | null };

export type WorkplanContext = {
  /** Kinshasa's date, YYYY-MM-DD: what "passed" and "started" are measured against. */
  today: string;
  deliverables: ContextDeliverable[];
  activities: ContextItem[];
  milestones: ContextItem[];
  /** The first free activity ID of each reform, such as { RA3: 'AC-RA3-0004' }. */
  nextActivityIds: Record<string, string>;
  /** The first free milestone ID, such as 'MS-015'. */
  nextMilestoneId: string;
  defaultDeliverableId: string | null;
};

export type UploadRow = Record<string, string | number | null>;

export type Converted = {
  activities: UploadRow[];
  milestones: UploadRow[];
  lines: WorkplanLine[];
  notes: WorkplanIssue[];
  counts: WorkplanCounts;
};

/** A deliverable ID standing on its own, not the start of a longer code (DL-RA3-0010). */
const DELIVERABLE_ID = /(?<![A-Z0-9-])DL-RA\d-\d{3}(?![A-Z0-9-])/gi;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The ID after this one, keeping its prefix and width: AC-RA3-0009 gives AC-RA3-0010. */
export function nextId(id: string): string {
  const m = /^(.*?)(\d+)$/.exec(id);
  if (!m) return id;
  return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2]!.length, '0')}`;
}

/**
 * Whether an ID falls in the top of its range, which is kept for sample data (decision 139):
 * MS-900 to MS-999, AC-RA3-9000 to AC-RA3-9999. The converter never hands one out, because an
 * upload reads an ID already in use as an update.
 */
export function inSampleRange(id: string): boolean {
  const m = /(\d+)$/.exec(id);
  if (!m) return false;
  return Number(m[1]) >= 9 * 10 ** (m[1]!.length - 1);
}

/** Names compared without case, accents, extra spaces or a closing full stop. */
const sameName = (name: string) => fold(name).replace(/[.;:]+$/, '');

/** Status as the work plan works it out, in the dashboard's words; null when it cannot tell. */
export function statusFor(start: string | null, end: string | null, progress: number | null, today: string): string | null {
  if (progress === 100) return 'complete';
  if (end !== null && end < today) return 'delayed';
  if (start !== null && start <= today) return 'on_track';
  if (start !== null || end !== null) return 'not_started';
  return null;
}

export function convertWorkplan(plan: Workplan, ctx: WorkplanContext): Converted {
  const deliverables = new Map(ctx.deliverables.map((d) => [d.id.toUpperCase(), d]));
  const byName = new Map<string, ContextDeliverable | null>();
  for (const d of ctx.deliverables) {
    const key = sameName(d.name);
    // Two deliverables with one name: a name alone cannot say which.
    byName.set(key, byName.has(key) ? null : d);
  }
  const fallback = ctx.defaultDeliverableId ? (deliverables.get(ctx.defaultDeliverableId.toUpperCase()) ?? null) : null;

  // Existing items by deliverable and name; each can be claimed by one row only. Two items can
  // share a name under one deliverable: a row then takes the first not yet claimed, and the check
  // sheet asks the person to make sure it is the right one.
  const key = (deliverableId: string | null, name: string) => `${deliverableId ?? ''}|${sameName(name)}`;
  const byKey = (items: ContextItem[]) => {
    const out = new Map<string, ContextItem[]>();
    for (const item of items) out.set(key(item.deliverableId, item.name), [...(out.get(key(item.deliverableId, item.name)) ?? []), item]);
    return out;
  };
  const existingActivities = byKey(ctx.activities);
  const existingMilestones = byKey(ctx.milestones);
  const claimed = new Set<string>();
  const claim = (kind: 'a' | 'm', candidates: ContextItem[] | undefined, issues: WorkplanIssue[]): ContextItem | undefined => {
    const item = candidates?.find((c) => !claimed.has(`${kind}:${c.id}`));
    if (!item) return undefined;
    claimed.add(`${kind}:${item.id}`);
    if (candidates!.length > 1) issues.push({ code: 'same_name', params: { ids: candidates!.map((c) => c.id).join(', '), id: item.id } });
    return item;
  };

  // Free IDs, read once and counted on; none from the range kept for sample data.
  const nextActivity = { ...ctx.nextActivityIds };
  let nextMilestone: string | null = inSampleRange(ctx.nextMilestoneId) ? null : ctx.nextMilestoneId;
  const takeActivityId = (reformId: string): string | null => {
    const id = nextActivity[reformId];
    if (!id || inSampleRange(id)) return null;
    nextActivity[reformId] = nextId(id);
    return id;
  };
  const takeMilestoneId = (): string | null => {
    const id = nextMilestone;
    if (id === null) return null;
    const after = nextId(id);
    nextMilestone = inSampleRange(after) ? null : after;
    return id;
  };

  const activities: UploadRow[] = [];
  const milestones: UploadRow[] = [];
  const lines: WorkplanLine[] = [];
  const used = new Set<string>();

  for (const row of plan.rows) {
    const issues: WorkplanIssue[] = [...row.issues];
    if (row.activity === null) {
      lines.push({ row: row.row, name: null, outcome: 'skipped', id: null, deliverableId: null, issues: [{ code: 'no_name' }] });
      continue;
    }

    // Which deliverable.
    let deliverable: ContextDeliverable | null;
    if (row.deliverable !== null) {
      // One ID, or the exact name. Two different IDs name no single deliverable, so neither is taken.
      const ids = [...new Set([...row.deliverable.matchAll(DELIVERABLE_ID)].map((m) => m[0].toUpperCase()))];
      deliverable = (ids.length === 0 ? byName.get(sameName(row.deliverable)) : ids.length === 1 ? deliverables.get(ids[0]!) : undefined) ?? null;
      if (!deliverable) issues.push({ code: 'deliverable_unknown', params: { value: row.deliverable } });
    } else {
      deliverable = fallback;
      if (!deliverable) issues.push({ code: 'deliverable_missing' });
    }
    if (deliverable) used.add(deliverable.id);

    const isMilestone = row.start !== null && row.start === row.end;
    if (!isMilestone) {
      if (row.start === null || row.end === null) {
        if (!issues.some((i) => i.code === 'bad_date')) issues.push({ code: 'dates_missing' });
      } else if (row.end < row.start) issues.push({ code: 'end_before_start' });
    }
    const status = statusFor(row.start, row.end, row.progress, ctx.today);
    if (status === 'complete') issues.push({ code: 'completion_date' });
    const email = row.responsible !== null && EMAIL.test(row.responsible) ? row.responsible.toLowerCase() : null;
    if (row.responsible !== null && email === null) issues.push({ code: 'owner_needed', params: { name: row.responsible } });
    const existing = deliverable ? claim(isMilestone ? 'm' : 'a', (isMilestone ? existingMilestones : existingActivities).get(key(deliverable.id, row.activity)), issues) : undefined;
    const update = existing !== undefined;
    // A new item needs an owner (check B08); an item already on the dashboard has one.
    if (!update && row.responsible === null) issues.push({ code: 'owner_missing' });

    if (isMilestone) {
      const id = update ? existing.id : takeMilestoneId();
      if (id === null) issues.push({ code: 'no_free_id' });
      if (!deliverable) issues.push({ code: 'needs_parent_milestone' });
      if (!update) issues.push({ code: 'milestone_details' });
      milestones.push({
        milestone_id: id,
        reform_id: deliverable?.reformId ?? null,
        deliverable_id: deliverable?.id ?? null,
        // An update keeps the dashboard's spelling, so converting never renames an item.
        name: update ? existing.name : row.activity,
        owner_email: email,
        planned_date: row.start,
        status,
        comments: row.notes,
      });
      lines.push({ row: row.row, name: row.activity, outcome: update ? 'update_milestone' : 'new_milestone', id, deliverableId: deliverable?.id ?? null, issues });
      continue;
    }

    const id = update ? existing.id : deliverable ? takeActivityId(deliverable.reformId) : null;
    if (!deliverable) issues.push({ code: 'needs_parent_activity' });
    else if (id === null) issues.push({ code: 'no_free_id' });
    activities.push({
      activity_id: id,
      deliverable_id: deliverable?.id ?? null,
      name: update ? existing.name : row.activity,
      owner_email: email,
      start_date: row.start,
      due_date: row.end,
      status,
      progress_pct: row.progress,
      comments: row.notes,
    });
    lines.push({ row: row.row, name: row.activity, outcome: update ? 'update_activity' : 'new_activity', id, deliverableId: deliverable?.id ?? null, issues });
  }

  // The file as a whole: the template's sample note, rows past what was read, the free IDs left,
  // and the items of the deliverables used that no row matched (perhaps renamed in the work plan).
  const notes: WorkplanIssue[] = [];
  if (plan.sampleNote) notes.push({ code: 'sample_note' });
  if (plan.cutAfterRow !== null) notes.push({ code: 'rows_not_read', params: { row: String(plan.cutAfterRow) } });
  const free = [...Object.keys(nextActivity).sort().map((r) => nextActivity[r]!), nextMilestone].filter((id): id is string => id !== null && !inSampleRange(id));
  notes.push({ code: 'free_ids', params: { ids: free.join(', ') } });
  for (const [kind, items] of [
    ['a', ctx.activities],
    ['m', ctx.milestones],
  ] as const) {
    for (const item of items) {
      if (item.deliverableId === null || !used.has(item.deliverableId) || claimed.has(`${kind}:${item.id}`)) continue;
      notes.push({ code: 'not_in_plan', params: { id: item.id, name: item.name, deliverable: item.deliverableId } });
    }
  }

  const counts: WorkplanCounts = {
    activities: activities.length,
    milestones: milestones.length,
    skipped: lines.filter((l) => l.outcome === 'skipped').length,
  };
  return { activities, milestones, lines, notes, counts };
}
