// The Executive view's figures (decision 130): which milestones count, and what the filters do.
// Pure, so the page and its tests share one definition.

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
  owner_person_id: string | null;
};

export type ExecutiveFilter = { reform: string | null; stage: string | null; status: string | null; owner: string | null; period: string | null };
export const NO_FILTER: ExecutiveFilter = { reform: null, stage: null, status: null, owner: null, period: null };

/** "Due" means due from today to this many days ahead. Overdue milestones are counted apart. */
export const DUE_WINDOW_DAYS = 30;
/** How many risks or decisions the page lists before linking to the full list. */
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
  if (reformsInStage && (m.reform_id === null || !reformsInStage.has(m.reform_id))) return false;
  if (filter.status && m.status !== filter.status) return false;
  if (filter.owner && m.owner_person_id !== filter.owner) return false;
  if (filter.period && (m.due_date === null || quarterOf(m.due_date) !== filter.period)) return false;
  return true;
}

/** Whether a risk or decision (linked to reforms, with an owner) is listed under these filters. */
export function linkedMatches(item: { reforms: readonly string[]; owner_person_id: string | null }, filter: ExecutiveFilter, reformsInStage: ReadonlySet<string> | null): boolean {
  if (filter.reform && !item.reforms.includes(filter.reform)) return false;
  if (reformsInStage && !item.reforms.some((r) => reformsInStage.has(r))) return false;
  if (filter.owner && item.owner_person_id !== filter.owner) return false;
  return true;
}

export type Allowed = { reforms: readonly string[]; stages: readonly string[]; statuses: readonly string[]; owners: readonly string[]; periods: readonly string[] };

/** Reads the filters from the address. Anything that is not one of the offered choices is ignored. */
export function readFilter(params: URLSearchParams, allowed: Allowed): ExecutiveFilter {
  const pick = (name: string, choices: readonly string[]) => {
    const value = params.get(name);
    return value !== null && choices.includes(value) ? value : null;
  };
  return {
    reform: pick('reform', allowed.reforms),
    stage: pick('stage', allowed.stages),
    status: pick('status', allowed.statuses),
    owner: pick('owner', allowed.owners),
    period: pick('period', allowed.periods),
  };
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

/** Whether an escalated item is listed under these filters: by its reform, stage and owner, as risks and decisions are. */
export function escalationMatches(row: Pick<EscalationRow, 'reform_id' | 'owner_person_id'>, filter: ExecutiveFilter, reformsInStage: ReadonlySet<string> | null): boolean {
  return linkedMatches({ reforms: row.reform_id ? [row.reform_id] : [], owner_person_id: row.owner_person_id }, filter, reformsInStage);
}
