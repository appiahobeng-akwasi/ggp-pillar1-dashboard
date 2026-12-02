// The Executive view's figures (decision 130): which milestones count, and what the filters do.
// Pure, so the page and its tests share one definition.
import { riskRegisterHref } from './risk-levels';

export type Milestone = {
  object_id: string;
  /** Null for a programme-wide milestone (CLAUDE.md: shown apart, never under a reform). */
  reform_id: string | null;
  status: string;
  due_date: string | null;
  days_overdue: number;
  days_to_due: number | null;
  is_stale: boolean;
  is_sample: boolean;
  /** The workstream of the milestone's instrument; null for a milestone under no instrument. */
  workstream_id: string | null;
  /** The institution shown as owner (decision 143): its own, else its instrument's, else its workstream's. */
  institution: string | null;
};

/**
 * The filters (decision 145). A workstream belongs to one reform, so a filter read from the
 * address never holds a workstream of another reform than the one chosen (see readFilter).
 */
export type ExecutiveFilter = { reform: string | null; workstream: string | null; stage: string | null; status: string | null; institution: string | null; period: string | null };
export const NO_FILTER: ExecutiveFilter = { reform: null, workstream: null, stage: null, status: null, institution: null, period: null };
/** The institution choice for milestones that name none. No institution is offered under this name. */
export const NO_INSTITUTION = 'none';

/** "Due" means due from today to this many days ahead. Overdue milestones are counted apart. */
export const DUE_WINDOW_DAYS = 30;
/** How many rows each short list shows (risks, decisions, milestones, actions) before linking to the rest. */
export const ATTENTION_ROWS = 5;

export type Tally = { total: number; completed: number; due: number; overdue: number; stale: number; percent: number | null };

const open = (m: Milestone) => m.status !== 'complete' && m.status !== 'cancelled';

/** Counts for a set of milestones. Cancelled milestones are left out of every figure. */
export function tally(rows: readonly Milestone[]): Tally {
  const counted = rows.filter((m) => m.status !== 'cancelled');
  const completed = counted.filter((m) => m.status === 'complete').length;
  return {
    total: counted.length,
    completed,
    due: counted.filter((m) => open(m) && m.days_to_due !== null && m.days_to_due >= 0 && m.days_to_due <= DUE_WINDOW_DAYS).length,
    overdue: counted.filter((m) => open(m) && m.days_overdue > 0).length,
    stale: counted.filter((m) => open(m) && m.is_stale).length,
    // Unknown, not zero, when there is nothing to count (CLAUDE.md rule 11).
    percent: counted.length === 0 ? null : Math.round((100 * completed) / counted.length),
  };
}

/** The calendar quarter a date falls in, such as "2026-Q3". */
export function quarterOf(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-\d{2}/.exec(date);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return `${match[1]}-Q${Math.ceil(month / 3)}`;
}

/** The first and last month (1 to 12) and the year of a quarter key. */
export function quarterMonths(key: string): { year: number; first: number; last: number } | null {
  const match = /^(\d{4})-Q([1-4])$/.exec(key);
  if (!match) return null;
  const last = Number(match[2]) * 3;
  return { year: Number(match[1]), first: last - 2, last };
}

/** Every quarter that has a milestone due in it, earliest first. */
export function periodsOf(rows: readonly Milestone[]): string[] {
  return [...new Set(rows.flatMap((m) => (m.due_date ? [quarterOf(m.due_date)] : [])).filter((q): q is string => q !== null))].sort();
}

/**
 * Whether a milestone is counted under these filters. `reformsInStage` is the reforms currently
 * in the chosen stage (null when no stage is chosen). A programme-wide milestone belongs to no
 * reform, so choosing a reform or a stage leaves it out.
 */
export function matches(m: Milestone, filter: ExecutiveFilter, reformsInStage: ReadonlySet<string> | null): boolean {
  if (filter.reform && m.reform_id !== filter.reform) return false;
  // A milestone under no instrument belongs to its reform only, so a workstream filter leaves it out.
  if (filter.workstream && m.workstream_id !== filter.workstream) return false;
  if (reformsInStage && (m.reform_id === null || !reformsInStage.has(m.reform_id))) return false;
  if (filter.status && m.status !== filter.status) return false;
  if (filter.institution && !institutionMatches(m.institution, filter.institution)) return false;
  if (filter.period && (m.due_date === null || quarterOf(m.due_date) !== filter.period)) return false;
  return true;
}

/** Whether an institution is the one chosen; "Not set" keeps the records that name none. */
export const institutionMatches = (institution: string | null, chosen: string): boolean => (chosen === NO_INSTITUTION ? institution === null : institution === chosen);

/**
 * Whether a risk or decision is listed under these filters. They are linked to reforms, not to
 * workstreams or institutions, so they follow the reform and stage filters only. A chosen
 * workstream counts as its reform (readFilter sets the reform with it).
 */
export function linkedMatches(item: { reforms: readonly string[] }, filter: ExecutiveFilter, reformsInStage: ReadonlySet<string> | null): boolean {
  if (filter.reform && !item.reforms.includes(filter.reform)) return false;
  if (reformsInStage && !item.reforms.some((r) => reformsInStage.has(r))) return false;
  return true;
}

/**
 * Whether something linked to reforms that also names an institution is listed: an open action,
 * or an item on the Programme Director's list. It follows the reform and stage filters as risks
 * and decisions do, and the institution filter by its own institution.
 */
export function ownedMatches(item: { reforms: readonly string[]; institution: string | null }, filter: ExecutiveFilter, reformsInStage: ReadonlySet<string> | null): boolean {
  if (!linkedMatches(item, filter, reformsInStage)) return false;
  return !filter.institution || institutionMatches(item.institution, filter.institution);
}

export type Allowed = {
  reforms: readonly string[];
  /** Every workstream the viewer may see, with the reform it belongs to. */
  workstreams: readonly { id: string; reform_id: string }[];
  stages: readonly string[];
  statuses: readonly string[];
  /** The institutions named on the milestones the viewer may see. "Not set" is always a choice. */
  institutions: readonly string[];
  periods: readonly string[];
};

/**
 * Reads the filters from the address. Anything that is not one of the offered choices is ignored.
 * A workstream of another reform than the one chosen is ignored; a workstream chosen on its own
 * brings its reform with it, so everything linked to reforms follows.
 */
export function readFilter(params: URLSearchParams, allowed: Allowed): ExecutiveFilter {
  const pick = (name: string, choices: readonly string[]) => {
    const value = params.get(name);
    return value !== null && choices.includes(value) ? value : null;
  };
  const reform = pick('reform', allowed.reforms);
  const workstream = allowed.workstreams.find((w) => w.id === params.get('workstream') && (reform === null || w.reform_id === reform)) ?? null;
  return {
    reform: reform ?? workstream?.reform_id ?? null,
    workstream: workstream?.id ?? null,
    stage: pick('stage', allowed.stages),
    status: pick('status', allowed.statuses),
    institution: pick('institution', [NO_INSTITUTION, ...allowed.institutions]),
    period: pick('period', allowed.periods),
  };
}

/** The institutions to offer: each one named on a record, once, in alphabetical order. */
export function institutionsOf(rows: readonly { institution: string | null }[]): string[] {
  return [...new Set(rows.flatMap((r) => (r.institution && r.institution !== NO_INSTITUTION ? [r.institution] : [])))].sort((a, b) => a.localeCompare(b));
}

export const isFiltered = (filter: ExecutiveFilter) => Object.values(filter).some((v) => v !== null);

/** The 5% step a bar is drawn at (no inline styles under the content policy): a share above zero
 *  always shows, and only a full share fills the bar. The exact figure is printed beside it. */
export function widthStep(percent: number): number {
  if (percent <= 0) return 0;
  if (percent >= 100) return 100;
  return Math.min(95, Math.max(5, Math.round(percent / 5) * 5));
}

/** One row of the Programme Director's list (spec 01 section 10; decision 136). */
export type EscalationRow = {
  level: number;
  object_type: string;
  object_id: string;
  /** A reason code set by the scheduled jobs, or older free text. */
  reason: string;
  name: string | null;
  name_fr: string | null;
  /** Null for a programme-wide milestone. */
  reform_id: string | null;
  /** The institution shown as owner (decision 143); null for a pathway stage and where none is recorded. */
  institution: string | null;
  owner: string | null;
  owner_person_id: string | null;
  /** The owner as the source recorded it ("MINAGRI / TBI"), shown while there is neither an institution nor a named person (decision 137). */
  owner_text: string | null;
  days_overdue: number;
  is_sample: boolean;
};

/** The list in the order to act on it: the highest level first, then the longest overdue. */
export function orderEscalations<T extends Pick<EscalationRow, 'level' | 'days_overdue' | 'object_id'>>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => b.level - a.level || b.days_overdue - a.days_overdue || a.object_id.localeCompare(b.object_id));
}

const DELIVERY_TYPES: readonly string[] = ['workstream', 'deliverable', 'activity', 'milestone'];

/** Where an escalated item opens, or null when it has no page of its own. */
export function escalationHref(type: string, id: string): string | null {
  if (DELIVERY_TYPES.includes(type)) return `/items/${type}/${encodeURIComponent(id)}`;
  if (type === 'reform_stage') return `/pathway?stage=${encodeURIComponent(id)}`;
  if (type === 'risk') return `/risks?risk=${encodeURIComponent(id)}`;
  return null;
}

/** Whether an escalated item is listed under these filters: by its reform and stage, as risks and decisions are, and by its institution. */
export function escalationMatches(row: Pick<EscalationRow, 'reform_id' | 'institution'>, filter: ExecutiveFilter, reformsInStage: ReadonlySet<string> | null): boolean {
  return ownedMatches({ reforms: row.reform_id ? [row.reform_id] : [], institution: row.institution }, filter, reformsInStage);
}

// ---------------------------------------------------------------------------
// Decision 145: the status of a reform, progress by workstream, the milestone and action lists,
// and where each tile and list leads.
// ---------------------------------------------------------------------------

export type ReformStatus = 'not_started' | 'ongoing' | 'completed';

/**
 * Whether a reform has not started, is ongoing or is completed, from its stage records:
 * completed when its final stage is complete; not started when no stage is in progress, blocked
 * or complete (a reform with no stage record has not started); ongoing otherwise.
 */
export function reformStatus(stages: readonly { stage: string; status: string }[], finalStage: string): ReformStatus {
  if (stages.some((s) => s.stage === finalStage && s.status === 'complete')) return 'completed';
  return stages.some((s) => s.status !== 'not_started') ? 'ongoing' : 'not_started';
}

/** How many reforms are in each status. */
export function reformStatusCounts(reformIds: readonly string[], stages: readonly { reform_id: string; stage: string; status: string }[], finalStage: string): Record<ReformStatus, number> {
  const counts: Record<ReformStatus, number> = { not_started: 0, ongoing: 0, completed: 0 };
  for (const id of reformIds) counts[reformStatus(stages.filter((s) => s.reform_id === id), finalStage)] += 1;
  return counts;
}

export type Workstream = { object_id: string; reform_id: string; name: string; institution: string | null; is_sample: boolean };

/**
 * The workstream rows under a reform: none for a reform with one workstream (its bar already says
 * it all), otherwise one per workstream with the tally of its milestones among those counted. A
 * milestone belongs to a workstream through its instrument; one under no instrument counts for
 * the reform only. With a workstream chosen, only that one is listed.
 */
export function workstreamRows<W extends Workstream>(reformId: string, workstreams: readonly W[], counted: readonly Milestone[], filter: ExecutiveFilter): { workstream: W; tally: Tally }[] {
  const ofReform = workstreams.filter((w) => w.reform_id === reformId);
  if (ofReform.length < 2) return [];
  return ofReform
    .filter((w) => !filter.workstream || w.object_id === filter.workstream)
    .map((w) => ({ workstream: w, tally: tally(counted.filter((m) => m.workstream_id === w.object_id)) }));
}

/**
 * Open milestones to act on, from those counted: the overdue, the longest overdue first, then
 * those still to come, the soonest first. A milestone with no date is in neither list.
 */
export function milestoneLists<M extends Milestone>(counted: readonly M[]): { overdue: M[]; upcoming: M[] } {
  const live = counted.filter(open);
  const byId = (a: M, b: M) => a.object_id.localeCompare(b.object_id);
  return {
    overdue: live.filter((m) => m.days_overdue > 0).sort((a, b) => b.days_overdue - a.days_overdue || byId(a, b)),
    upcoming: live.filter((m) => m.days_overdue <= 0 && m.days_to_due !== null).sort((a, b) => a.days_to_due! - b.days_to_due! || byId(a, b)),
  };
}

/** Open actions in the order to act on them: overdue first (the longest overdue at the top), then by due date, undated last. */
export function orderActions<A extends { action_id: string; due_date: string | null; days_overdue: number }>(rows: readonly A[]): A[] {
  return [...rows].sort((a, b) => {
    if (a.days_overdue !== b.days_overdue) return b.days_overdue - a.days_overdue;
    if (a.due_date !== b.due_date) {
      if (a.due_date === null) return 1;
      if (b.due_date === null) return -1;
      return a.due_date < b.due_date ? -1 : 1;
    }
    return a.action_id.localeCompare(b.action_id);
  });
}

/** The record an action came from, or null when it has no page: a decision, a risk or a delivery item, told by its ID. */
export function actionSourceHref(sourceId: string | null): string | null {
  if (!sourceId) return null;
  const id = encodeURIComponent(sourceId);
  if (/^DC-\d+$/.test(sourceId)) return `/governance?decision=${id}`;
  if (/^RK-\d+$/.test(sourceId)) return `/risks?risk=${id}`;
  const item = /^(WS|DL|AC|MS)-[\w-]+$/.exec(sourceId);
  if (!item) return null;
  return `/items/${{ WS: 'workstream', DL: 'deliverable', AC: 'activity', MS: 'milestone' }[item[1] as 'WS' | 'DL' | 'AC' | 'MS']}/${id}`;
}

/** The place on this page each tile leads to (the address keeps its filters). */
export const TILE_TARGETS = { reforms: 'xp-progress', risks: 'xp-risks', due: 'xp-upcoming', overdue: 'xp-overdue', decisions: 'xp-decisions', overall: 'xp-progress' } as const;

/**
 * A link to another view that carries the filters it understands: Pathway takes the reform,
 * the status and the institution; Risks and Governance take the reform.
 */
export function viewLink(path: '/pathway' | '/risks' | '/governance', filter: ExecutiveFilter): string {
  const query = new URLSearchParams();
  if (filter.reform) query.set('reform', filter.reform);
  if (path === '/pathway') {
    if (filter.status) query.set('status', filter.status);
    if (filter.institution) query.set('institution', filter.institution);
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/**
 * Where the High risks tile leads (decision 194): the risk register, showing the open high risks
 * of the reform chosen here, or of every reform. The register has no stage filter, so with a stage
 * chosen the tile leads to the list on this page instead, which holds exactly the risks it counts.
 */
export function riskTileHref(filter: ExecutiveFilter): string {
  return filter.stage ? `#${TILE_TARGETS.risks}` : riskRegisterHref(filter.reform, 'high');
}

/** How many of these risks each reform has (decision 194). A risk linked to two reforms counts for each. */
export function risksByReform(risks: readonly { reforms: readonly string[] }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const k of risks) for (const r of new Set(k.reforms)) counts.set(r, (counts.get(r) ?? 0) + 1);
  return counts;
}
