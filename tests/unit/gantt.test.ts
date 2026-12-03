import { describe, expect, it } from 'vitest';
import {
  barDates,
  barFor,
  diamondFor,
  GANTT_PAGE_SIZE,
  ganttPage,
  ganttRows,
  ganttScale,
  looseItem,
  MAX_MONTHS,
  milestoneDate,
  monthWidth,
  orphanDeliverable,
  todayX,
  type GanttSource,
} from '../../src/lib/gantt';

const base: Omit<GanttSource, 'object_type' | 'object_id'> = {
  reform_id: 'RA3',
  name: 'x',
  start_date: null,
  due_date: null,
  forecast_date: null,
  actual_date: null,
  status: 'on_track',
  progress_pct: null,
  rag: 'green',
  workstream_id: null,
  deliverable_id: null,
  is_sample: false,
};
const ws = (id: string): GanttSource => ({ ...base, object_type: 'workstream', object_id: id, workstream_id: id });
const dl = (id: string, w: string): GanttSource => ({ ...base, object_type: 'deliverable', object_id: id, workstream_id: w, deliverable_id: id });
const ac = (id: string, d: string | null, extra: Partial<GanttSource> = {}): GanttSource => ({ ...base, object_type: 'activity', object_id: id, deliverable_id: d, ...extra });
const ms = (id: string, d: string | null, extra: Partial<GanttSource> = {}): GanttSource => ({ ...base, object_type: 'milestone', object_id: id, deliverable_id: d, ...extra });

describe('Gantt scale', () => {
  it('runs from the earliest month to the latest, today included', () => {
    const scale = ganttScale([ac('AC-RA3-0001', null, { start_date: '2027-02-10', due_date: '2027-04-20' })], '2026-12-03');
    expect(scale.months.map((m) => m.key)).toEqual(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04']);
    expect(scale.monthPx).toBe(monthWidth(5));
    expect(scale.width).toBe(5 * scale.monthPx);
    expect(scale.x('2026-12-01')).toBe(0);
    expect(scale.xEnd('2027-04-30')).toBe(scale.width);
    // Every month is as wide: the 1st of a month starts its column.
    expect(scale.x('2027-03-01')).toBe(3 * scale.monthPx);
  });

  it('shows only the current month when nothing has a date', () => {
    expect(ganttScale([ac('AC-RA3-0001', null)], '2026-12-03').months.map((m) => m.key)).toEqual(['2026-12']);
  });

  it('keeps a long span to the most months, starting two years before today', () => {
    const scale = ganttScale([ac('AC-RA3-0001', null, { start_date: '2010-01-01', due_date: '2040-01-01' })], '2026-12-03');
    expect(scale.months).toHaveLength(MAX_MONTHS);
    expect(scale.months[0]!.key).toBe('2024-12');
    expect(scale.outside('2010-01-01')).toBe('before');
    expect(scale.outside('2040-01-01')).toBe('after');
    expect(scale.x('2010-01-01')).toBe(0);
    expect(scale.x('2040-01-01')).toBe(scale.width);
  });

  it('gives a short chart wider months, so it fills the screen', () => {
    expect([monthWidth(9), monthWidth(18), monthWidth(40)]).toEqual([80, 60, 48]);
  });

  it('refuses a today that is not a date', () => {
    expect(() => ganttScale([], 'today')).toThrow();
  });

  it('puts today in the middle of its day', () => {
    const scale = ganttScale([], '2026-12-16');
    expect(todayX(scale, '2026-12-16')).toBeCloseTo((15.5 / 31) * scale.monthPx);
  });
});

describe('Gantt bars and diamonds', () => {
  const scale = ganttScale([], '2027-01-15');
  // January 2027 only: 31 days over one month's width.
  const MONTH_PX = scale.monthPx;
  const day = MONTH_PX / 31;

  it('draws an activity from the start of its start day to the end of its due day, with progress', () => {
    const bar = barFor({ start_date: '2027-01-01', due_date: '2027-01-31', forecast_date: null, progress_pct: 25, status: 'on_track' }, scale)!;
    expect(bar.x).toBe(0);
    expect(bar.w).toBeCloseTo(MONTH_PX);
    expect(bar.done).toBeCloseTo(MONTH_PX / 4);
    expect(bar.slip).toBeNull();
  });

  it('counts a complete activity as all done, whatever its progress says', () => {
    expect(barFor({ start_date: '2027-01-01', due_date: '2027-01-10', forecast_date: null, progress_pct: 40, status: 'complete' }, scale)!.done).toBeCloseTo(10 * day);
  });

  it('leaves progress out when it is not known', () => {
    expect(barFor({ start_date: '2027-01-01', due_date: '2027-01-10', forecast_date: null, progress_pct: null, status: 'on_track' }, scale)!.done).toBeNull();
  });

  it('draws a later forecast as a slip after the bar', () => {
    const row = { start_date: '2027-01-01', due_date: '2027-01-31', forecast_date: '2027-02-28', progress_pct: 50, status: 'delayed' };
    const scale2 = ganttScale([ac('AC-RA3-0001', null, row)], '2027-02-01');
    const bar = barFor(row, scale2)!;
    expect(bar.slip!.x).toBeCloseTo(scale2.monthPx);
    expect(bar.slip!.w).toBeCloseTo(scale2.monthPx);
  });

  it('draws an activity with one date as a short bar, and none without dates', () => {
    expect(barFor({ start_date: null, due_date: '2027-01-10', forecast_date: null, progress_pct: null, status: 'on_track' }, scale)!.w).toBeGreaterThanOrEqual(4);
    expect(barFor({ start_date: null, due_date: null, forecast_date: null, progress_pct: null, status: 'on_track' }, scale)).toBeNull();
  });

  it('puts a milestone at its forecast, and marks where it was planned', () => {
    const d = diamondFor({ due_date: '2027-01-10', forecast_date: '2027-01-20', actual_date: null, status: 'at_risk' }, scale)!;
    expect(d.x).toBeCloseTo(19.5 * day);
    expect(d.planX).toBeCloseTo(9.5 * day);
  });

  it('puts a complete milestone at the day it was completed', () => {
    const d = diamondFor({ due_date: '2027-01-10', forecast_date: '2027-01-20', actual_date: '2027-01-05', status: 'complete' }, scale)!;
    expect(d.x).toBeCloseTo(4.5 * day);
    expect(d.planX).toBeNull();
  });

  it('draws a forecast with no due date dashed, never as the plan', () => {
    const row = { start_date: '2027-01-05', due_date: null, forecast_date: '2027-01-25', progress_pct: null, status: 'on_track' };
    const bar = barFor(row, scale)!;
    expect(bar.planned).toBe(false);
    expect(bar.slip).toBeNull();
    expect(barDates(row)).toMatchObject({ from: '2027-01-05', to: '2027-01-25', end: '2027-01-25', planned: false });
    expect(barFor({ ...row, due_date: '2027-01-20' }, scale)!.planned).toBe(true);
  });

  it('keeps a one-day bar on the last day of a month inside that month', () => {
    const scale2 = ganttScale([ac('AC-RA3-0001', null, { start_date: '2027-01-31', due_date: '2027-02-28' })], '2027-01-15');
    const bar = barFor({ start_date: '2027-01-31', due_date: '2027-01-31', forecast_date: null, progress_pct: null, status: 'on_track' }, scale2)!;
    expect(bar.w).toBe(4);
    expect(bar.x + bar.w).toBeCloseTo(scale2.monthPx);
  });

  it('dates a slip by its forecast, and not a complete item', () => {
    const row = { start_date: '2027-01-01', due_date: '2027-01-10', forecast_date: '2027-01-20', progress_pct: null, status: 'delayed' };
    expect(barDates(row)).toMatchObject({ end: '2027-01-20', slips: true });
    expect(barDates({ ...row, status: 'complete' })).toMatchObject({ end: '2027-01-10', slips: false });
  });

  it('has no diamond for a milestone without a date', () => {
    expect(diamondFor({ due_date: null, forecast_date: null, actual_date: null, status: 'not_started' }, scale)).toBeNull();
  });
});

describe('Gantt rows', () => {
  const sources = [
    ac('AC-RA3-0002', 'DL-RA3-001', { start_date: '2027-03-01' }),
    ms('MS-020', null, { due_date: '2027-02-01' }),
    dl('DL-RA3-002', 'WS-31'),
    ws('WS-31'),
    dl('DL-RA3-001', 'WS-31'),
    ac('AC-RA3-0001', 'DL-RA3-001', { start_date: '2027-01-01' }),
    ms('MS-010', 'DL-RA3-001', { due_date: '2027-02-01' }),
    ac('AC-RA3-0009', 'DL-RA3-001'),
    ac('AC-RA3-0005', 'DL-RA3-999', { start_date: '2027-01-01' }),
  ];

  it('orders workstream, deliverables, then their items by date; loose items last', () => {
    const rows = ganttRows(sources);
    expect(rows.map((r) => `${r.level}:${r.source.object_id}`)).toEqual([
      '0:WS-31',
      '1:DL-RA3-001',
      '2:AC-RA3-0001',
      '2:MS-010',
      '2:AC-RA3-0002',
      '2:AC-RA3-0009',
      '1:DL-RA3-002',
      '2:AC-RA3-0005',
      '2:MS-020',
    ]);
    expect(rows.filter((r) => looseItem(r, rows)).map((r) => r.source.object_id)).toEqual(['AC-RA3-0005', 'MS-020']);
  });

  it('shows a deliverable whose workstream cannot be seen, marked so the page heads it apart', () => {
    const rows = ganttRows([ws('WS-31'), dl('DL-RA3-002', 'WS-31'), dl('DL-RA3-001', 'WS-99'), ac('AC-RA3-0001', 'DL-RA3-001')]);
    expect(rows.map((r) => r.source.object_id)).toEqual(['WS-31', 'DL-RA3-002', 'DL-RA3-001', 'AC-RA3-0001']);
    expect(rows.filter((r) => orphanDeliverable(r, rows)).map((r) => r.source.object_id)).toEqual(['DL-RA3-001']);
  });

  it('orders a complete milestone by the day it was completed, where its diamond is', () => {
    const done = ms('MS-030', 'DL-RA3-001', { due_date: '2027-06-01', actual_date: '2026-12-01', status: 'complete' });
    const next = ms('MS-031', 'DL-RA3-001', { due_date: '2027-01-15' });
    expect(milestoneDate(done)).toBe('2026-12-01');
    const rows = ganttRows([dl('DL-RA3-001', 'WS-31'), next, done]);
    expect(rows.map((r) => r.source.object_id)).toEqual(['DL-RA3-001', 'MS-030', 'MS-031']);
  });
});

describe('Gantt pages', () => {
  const many = [ws('WS-31'), dl('DL-RA3-001', 'WS-31'), ...Array.from({ length: 120 }, (_, i) => ac(`AC-RA3-${String(i + 1).padStart(4, '0')}`, 'DL-RA3-001'))];
  const rows = ganttRows(many);

  it('pages at 50 and says where the page sits', () => {
    const first = ganttPage(rows, 1);
    expect(GANTT_PAGE_SIZE).toBe(50);
    expect(first.rows).toHaveLength(50);
    expect(first).toMatchObject({ page: 1, pages: 3, total: 122, from: 1, to: 50 });
    expect(ganttPage(rows, 3)).toMatchObject({ page: 3, from: 101, to: 122 });
  });

  it('repeats the workstream and deliverable headings at the top of a later page', () => {
    const second = ganttPage(rows, 2);
    expect(second.rows.slice(0, 3).map((r) => [r.source.object_id, r.continued])).toEqual([
      ['WS-31', true],
      ['DL-RA3-001', true],
      ['AC-RA3-0049', false],
    ]);
    expect(second.rows).toHaveLength(52);
  });

  it('turns a page out of range into the nearest one', () => {
    expect(ganttPage(rows, 99).page).toBe(3);
    expect(ganttPage(rows, -1).page).toBe(1);
    expect(ganttPage(rows, Number.NaN).page).toBe(1);
    expect(ganttPage([], 1)).toMatchObject({ page: 1, pages: 1, total: 0, from: 0, to: 0 });
  });
});
