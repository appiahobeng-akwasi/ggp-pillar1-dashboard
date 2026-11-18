// The Executive view's figures (decision 130): what counts as due, overdue and completed, and
// what each filter leaves in.
import { describe, expect, it } from 'vitest';
import { escalationHref, escalationMatches, isFiltered, linkedMatches, matches, NO_FILTER, orderEscalations, periodsOf, quarterMonths, quarterOf, readFilter, tally, widthStep, type Milestone } from '../../src/lib/executive';

const m = (over: Partial<Milestone> = {}): Milestone => ({
  object_id: 'MS-001',
  reform_id: 'RA1',
  status: 'on_track',
  due_date: '2026-08-15',
  days_overdue: 0,
  days_to_due: 10,
  is_stale: false,
  is_sample: false,
  owner_person_id: null,
  ...over,
});

describe('tally', () => {
  it('counts completed, due in 30 days, overdue and stale', () => {
    const rows = [
      m({ status: 'complete', days_to_due: null }),
      m({ days_to_due: 0 }),
      m({ days_to_due: 30 }),
      m({ days_to_due: 31 }),
      m({ days_to_due: null, days_overdue: 4, is_stale: true }),
    ];
    expect(tally(rows)).toEqual({ total: 5, completed: 1, due: 2, overdue: 1, stale: 1, percent: 20 });
  });

  it('an overdue milestone is not also "due"', () => {
    expect(tally([m({ days_to_due: null, days_overdue: 1 })])).toMatchObject({ due: 0, overdue: 1 });
  });

  it('leaves cancelled milestones out of every figure', () => {
    expect(tally([m({ status: 'cancelled', days_overdue: 9, is_stale: true }), m({ status: 'complete' })])).toEqual({ total: 1, completed: 1, due: 0, overdue: 0, stale: 0, percent: 100 });
  });

  it('a completed milestone is never stale or overdue', () => {
    expect(tally([m({ status: 'complete', is_stale: true, days_overdue: 3 })])).toMatchObject({ stale: 0, overdue: 0 });
  });

  it('gives no percentage when there is nothing to count', () => {
    expect(tally([]).percent).toBeNull();
    expect(tally([m({ status: 'cancelled' })]).percent).toBeNull();
  });

  it('rounds the percentage to a whole number', () => {
    const rows = [...Array.from({ length: 30 }, () => m({ status: 'complete' })), ...Array.from({ length: 21 }, () => m())];
    expect(tally(rows).percent).toBe(59);
  });
});

describe('quarters', () => {
  it('names the quarter a date falls in', () => {
    expect(quarterOf('2026-01-01')).toBe('2026-Q1');
    expect(quarterOf('2026-06-30')).toBe('2026-Q2');
    expect(quarterOf('2026-07-01')).toBe('2026-Q3');
    expect(quarterOf('2026-12-31')).toBe('2026-Q4');
    expect(quarterOf('not a date')).toBeNull();
    expect(quarterOf('2026-13-01')).toBeNull();
  });

  it('gives the months of a quarter', () => {
    expect(quarterMonths('2026-Q3')).toEqual({ year: 2026, first: 7, last: 9 });
    expect(quarterMonths('2026-Q5')).toBeNull();
  });

  it('lists each quarter with a milestone due in it once, earliest first', () => {
    expect(periodsOf([m({ due_date: '2027-01-10' }), m({ due_date: '2026-08-01' }), m({ due_date: '2026-09-30' }), m({ due_date: null })])).toEqual(['2026-Q3', '2027-Q1']);
  });
});

describe('matches', () => {
  it('with no filter, everything counts, programme-wide milestones too', () => {
    expect(matches(m({ reform_id: null }), NO_FILTER, null)).toBe(true);
  });

  it('a reform filter keeps that reform only, and leaves out programme-wide milestones', () => {
    const filter = { ...NO_FILTER, reform: 'RA2' };
    expect(matches(m({ reform_id: 'RA2' }), filter, null)).toBe(true);
    expect(matches(m({ reform_id: 'RA1' }), filter, null)).toBe(false);
    expect(matches(m({ reform_id: null }), filter, null)).toBe(false);
  });

  it('a stage filter keeps the reforms in that stage', () => {
    const inStage = new Set(['RA3']);
    expect(matches(m({ reform_id: 'RA3' }), { ...NO_FILTER, stage: 'consultation' }, inStage)).toBe(true);
    expect(matches(m({ reform_id: 'RA1' }), { ...NO_FILTER, stage: 'consultation' }, inStage)).toBe(false);
    expect(matches(m({ reform_id: null }), { ...NO_FILTER, stage: 'consultation' }, inStage)).toBe(false);
  });

  it('status, owner and period each narrow the set', () => {
    expect(matches(m({ status: 'delayed' }), { ...NO_FILTER, status: 'delayed' }, null)).toBe(true);
    expect(matches(m(), { ...NO_FILTER, status: 'delayed' }, null)).toBe(false);
    expect(matches(m({ owner_person_id: 'p1' }), { ...NO_FILTER, owner: 'p1' }, null)).toBe(true);
    expect(matches(m(), { ...NO_FILTER, owner: 'p1' }, null)).toBe(false);
    expect(matches(m({ due_date: '2026-08-15' }), { ...NO_FILTER, period: '2026-Q3' }, null)).toBe(true);
    expect(matches(m({ due_date: '2026-10-01' }), { ...NO_FILTER, period: '2026-Q3' }, null)).toBe(false);
    expect(matches(m({ due_date: null }), { ...NO_FILTER, period: '2026-Q3' }, null)).toBe(false);
  });
});

describe('linkedMatches (risks and decisions)', () => {
  const risk = { reforms: ['RA1', 'RA3'], owner_person_id: 'p1' };
  it('follows the reform, stage and owner filters', () => {
    expect(linkedMatches(risk, NO_FILTER, null)).toBe(true);
    expect(linkedMatches(risk, { ...NO_FILTER, reform: 'RA3' }, null)).toBe(true);
    expect(linkedMatches(risk, { ...NO_FILTER, reform: 'RA2' }, null)).toBe(false);
    expect(linkedMatches(risk, { ...NO_FILTER, stage: 'approval' }, new Set(['RA2']))).toBe(false);
    expect(linkedMatches(risk, { ...NO_FILTER, stage: 'approval' }, new Set(['RA1']))).toBe(true);
    expect(linkedMatches(risk, { ...NO_FILTER, owner: 'p2' }, null)).toBe(false);
  });

  it('is not narrowed by milestone status or period', () => {
    expect(linkedMatches(risk, { ...NO_FILTER, status: 'delayed', period: '2026-Q3' }, null)).toBe(true);
  });
});

describe('readFilter', () => {
  const allowed = { reforms: ['RA1', 'RA2'], stages: ['consultation'], statuses: ['delayed'], owners: ['p1'], periods: ['2026-Q3'] };
  it('reads the offered choices', () => {
    const filter = readFilter(new URLSearchParams('reform=RA2&stage=consultation&status=delayed&owner=p1&period=2026-Q3'), allowed);
    expect(filter).toEqual({ reform: 'RA2', stage: 'consultation', status: 'delayed', owner: 'p1', period: '2026-Q3' });
    expect(isFiltered(filter)).toBe(true);
  });

  it('ignores anything that was not offered', () => {
    const filter = readFilter(new URLSearchParams("reform=RA9&stage=<script>&status=x&owner='--&period=2026-Q9"), allowed);
    expect(filter).toEqual(NO_FILTER);
    expect(isFiltered(filter)).toBe(false);
  });
});

describe('widthStep', () => {
  it('draws a bar in 5% steps: nothing at zero, full only at 100, and never hides a share above zero', () => {
    expect(widthStep(0)).toBe(0);
    expect(widthStep(1)).toBe(5);
    expect(widthStep(11)).toBe(10);
    expect(widthStep(65)).toBe(65);
    expect(widthStep(98)).toBe(95);
    expect(widthStep(100)).toBe(100);
  });
});

describe("the Programme Director's list (decision 136)", () => {
  const row = (object_id: string, level: number, days_overdue: number) => ({ object_id, level, days_overdue });

  it('puts the highest level first, then the longest overdue, then the ID', () => {
    const rows = [row('MS-010', 3, 20), row('MS-002', 3, 90), row('MS-001', 3, 90), row('DL-RA1-002', 4, 15)];
    expect(orderEscalations(rows).map((r) => r.object_id)).toEqual(['DL-RA1-002', 'MS-001', 'MS-002', 'MS-010']);
    // The rows handed in keep their order.
    expect(rows[0]!.object_id).toBe('MS-010');
  });

  it('links each kind of item to the page that shows it', () => {
    expect(escalationHref('milestone', 'MS-112')).toBe('/items/milestone/MS-112');
    expect(escalationHref('deliverable', 'DL-RA1-002')).toBe('/items/deliverable/DL-RA1-002');
    expect(escalationHref('reform_stage', 'PT-004')).toBe('/pathway?stage=PT-004');
    expect(escalationHref('risk', 'R-01')).toBe('/risks?risk=R-01');
    expect(escalationHref('milestone', 'a/b?c')).toBe('/items/milestone/a%2Fb%3Fc');
  });

  it('gives no link to a kind of item with no page', () => {
    expect(escalationHref('decision', 'D-01')).toBeNull();
  });

  it('follows the reform, stage and owner filters; a programme-wide item belongs to no reform', () => {
    const inRa1 = { reform_id: 'RA1', owner_person_id: 'p1' };
    const programmeWide = { reform_id: null, owner_person_id: 'p1' };
    expect(escalationMatches(inRa1, NO_FILTER, null)).toBe(true);
    expect(escalationMatches(programmeWide, NO_FILTER, null)).toBe(true);
    expect(escalationMatches(inRa1, { ...NO_FILTER, reform: 'RA1' }, null)).toBe(true);
    expect(escalationMatches(inRa1, { ...NO_FILTER, reform: 'RA2' }, null)).toBe(false);
    expect(escalationMatches(programmeWide, { ...NO_FILTER, reform: 'RA1' }, null)).toBe(false);
    expect(escalationMatches(inRa1, { ...NO_FILTER, stage: 'approval' }, new Set(['RA2']))).toBe(false);
    expect(escalationMatches(inRa1, { ...NO_FILTER, owner: 'p2' }, null)).toBe(false);
    expect(escalationMatches(inRa1, { ...NO_FILTER, status: 'delayed', period: '2026-Q3' }, null)).toBe(true);
  });
});
