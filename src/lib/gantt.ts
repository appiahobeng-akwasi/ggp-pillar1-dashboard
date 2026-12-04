// The Gantt chart (decision 204): one reform's workstreams, deliverables, activities and
// milestones on a timeline of months, as in the partners' work plans. Activities are bars from
// start to due date, milestones are diamonds, and a line marks today. Colour follows the rating the
// rest of the dashboard computes (computed_rag), so the chart never says something else.
// Everything here is pure: the page reads v_delivery_items as the person (row-level security
// decides what they see) and draws what these functions return as hand-written SVG.

export type GanttKind = 'workstream' | 'deliverable' | 'activity' | 'milestone';

/** One row of v_delivery_items, as the page reads it. Dates are YYYY-MM-DD. */
export type GanttSource = {
  object_type: GanttKind;
  object_id: string;
  reform_id: string | null;
  name: string;
  start_date: string | null;
  /** The due date; for a milestone, its planned date. */
  due_date: string | null;
  forecast_date: string | null;
  actual_date: string | null;
  status: string;
  progress_pct: number | null;
  rag: string;
  workstream_id: string | null;
  deliverable_id: string | null;
  is_sample: boolean;
};

/** How close the chart is drawn (decision 206): weeks, months (the default) or quarters. */
export const ZOOMS = ['weeks', 'months', 'quarters'] as const;
export type Zoom = (typeof ZOOMS)[number];
export function isZoom(value: unknown): value is Zoom {
  return typeof value === 'string' && (ZOOMS as readonly string[]).includes(value);
}

/**
 * Width of one month on the chart, in pixels: every month is as wide, whatever its days. At the
 * months zoom a short chart gets wider months so it fills a laptop screen, and a long one scrolls
 * sideways. Weeks gives each week about 46 pixels; quarters fits years on a screen.
 */
export function monthWidth(months: number, zoom: Zoom = 'months'): number {
  if (zoom === 'weeks') return 200;
  if (zoom === 'quarters') return 30;
  return months <= 12 ? 80 : months <= 24 ? 60 : 48;
}
/** Rows on one page (non-negotiable 9: paginate at 50). */
export const GANTT_PAGE_SIZE = 50;
/** The most months drawn. A chart longer than this starts two years before today. */
export const MAX_MONTHS = 72;
/** The smallest bar drawn, so a one-day activity can still be seen. */
const MIN_BAR_PX = 4;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

type YearMonth = { y: number; m: number };

function parse(date: string | null): (YearMonth & { d: number }) | null {
  const match = date ? DATE.exec(date) : null;
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

const monthIndex = (ym: YearMonth): number => ym.y * 12 + (ym.m - 1);
const daysIn = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

export type GanttMonth = { key: string; year: number; month: number; x: number };

export type GanttScale = {
  /** The first month drawn, as an index (year * 12 + month - 1). */
  first: number;
  /** The width of each month, in pixels. */
  monthPx: number;
  months: GanttMonth[];
  width: number;
  /** Where a date starts on the chart, clamped to it; null for no date. */
  x: (date: string | null) => number | null;
  /** Where a date ends (the end of that day), clamped to the chart; null for no date. */
  xEnd: (date: string | null) => number | null;
  /** True when the date falls before or after the months drawn. */
  outside: (date: string | null) => 'before' | 'after' | null;
};

/** Every date a row carries. */
function datesOf(row: GanttSource): string[] {
  return [row.start_date, row.due_date, row.forecast_date, row.actual_date].filter((d): d is string => parse(d) !== null);
}

/** The months a plan may use (rule B05: 2026 to 2031), as month indexes. */
const PLAN_FIRST = 2026 * 12;
const PLAN_LAST = 2031 * 12 + 11;

/**
 * The months the chart shows: from the month of the earliest date to the month of the latest,
 * today included, so the today line is always on the chart. At most MAX_MONTHS: a longer span
 * starts two years before today. `room` adds months either side, within 2026 to 2031, so a person
 * changing dates has space to move an item past the first or last date on the chart.
 */
export function ganttScale(rows: GanttSource[], today: string, zoom: Zoom = 'months', room = 0): GanttScale {
  const now = parse(today);
  if (!now) throw new Error(`Gantt: today is not a date: ${today}`);
  const indexes = [monthIndex(now), ...rows.flatMap(datesOf).map((d) => monthIndex(parse(d)!))];
  let first = Math.min(...indexes);
  let last = Math.max(...indexes);
  if (last - first + 1 > MAX_MONTHS) {
    first = Math.max(first, monthIndex(now) - 24);
    last = first + MAX_MONTHS - 1;
  }
  if (room > 0) {
    first = Math.min(first, Math.max(first - room, PLAN_FIRST));
    last = Math.max(last, Math.min(last + room, PLAN_LAST));
  }
  return scaleFrom(first, last - first + 1, monthWidth(last - first + 1, zoom));
}

/** The months of room either side of the chart when the person may change dates on it. */
export const EDIT_ROOM_MONTHS = 6;

/**
 * The scale for `count` months from month index `first`, each `px` wide. The page draws with it,
 * and the editing script rebuilds the same scale from these three numbers, so a date dragged on
 * the chart is the date the server draws.
 */
export function scaleFrom(first: number, count: number, px: number): GanttScale {
  const last = first + count - 1;
  const months: GanttMonth[] = [];
  for (let i = first; i <= last; i += 1) {
    const year = Math.floor(i / 12);
    const month = (i % 12) + 1;
    months.push({ key: `${year}-${String(month).padStart(2, '0')}`, year, month, x: (i - first) * px });
  }
  const width = months.length * px;
  const raw = (date: string | null, endOfDay: boolean): number | null => {
    const p = parse(date);
    if (!p) return null;
    const dim = daysIn(p.y, p.m);
    return (monthIndex(p) - first) * px + ((p.d - (endOfDay ? 0 : 1)) / dim) * px;
  };
  const clamp = (v: number | null) => (v === null ? null : Math.min(width, Math.max(0, v)));
  return {
    first,
    monthPx: px,
    months,
    width,
    x: (date) => clamp(raw(date, false)),
    xEnd: (date) => clamp(raw(date, true)),
    outside: (date) => {
      const v = raw(date, false);
      if (v === null) return null;
      return v < 0 ? 'before' : v >= width ? 'after' : null;
    },
  };
}

/** A bar: the plan, how much is done, and any slip to a later forecast date. */
export type GanttBar = {
  x: number;
  w: number;
  /**
   * False when the item has a forecast but no due date: the bar then runs to the forecast and is
   * drawn dashed, like a slip, so a forecast is never shown as the plan.
   */
  planned: boolean;
  /** Width of the part done (progress), or null when progress is not known. */
  done: number | null;
  /** A forecast later than the due date: drawn dashed after the bar. */
  slip: { x: number; w: number } | null;
};

/** A milestone: where it sits, and where it was planned when the forecast moved it. */
export type GanttDiamond = { x: number; planX: number | null };

type BarSource = Pick<GanttSource, 'start_date' | 'due_date' | 'forecast_date' | 'progress_pct' | 'status'>;

/**
 * The dates a bar is drawn from: where it starts, where its bar ends, where its drawing ends (the
 * forecast, when it slips), and whether the bar is the plan. One place, so the chart, the words read
 * out and the note that a date is off the chart always agree.
 */
export function barDates(row: BarSource): { from: string | null; to: string | null; end: string | null; planned: boolean; slips: boolean } {
  const from = row.start_date ?? row.due_date ?? row.forecast_date;
  const to = row.due_date ?? row.forecast_date ?? row.start_date;
  const planned = row.due_date !== null || row.forecast_date === null;
  const slips = row.status !== 'complete' && row.due_date !== null && row.forecast_date !== null && row.forecast_date > row.due_date;
  return { from, to, end: slips ? row.forecast_date : to, planned, slips };
}

/** The bar for an activity, deliverable or workstream; null when it has no date at all. */
export function barFor(row: BarSource, scale: GanttScale): GanttBar | null {
  const { from, to, planned, slips } = barDates(row);
  const x0 = scale.x(from);
  const x1 = scale.xEnd(to);
  if (x0 === null || x1 === null) return null;
  let x = Math.min(x0, x1);
  let w = Math.abs(x1 - x0);
  if (w < MIN_BAR_PX) {
    // Too short to see: widen it backwards from its end, so a bar on the last day of a month stays
    // in that month.
    x = Math.max(0, Math.min(x, Math.max(x0, x1) - MIN_BAR_PX));
    w = MIN_BAR_PX;
  }
  const pct = row.status === 'complete' ? 100 : row.progress_pct;
  const done = pct === null || pct === undefined ? null : (w * Math.max(0, Math.min(100, pct))) / 100;
  let slip: GanttBar['slip'] = null;
  if (slips) {
    const s0 = scale.xEnd(row.due_date)!;
    const s1 = scale.xEnd(row.forecast_date)!;
    if (s1 > s0) slip = { x: s0, w: s1 - s0 };
  }
  return { x, w, planned, done, slip };
}

type MilestoneSource = Pick<GanttSource, 'due_date' | 'forecast_date' | 'actual_date' | 'status'>;

/**
 * The date a milestone is shown on: the day it was completed once complete, else its forecast,
 * else its planned date. The diamond, the order of rows and the words read out all use it.
 */
export function milestoneDate(row: MilestoneSource): string | null {
  return (row.status === 'complete' ? row.actual_date : null) ?? row.forecast_date ?? row.due_date ?? row.actual_date;
}

/**
 * The diamond for a milestone, on milestoneDate. When a forecast has moved it, planX marks where
 * it was planned.
 */
export function diamondFor(row: MilestoneSource, scale: GanttScale): GanttDiamond | null {
  const at = milestoneDate(row);
  const x = scale.x(at);
  if (x === null) return null;
  const mid = (d: string | null) => {
    const a = scale.x(d);
    const b = scale.xEnd(d);
    return a === null || b === null ? null : (a + b) / 2;
  };
  const centre = mid(at)!;
  const moved = row.status !== 'complete' && row.forecast_date && row.due_date && row.forecast_date !== row.due_date;
  return { x: centre, planX: moved ? mid(row.due_date) : null };
}

/** Today's line: the middle of today. */
export function todayX(scale: GanttScale, today: string): number {
  return ((scale.x(today) ?? 0) + (scale.xEnd(today) ?? 0)) / 2;
}

/**
 * The day at a point on the chart: the inverse of scale.x, clamped to the months drawn. Dragging
 * a bar or diamond turns where it is dropped into a date with it.
 */
export function dateAt(scale: GanttScale, x: number): string {
  const px = scale.monthPx;
  const clamped = Math.min(Math.max(0, x), scale.width - 0.001);
  const index = scale.first + Math.floor(clamped / px);
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  const dim = daysIn(y, m);
  const d = Math.min(dim, Math.floor(((clamped % px) / px) * dim) + 1);
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// ---- Rows -------------------------------------------------------------------------------------

export type GanttRow = {
  kind: GanttKind;
  /** 0 workstream, 1 deliverable, 2 activity or milestone. */
  level: 0 | 1 | 2;
  source: GanttSource;
  /** A heading repeated at the top of a page because its items carry on from the page before. */
  continued: boolean;
};

/**
 * A key that sorts items by when they start (a milestone by the date its diamond is on), then by
 * ID. Undated items go last.
 */
function when(row: GanttSource): string {
  const date = row.object_type === 'milestone' ? milestoneDate(row) : (row.start_date ?? row.forecast_date ?? row.due_date ?? row.actual_date);
  return `${date ?? '9999-99-99'} ${row.object_id}`;
}

/**
 * The rows in order: each workstream, then each of its deliverables with that deliverable's
 * activities and milestones by date. Milestones under no deliverable come last, under a heading
 * of their own (the page labels it), so they are never shown under another deliverable.
 */
export function ganttRows(sources: GanttSource[]): GanttRow[] {
  const byId = (a: GanttSource, b: GanttSource) => a.object_id.localeCompare(b.object_id);
  const workstreams = sources.filter((s) => s.object_type === 'workstream').sort(byId);
  const deliverables = sources.filter((s) => s.object_type === 'deliverable').sort(byId);
  const items = sources.filter((s) => s.object_type === 'activity' || s.object_type === 'milestone').sort((a, b) => when(a).localeCompare(when(b)));
  const rows: GanttRow[] = [];
  const row = (source: GanttSource, level: GanttRow['level']): GanttRow => ({ kind: source.object_type, level, source, continued: false });
  const placed = new Set<string>();
  const addDeliverable = (d: GanttSource) => {
    rows.push(row(d, 1));
    placed.add(`deliverable:${d.object_id}`);
    for (const item of items.filter((i) => i.deliverable_id === d.object_id)) {
      rows.push(row(item, 2));
      placed.add(`${item.object_type}:${item.object_id}`);
    }
  };
  for (const w of workstreams) {
    rows.push(row(w, 0));
    placed.add(`workstream:${w.object_id}`);
    for (const d of deliverables.filter((x) => x.workstream_id === w.object_id)) addDeliverable(d);
  }
  // A deliverable whose workstream the person cannot see still shows, after the workstreams.
  for (const d of deliverables.filter((x) => !placed.has(`deliverable:${x.object_id}`))) addDeliverable(d);
  // Items left: no deliverable, or one the person cannot see.
  for (const item of items.filter((i) => !placed.has(`${i.object_type}:${i.object_id}`))) rows.push(row(item, 2));
  return rows;
}

/** True for an item placed under no deliverable heading (the page puts a heading before the first). */
export function looseItem(row: GanttRow, rows: GanttRow[]): boolean {
  if (row.level !== 2) return false;
  const shown = rows.some((r) => r.kind === 'deliverable' && r.source.object_id === row.source.deliverable_id);
  return !shown;
}

/**
 * True for a deliverable whose workstream is not on the chart (cancelled, or one the person cannot
 * see). The page puts a heading before the first, so it never looks as if it sits under the
 * workstream above it.
 */
export function orphanDeliverable(row: GanttRow, rows: GanttRow[]): boolean {
  if (row.kind !== 'deliverable') return false;
  return !rows.some((r) => r.kind === 'workstream' && r.source.object_id === row.source.workstream_id);
}

export type GanttPage = { rows: GanttRow[]; page: number; pages: number; total: number; from: number; to: number };

/**
 * One page of rows. A page that starts inside a workstream or deliverable repeats its heading at
 * the top, marked continued, so every item still shows where it belongs. Headings repeated this
 * way do not count towards the 50.
 */
export function ganttPage(rows: GanttRow[], page: number, size = GANTT_PAGE_SIZE): GanttPage {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (current - 1) * size;
  const slice = rows.slice(start, start + size);
  const heads: GanttRow[] = [];
  const firstRow = slice[0];
  if (firstRow && firstRow.level > 0) {
    const before = rows.slice(0, start);
    const lastOf = (level: 0 | 1) => [...before].reverse().find((r) => r.level === level);
    const deliverable = firstRow.level === 2 ? lastOf(1) : undefined;
    const workstream = lastOf(0);
    const inDeliverable = deliverable && firstRow.source.deliverable_id === deliverable.source.object_id;
    const inWorkstream =
      workstream &&
      (firstRow.level === 1 ? firstRow.source.workstream_id === workstream.source.object_id : inDeliverable && deliverable!.source.workstream_id === workstream.source.object_id);
    if (inWorkstream) heads.push({ ...workstream!, continued: true });
    if (inDeliverable) heads.push({ ...deliverable!, continued: true });
  }
  return { rows: [...heads, ...slice], page: current, pages, total, from: total === 0 ? 0 : start + 1, to: start + slice.length };
}
