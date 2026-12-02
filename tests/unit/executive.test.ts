// The Executive view's figures (decisions 130 and 145): what counts as due, overdue and completed,
// what each filter leaves in, when a reform has started or is completed, progress by workstream,
// the order of the milestone and action lists, and where the tiles and lists lead (the high risks
// to the risk register, decision 194).
import { describe, expect, it } from 'vitest';
import {
  actionSourceHref,
  escalationHref,
  escalationMatches,
  institutionsOf,
  isFiltered,
  linkedMatches,
  matches,
  milestoneLists,
  NO_FILTER,
  NO_INSTITUTION,
  orderActions,
  orderEscalations,
  ownedMatches,
  periodsOf,
  quarterMonths,
  quarterOf,
  readFilter,
  reformStatus,
  reformStatusCounts,
  riskTileHref,
  risksByReform,
  tally,
  TILE_TARGETS,
  viewLink,
  widthStep,
  workstreamRows,
  type Milestone,
  type Workstream,
} from '../../src/lib/executive';

const m = (over: Partial<Milestone> = {}): Milestone => ({
  object_id: 'MS-001',
  reform_id: 'RA1',
  status: 'on_track',
  due_date: '2026-08-15',
  days_overdue: 0,
  days_to_due: 10,
  is_stale: false,
  is_sample: false,
  workstream_id: null,
  institution: null,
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

  it('status, institution and period each narrow the set', () => {
    expect(matches(m({ status: 'delayed' }), { ...NO_FILTER, status: 'delayed' }, null)).toBe(true);
    expect(matches(m(), { ...NO_FILTER, status: 'delayed' }, null)).toBe(false);
    expect(matches(m({ institution: 'BCC' }), { ...NO_FILTER, institution: 'BCC' }, null)).toBe(true);
    expect(matches(m({ institution: 'ARCA' }), { ...NO_FILTER, institution: 'BCC' }, null)).toBe(false);
    expect(matches(m(), { ...NO_FILTER, institution: 'BCC' }, null)).toBe(false);
    expect(matches(m({ due_date: '2026-08-15' }), { ...NO_FILTER, period: '2026-Q3' }, null)).toBe(true);
    expect(matches(m({ due_date: '2026-10-01' }), { ...NO_FILTER, period: '2026-Q3' }, null)).toBe(false);
    expect(matches(m({ due_date: null }), { ...NO_FILTER, period: '2026-Q3' }, null)).toBe(false);
  });

  it('"Not set" keeps the milestones that name no institution', () => {
    const filter = { ...NO_FILTER, institution: NO_INSTITUTION };
    expect(matches(m(), filter, null)).toBe(true);
    expect(matches(m({ institution: 'BCC' }), filter, null)).toBe(false);
  });

  it('a workstream filter keeps the milestones of its instruments; one under no instrument belongs to the reform only', () => {
    const filter = { ...NO_FILTER, reform: 'RA3', workstream: 'WS-RA3-02' };
    expect(matches(m({ reform_id: 'RA3', workstream_id: 'WS-RA3-02' }), filter, null)).toBe(true);
    expect(matches(m({ reform_id: 'RA3', workstream_id: 'WS-RA3-01' }), filter, null)).toBe(false);
    expect(matches(m({ reform_id: 'RA3', workstream_id: null }), filter, null)).toBe(false);
    expect(matches(m({ reform_id: null }), filter, null)).toBe(false);
  });
});

describe('linkedMatches (risks and decisions)', () => {
  const risk = { reforms: ['RA1', 'RA3'] };
  it('follows the reform and stage filters', () => {
    expect(linkedMatches(risk, NO_FILTER, null)).toBe(true);
    expect(linkedMatches(risk, { ...NO_FILTER, reform: 'RA3' }, null)).toBe(true);
    expect(linkedMatches(risk, { ...NO_FILTER, reform: 'RA2' }, null)).toBe(false);
    expect(linkedMatches(risk, { ...NO_FILTER, stage: 'approval' }, new Set(['RA2']))).toBe(false);
    expect(linkedMatches(risk, { ...NO_FILTER, stage: 'approval' }, new Set(['RA1']))).toBe(true);
  });

  it('is not narrowed by milestone status, period or institution', () => {
    expect(linkedMatches(risk, { ...NO_FILTER, status: 'delayed', period: '2026-Q3', institution: 'BCC' }, null)).toBe(true);
  });

  it('under a workstream filter it follows the reform the workstream belongs to', () => {
    const allowed = { reforms: ['RA1', 'RA2', 'RA3'], workstreams: [{ id: 'WS-RA2-01', reform_id: 'RA2' }, { id: 'WS-RA3-02', reform_id: 'RA3' }], stages: [], statuses: [], institutions: [], periods: [] };
    expect(linkedMatches(risk, readFilter(new URLSearchParams('workstream=WS-RA3-02'), allowed), null)).toBe(true);
    expect(linkedMatches(risk, readFilter(new URLSearchParams('workstream=WS-RA2-01'), allowed), null)).toBe(false);
  });
});

describe('ownedMatches (open actions and the Programme Director\'s list)', () => {
  const action = { reforms: ['RA1'], institution: 'BCC' };
  it('follows the reform and stage filters, and the institution filter by its own institution', () => {
    expect(ownedMatches(action, NO_FILTER, null)).toBe(true);
    expect(ownedMatches(action, { ...NO_FILTER, reform: 'RA2' }, null)).toBe(false);
    expect(ownedMatches(action, { ...NO_FILTER, stage: 'approval' }, new Set(['RA2']))).toBe(false);
    expect(ownedMatches(action, { ...NO_FILTER, institution: 'BCC' }, null)).toBe(true);
    expect(ownedMatches(action, { ...NO_FILTER, institution: 'ARCA' }, null)).toBe(false);
    expect(ownedMatches(action, { ...NO_FILTER, institution: NO_INSTITUTION }, null)).toBe(false);
    expect(ownedMatches({ reforms: ['RA1'], institution: null }, { ...NO_FILTER, institution: NO_INSTITUTION }, null)).toBe(true);
    expect(ownedMatches(action, { ...NO_FILTER, status: 'delayed', period: '2026-Q3' }, null)).toBe(true);
  });

  it('one linked to no reform is left out when a reform is chosen', () => {
    expect(ownedMatches({ reforms: [], institution: null }, NO_FILTER, null)).toBe(true);
    expect(ownedMatches({ reforms: [], institution: null }, { ...NO_FILTER, reform: 'RA1' }, null)).toBe(false);
  });
});

describe('readFilter', () => {
  const allowed = {
    reforms: ['RA1', 'RA2', 'RA3'],
    workstreams: [
      { id: 'WS-RA2-01', reform_id: 'RA2' },
      { id: 'WS-RA3-01', reform_id: 'RA3' },
      { id: 'WS-RA3-02', reform_id: 'RA3' },
    ],
    stages: ['consultation'],
    statuses: ['delayed'],
    institutions: ['ARCA', 'BCC / relevant public institutions to confirm'],
    periods: ['2026-Q3'],
  };
  it('reads the offered choices', () => {
    const filter = readFilter(new URLSearchParams('reform=RA2&workstream=WS-RA2-01&stage=consultation&status=delayed&institution=ARCA&period=2026-Q3'), allowed);
    expect(filter).toEqual({ reform: 'RA2', workstream: 'WS-RA2-01', stage: 'consultation', status: 'delayed', institution: 'ARCA', period: '2026-Q3' });
    expect(isFiltered(filter)).toBe(true);
  });

  it('ignores anything that was not offered', () => {
    const filter = readFilter(new URLSearchParams("reform=RA9&workstream=WS-RA9-01&stage=<script>&status=x&institution='--&owner=p1&period=2026-Q9"), allowed);
    expect(filter).toEqual(NO_FILTER);
    expect(isFiltered(filter)).toBe(false);
  });

  it('ignores a workstream that does not belong to the chosen reform', () => {
    expect(readFilter(new URLSearchParams('reform=RA2&workstream=WS-RA3-01'), allowed)).toEqual({ ...NO_FILTER, reform: 'RA2' });
  });

  it('a workstream chosen on its own brings its reform with it', () => {
    expect(readFilter(new URLSearchParams('workstream=WS-RA3-02'), allowed)).toEqual({ ...NO_FILTER, reform: 'RA3', workstream: 'WS-RA3-02' });
  });

  it('reads an institution written with spaces and a slash, and the "Not set" choice', () => {
    const params = new URLSearchParams({ institution: 'BCC / relevant public institutions to confirm' });
    expect(readFilter(params, allowed).institution).toBe('BCC / relevant public institutions to confirm');
    expect(readFilter(new URLSearchParams(`institution=${NO_INSTITUTION}`), allowed).institution).toBe(NO_INSTITUTION);
    expect(readFilter(new URLSearchParams(`institution=${NO_INSTITUTION}`), { ...allowed, institutions: [] }).institution).toBe(NO_INSTITUTION);
  });
});

describe('institutionsOf', () => {
  it('lists each institution named once, in alphabetical order, and never the "Not set" word itself', () => {
    expect(institutionsOf([{ institution: 'BCC' }, { institution: null }, { institution: 'ARCA' }, { institution: 'BCC' }, { institution: NO_INSTITUTION }])).toEqual(['ARCA', 'BCC']);
    expect(institutionsOf([])).toEqual([]);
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

  it('follows the reform, stage and institution filters; a programme-wide item belongs to no reform', () => {
    const inRa1 = { reform_id: 'RA1', institution: 'BCC' };
    const programmeWide = { reform_id: null, institution: null };
    expect(escalationMatches(inRa1, NO_FILTER, null)).toBe(true);
    expect(escalationMatches(programmeWide, NO_FILTER, null)).toBe(true);
    expect(escalationMatches(inRa1, { ...NO_FILTER, reform: 'RA1' }, null)).toBe(true);
    expect(escalationMatches(inRa1, { ...NO_FILTER, reform: 'RA2' }, null)).toBe(false);
    expect(escalationMatches(programmeWide, { ...NO_FILTER, reform: 'RA1' }, null)).toBe(false);
    expect(escalationMatches(inRa1, { ...NO_FILTER, stage: 'approval' }, new Set(['RA2']))).toBe(false);
    expect(escalationMatches(inRa1, { ...NO_FILTER, institution: 'ARCA' }, null)).toBe(false);
    expect(escalationMatches(inRa1, { ...NO_FILTER, institution: 'BCC' }, null)).toBe(true);
    expect(escalationMatches(programmeWide, { ...NO_FILTER, institution: NO_INSTITUTION }, null)).toBe(true);
    expect(escalationMatches(inRa1, { ...NO_FILTER, status: 'delayed', period: '2026-Q3' }, null)).toBe(true);
  });
});

describe('the status of a reform (decision 145)', () => {
  const FINAL = 'implementation'; // the last of the seven stages (decision 184)
  const stage = (code: string, status: string) => ({ stage: code, status });

  it('has not started while no stage is in progress, blocked or complete', () => {
    expect(reformStatus([stage('problem_identified', 'not_started'), stage(FINAL, 'not_started')], FINAL)).toBe('not_started');
    // No stage record at all: nothing says it has started.
    expect(reformStatus([], FINAL)).toBe('not_started');
  });

  it('is ongoing once any stage is in progress, blocked or complete', () => {
    expect(reformStatus([stage('problem_identified', 'in_progress'), stage(FINAL, 'not_started')], FINAL)).toBe('ongoing');
    expect(reformStatus([stage('problem_identified', 'blocked'), stage(FINAL, 'not_started')], FINAL)).toBe('ongoing');
    // Between stages: one is complete and the next has not started.
    expect(reformStatus([stage('problem_identified', 'complete'), stage('reform_agreed', 'not_started')], FINAL)).toBe('ongoing');
    // The final stage under way is not completion.
    expect(reformStatus([stage(FINAL, 'in_progress')], FINAL)).toBe('ongoing');
  });

  it('is completed only when its final stage is complete, whatever the earlier stages say', () => {
    expect(reformStatus([stage('problem_identified', 'complete'), stage(FINAL, 'complete')], FINAL)).toBe('completed');
    expect(reformStatus([stage('problem_identified', 'not_started'), stage(FINAL, 'complete')], FINAL)).toBe('completed');
    expect(reformStatus([stage('approval', 'complete')], FINAL)).toBe('ongoing');
  });

  it('counts the reforms in each status, and the three add up to the reforms shown', () => {
    const stages = [
      { reform_id: 'RA1', ...stage('problem_identified', 'complete') },
      { reform_id: 'RA1', ...stage(FINAL, 'complete') },
      { reform_id: 'RA2', ...stage('technical_design', 'in_progress') },
      { reform_id: 'RA3', ...stage('problem_identified', 'not_started') },
    ];
    expect(reformStatusCounts(['RA1', 'RA2', 'RA3', 'RA4'], stages, FINAL)).toEqual({ not_started: 2, ongoing: 1, completed: 1 });
    expect(reformStatusCounts(['RA2'], stages, FINAL)).toEqual({ not_started: 0, ongoing: 1, completed: 0 });
    expect(reformStatusCounts([], stages, FINAL)).toEqual({ not_started: 0, ongoing: 0, completed: 0 });
  });
});

describe('progress by workstream (decision 145)', () => {
  const ws = (object_id: string, reform_id: string): Workstream => ({ object_id, reform_id, name: object_id, institution: null, is_sample: false });
  const all = [ws('WS-RA1-01', 'RA1'), ws('WS-RA3-01', 'RA3'), ws('WS-RA3-02', 'RA3'), ws('WS-RA3-03', 'RA3')];
  const counted = [
    m({ object_id: 'MS-1', reform_id: 'RA3', workstream_id: 'WS-RA3-01', status: 'complete' }),
    m({ object_id: 'MS-2', reform_id: 'RA3', workstream_id: 'WS-RA3-01' }),
    m({ object_id: 'MS-3', reform_id: 'RA3', workstream_id: 'WS-RA3-01', status: 'cancelled' }),
    m({ object_id: 'MS-4', reform_id: 'RA3', workstream_id: 'WS-RA3-02' }),
    m({ object_id: 'MS-5', reform_id: 'RA3', workstream_id: null, status: 'complete' }),
    m({ object_id: 'MS-6', reform_id: 'RA1', workstream_id: 'WS-RA1-01', status: 'complete' }),
  ];

  it('gives no rows for a reform with one workstream', () => {
    expect(workstreamRows('RA1', all, counted, NO_FILTER)).toEqual([]);
    expect(workstreamRows('RA2', all, counted, NO_FILTER)).toEqual([]);
  });

  it('gives a row per workstream with the tally of its own milestones', () => {
    const rows = workstreamRows('RA3', all, counted, NO_FILTER);
    expect(rows.map((r) => r.workstream.object_id)).toEqual(['WS-RA3-01', 'WS-RA3-02', 'WS-RA3-03']);
    // The cancelled milestone is not counted; the milestone under no instrument counts for the reform only.
    expect(rows[0]!.tally).toMatchObject({ total: 2, completed: 1, percent: 50 });
    expect(rows[1]!.tally).toMatchObject({ total: 1, completed: 0, percent: 0 });
    expect(rows.reduce((sum, r) => sum + r.tally.total, 0)).toBe(3);
    expect(tally(counted.filter((x) => x.reform_id === 'RA3')).total).toBe(4);
  });

  it('a workstream with no milestones has no percentage, not 0%', () => {
    expect(workstreamRows('RA3', all, counted, NO_FILTER)[2]!.tally).toMatchObject({ total: 0, percent: null });
  });

  it('with a workstream chosen, lists that one only', () => {
    const filter = { ...NO_FILTER, reform: 'RA3', workstream: 'WS-RA3-02' };
    const rows = workstreamRows('RA3', all, counted.filter((x) => matches(x, filter, null)), filter);
    expect(rows.map((r) => r.workstream.object_id)).toEqual(['WS-RA3-02']);
    expect(rows[0]!.tally.total).toBe(1);
  });
});

describe('the milestone lists (decision 145)', () => {
  it('lists the overdue, longest overdue first, then those to come, soonest first', () => {
    const lists = milestoneLists([
      m({ object_id: 'MS-A', days_to_due: 40 }),
      m({ object_id: 'MS-B', days_to_due: null, days_overdue: 3 }),
      m({ object_id: 'MS-C', days_to_due: 0 }),
      m({ object_id: 'MS-D', days_to_due: null, days_overdue: 60 }),
      m({ object_id: 'MS-E', days_to_due: 12 }),
      m({ object_id: 'MS-F', days_to_due: 12 }),
    ]);
    expect(lists.overdue.map((x) => x.object_id)).toEqual(['MS-D', 'MS-B']);
    expect(lists.upcoming.map((x) => x.object_id)).toEqual(['MS-C', 'MS-E', 'MS-F', 'MS-A']);
  });

  it('leaves out completed and cancelled milestones, and those with no date', () => {
    const lists = milestoneLists([
      m({ object_id: 'MS-A', status: 'complete', days_to_due: null }),
      m({ object_id: 'MS-B', status: 'cancelled', days_to_due: 5 }),
      m({ object_id: 'MS-C', due_date: null, days_to_due: null }),
    ]);
    expect(lists).toEqual({ overdue: [], upcoming: [] });
  });

  it('agrees with the tiles: every overdue milestone is listed, and every one due in 30 days', () => {
    const rows = [m({ object_id: 'MS-A', days_to_due: 30 }), m({ object_id: 'MS-B', days_to_due: 31 }), m({ object_id: 'MS-C', days_to_due: null, days_overdue: 2 })];
    const lists = milestoneLists(rows);
    expect(lists.overdue).toHaveLength(tally(rows).overdue);
    expect(lists.upcoming.filter((x) => x.days_to_due! <= 30)).toHaveLength(tally(rows).due);
  });
});

describe('open actions (decision 145)', () => {
  const action = (action_id: string, due_date: string | null, days_overdue = 0) => ({ action_id, due_date, days_overdue });

  it('puts the overdue first, the longest overdue at the top, then by due date, undated last', () => {
    const rows = [action('AN-0001', '2026-12-31'), action('AN-0002', null), action('AN-0003', '2026-10-01', 48), action('AN-0004', '2026-11-30'), action('AN-0005', '2026-11-01', 17), action('AN-0006', '2026-11-30')];
    expect(orderActions(rows).map((a) => a.action_id)).toEqual(['AN-0003', 'AN-0005', 'AN-0004', 'AN-0006', 'AN-0001', 'AN-0002']);
    expect(rows[0]!.action_id).toBe('AN-0001');
  });

  it('links an action to the record it came from, told by its ID', () => {
    expect(actionSourceHref('DC-003')).toBe('/governance?decision=DC-003');
    expect(actionSourceHref('RK-012')).toBe('/risks?risk=RK-012');
    expect(actionSourceHref('DL-RA1-001')).toBe('/items/deliverable/DL-RA1-001');
    expect(actionSourceHref('WS-RA3-02')).toBe('/items/workstream/WS-RA3-02');
    expect(actionSourceHref('AC-RA1-0001')).toBe('/items/activity/AC-RA1-0001');
    expect(actionSourceHref('MS-014')).toBe('/items/milestone/MS-014');
  });

  it('gives no link where the source has no page or is not an ID', () => {
    expect(actionSourceHref(null)).toBeNull();
    expect(actionSourceHref('')).toBeNull();
    expect(actionSourceHref('Monthly review, October')).toBeNull();
    expect(actionSourceHref('DC-003"><script>')).toBeNull();
    expect(actionSourceHref('MS-014/../x')).toBeNull();
  });
});

describe('where the tiles and lists lead (decision 145)', () => {
  it('each tile points at its records on this page', () => {
    expect(TILE_TARGETS).toEqual({ reforms: 'xp-progress', risks: 'xp-risks', due: 'xp-upcoming', overdue: 'xp-overdue', decisions: 'xp-decisions', overall: 'xp-progress' });
  });

  it('a link to Pathway carries the reform, the status and the institution', () => {
    expect(viewLink('/pathway', NO_FILTER)).toBe('/pathway');
    expect(viewLink('/pathway', { ...NO_FILTER, reform: 'RA3', workstream: 'WS-RA3-02', stage: 'approval', status: 'delayed', institution: 'BCC / public', period: '2026-Q3' })).toBe('/pathway?reform=RA3&status=delayed&institution=BCC+%2F+public');
    expect(viewLink('/pathway', { ...NO_FILTER, institution: NO_INSTITUTION })).toBe('/pathway?institution=none');
  });

  it('a link to Risks or Governance carries the reform only', () => {
    expect(viewLink('/risks', { ...NO_FILTER, reform: 'RA2', status: 'delayed', institution: 'ARCA' })).toBe('/risks?reform=RA2');
    expect(viewLink('/governance', NO_FILTER)).toBe('/governance');
  });
});

describe('the high risks lead to the risk register (decision 194)', () => {
  it('the tile opens the register at the open high risks, of the reform chosen or of every reform', () => {
    expect(riskTileHref(NO_FILTER)).toBe('/risks?level=high');
    expect(riskTileHref({ ...NO_FILTER, reform: 'RA2' })).toBe('/risks?reform=RA2&level=high');
    // A workstream counts as its reform (readFilter sets it), and the milestone-only filters do not change the risks.
    expect(riskTileHref({ ...NO_FILTER, reform: 'RA3', workstream: 'WS-RA3-02', status: 'delayed', institution: 'ARCA', period: '2026-Q3' })).toBe('/risks?reform=RA3&level=high');
  });

  it('with a stage chosen, the tile stays on this page, where the list holds exactly what it counts', () => {
    expect(riskTileHref({ ...NO_FILTER, stage: 'consultation' })).toBe('#xp-risks');
    expect(riskTileHref({ ...NO_FILTER, reform: 'RA1', stage: 'approval' })).toBe(`#${TILE_TARGETS.risks}`);
  });

  it('counts each reform\'s risks, a risk linked to two reforms once for each', () => {
    const counts = risksByReform([{ reforms: ['RA1', 'RA3'] }, { reforms: ['RA1'] }, { reforms: [] }, { reforms: ['RA3', 'RA3'] }]);
    expect(Object.fromEntries(counts)).toEqual({ RA1: 2, RA3: 2 });
    expect(counts.get('RA2')).toBeUndefined();
    expect(risksByReform([]).size).toBe(0);
  });
});
