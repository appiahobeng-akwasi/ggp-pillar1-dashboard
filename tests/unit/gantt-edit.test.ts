// Changing the plan on the Gantt chart (decision 206): the dates a drag makes, the rows a change
// becomes, what is refused, and what a change affects.
import { describe, expect, it } from 'vitest';
import { dateAt, EDIT_ROOM_MONTHS, ganttScale, isZoom, monthWidth, scaleFrom, type GanttSource } from '../../src/lib/gantt';
import {
  addDays,
  changeRows,
  daysBetween,
  edgeDate,
  editable,
  ganttImpact,
  isDate,
  MAX_EDITS,
  moveBy,
  needsReason,
  readEdits,
  withEnd,
  withStart,
  type EditItem,
  type Plan,
  type StageInfo,
} from '../../src/lib/gantt-edit';
import { notAForm } from '../../src/lib/security/body-limit';
import { LIMITS, ruleFor } from '../../src/lib/security/rate-limit';

const item = (over: Partial<EditItem> & Pick<EditItem, 'kind' | 'id'>): EditItem => ({
  name: `Name of ${over.id}`,
  start: null,
  end: null,
  status: 'on_track',
  version: '2026-11-18 00:00:00+00',
  deliverableId: null,
  workstreamId: null,
  stage: null,
  gate: false,
  ...over,
});

// A workstream, its instrument, an activity and a milestone under the instrument.
const ws = item({ kind: 'workstream', id: 'WS-1', start: '2026-07-01', end: '2027-06-30' });
const dl = item({ kind: 'deliverable', id: 'DL-1', workstreamId: 'WS-1', start: '2026-07-01', end: '2027-03-31' });
const ac = item({ kind: 'activity', id: 'AC-1', deliverableId: 'DL-1', start: '2026-09-01', end: '2026-12-31' });
const ms = item({ kind: 'milestone', id: 'MS-1', deliverableId: 'DL-1', end: '2027-01-31', stage: 'validation', gate: true });
const items = [ws, dl, ac, ms];
const stages: StageInfo[] = [
  { code: 'technical_design', label: 'Technical design', order: 3, status: 'complete', entry: '2026-08-01', exit: '2026-10-31' },
  { code: 'validation', label: 'Validation', order: 5, status: 'not_started', entry: null, exit: '2027-02-28' },
];
const edit = (...pairs: [EditItem, Plan][]) => new Map(pairs.map(([i, p]) => [`${i.kind}:${i.id}`, p]));

describe('dates', () => {
  it('knows a real date from a look-alike', () => {
    expect(isDate('2027-02-28')).toBe(true);
    expect(isDate('2027-02-29')).toBe(false);
    expect(isDate('2027-2-1')).toBe(false);
    expect(isDate(20270201)).toBe(false);
  });
  it('counts days across months and years', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2027-01-02', '2026-12-30')).toBe(-3);
  });
  it('moves a whole bar, keeping its length; a milestone has only its planned date', () => {
    expect(moveBy({ start: '2026-09-01', end: '2026-12-31' }, 7)).toEqual({ start: '2026-09-08', end: '2027-01-07' });
    expect(moveBy({ start: null, end: '2027-01-31' }, -31)).toEqual({ start: null, end: '2026-12-31' });
  });
  it('never lets a start pass the end, or an end come before the start (rule B06)', () => {
    expect(withStart({ start: '2026-09-01', end: '2026-12-31' }, '2027-02-01')).toEqual({ start: '2026-12-31', end: '2026-12-31' });
    expect(withEnd({ start: '2026-09-01', end: '2026-12-31' }, '2026-08-01')).toEqual({ start: '2026-09-01', end: '2026-09-01' });
  });
  it('moves only open work: done and cancelled items keep their dates', () => {
    expect(editable({ kind: 'activity', status: 'at_risk' })).toBe(true);
    expect(editable({ kind: 'activity', status: 'complete' })).toBe(false);
    expect(editable({ kind: 'milestone', status: 'cancelled' })).toBe(false);
    expect(editable({ kind: 'risk', status: 'open' })).toBe(false);
  });
});

describe('the chart scale, both ways', () => {
  it('turns a point on the chart back into the day drawn there, at every zoom', () => {
    for (const zoom of ['weeks', 'months', 'quarters'] as const) {
      const scale = scaleFrom(2026 * 12 + 6, 18, monthWidth(18, zoom));
      for (const day of ['2026-07-01', '2026-11-15', '2027-02-28', '2027-12-31']) {
        expect(dateAt(scale, scale.x(day)! + 0.01)).toBe(day);
        expect(dateAt(scale, scale.xEnd(day)! - 0.01)).toBe(day);
      }
    }
  });
  it('keeps a point off the chart to its first or last day', () => {
    const scale = scaleFrom(2026 * 12 + 6, 6, 80);
    expect(dateAt(scale, -50)).toBe('2026-07-01');
    expect(dateAt(scale, scale.width + 50)).toBe('2026-12-31');
  });
  it('drops a bar end on the day whose edge it stands at: the right end is the end of its day', () => {
    const scale = scaleFrom(2027 * 12, 3, monthWidth(3, 'weeks'));
    // Dragging the right end of 10 Jan exactly to where 17 Jan ends gives 17 Jan, not 18 Jan.
    const shift = scale.xEnd('2027-01-17')! - scale.xEnd('2027-01-10')!;
    expect(edgeDate(scale, scale.xEnd('2027-01-10')! + shift, 'end')).toBe('2027-01-17');
    expect(edgeDate(scale, scale.x('2027-01-10')! + shift, 'start')).toBe('2027-01-17');
    // Not quite there: the nearest edge wins.
    const day = scale.xEnd('2027-01-17')! - scale.x('2027-01-17')!;
    expect(edgeDate(scale, scale.xEnd('2027-01-17')! + day * 0.3, 'end')).toBe('2027-01-17');
    expect(edgeDate(scale, scale.xEnd('2027-01-17')! + day * 0.7, 'end')).toBe('2027-01-18');
    expect(edgeDate(scale, scale.x('2027-01-17')! - day * 0.3, 'start')).toBe('2027-01-17');
    expect(edgeDate(scale, scale.x('2027-01-17')! - day * 0.7, 'start')).toBe('2027-01-16');
    // Never off the chart.
    expect(edgeDate(scale, -40, 'end')).toBe('2027-01-01');
    expect(edgeDate(scale, scale.width + 40, 'start')).toBe('2027-03-31');
  });
  it('gives someone changing dates months of room either side, but never outside 2026 to 2031 (rule B05)', () => {
    const row = { start_date: '2026-03-10', due_date: '2031-09-30', forecast_date: null, actual_date: null } as GanttSource;
    const keys = (room: number) => ganttScale([row], '2026-12-04', 'months', room).months.map((m) => m.key);
    expect(keys(0)[0]).toBe('2026-03');
    expect(keys(EDIT_ROOM_MONTHS)[0]).toBe('2026-01');
    expect(keys(EDIT_ROOM_MONTHS).at(-1)).toBe('2031-12');
    const short = { ...row, start_date: '2027-01-10', due_date: '2027-03-31' } as GanttSource;
    const months = ganttScale([short], '2027-02-01', 'months', EDIT_ROOM_MONTHS).months.map((m) => m.key);
    expect([months[0], months.at(-1)]).toEqual(['2026-07', '2027-09']);
  });
  it('draws weeks wider and quarters narrower than months', () => {
    expect(monthWidth(18, 'weeks')).toBeGreaterThan(monthWidth(18, 'months'));
    expect(monthWidth(18, 'quarters')).toBeLessThan(monthWidth(18, 'months'));
    expect(isZoom('weeks')).toBe(true);
    expect(isZoom('days')).toBe(false);
  });
});

describe('the update a change becomes', () => {
  it('names the fields the records use, with the version each was changed from', () => {
    const rows = changeRows(
      [
        { item: ac, before: { start: ac.start, end: ac.end }, after: { start: '2026-09-15', end: ac.end } },
        { item: ms, before: { start: null, end: ms.end }, after: { start: null, end: '2027-02-15' } },
      ],
      'Ministry review moved',
    );
    expect(rows).toEqual([
      { entity: 'activity', op: 'update', id: 'AC-1', fields: { start_date: '2026-09-15' }, base_updated_at: ac.version },
      { entity: 'milestone', op: 'update', id: 'MS-1', fields: { planned_date: '2027-02-15', date_change_reason: 'Ministry review moved' }, base_updated_at: ms.version },
    ]);
  });
  it('asks for a reason only when a due date or planned date moves (rule B17)', () => {
    expect(needsReason([{ item: ac, before: { start: ac.start, end: ac.end }, after: { start: '2026-08-01', end: ac.end } }])).toBe(false);
    expect(needsReason([{ item: ac, before: { start: ac.start, end: ac.end }, after: { start: ac.start, end: '2027-01-15' } }])).toBe(true);
  });
});

describe('what is accepted from the page', () => {
  const good = { kind: 'activity', id: 'AC-1', start: '2026-09-15', end: '2026-12-31', version: ac.version };
  it('takes well-formed edits', () => {
    expect(readEdits([good, { kind: 'milestone', id: 'MS-1', start: null, end: '2027-02-15', version: ms.version }])).toHaveLength(2);
  });
  it('refuses the whole post when any edit is wrong', () => {
    expect(readEdits([])).toBeNull();
    expect(readEdits('AC-1')).toBeNull();
    expect(readEdits([{ ...good, kind: 'risk' }])).toBeNull();
    expect(readEdits([{ ...good, end: '2026-02-30' }])).toBeNull();
    expect(readEdits([{ ...good, start: '2027-01-01' }])).toBeNull();
    expect(readEdits([{ ...good, version: undefined }])).toBeNull();
    expect(readEdits([good, good])).toBeNull();
    expect(readEdits([{ kind: 'milestone', id: 'MS-1', start: '2027-01-01', end: '2027-02-15', version: ms.version }])).toBeNull();
    expect(readEdits(Array.from({ length: MAX_EDITS + 1 }, (_, i) => ({ ...good, id: `AC-${i}` })))).toBeNull();
  });
});

describe('what a change affects', () => {
  it('offers to move the instrument, then its workstream, when a milestone moves past both', () => {
    const impact = ganttImpact(items, edit([ms, { start: null, end: '2027-07-20' }]), stages);
    expect(impact.changes.map((c) => c.item.id)).toEqual(['MS-1']);
    expect(impact.extensions.map((e) => [e.item.id, e.after])).toEqual([
      ['DL-1', { start: '2026-07-01', end: '2027-07-20' }],
      ['WS-1', { start: '2026-07-01', end: '2027-07-20' }],
    ]);
    const types = impact.effects.map((e) => e.type);
    expect(types).toEqual(['parent_end', 'parent_end', 'stage_gate']);
    // The instrument, the workstream and the stage.
    expect(impact.affected).toBe(3);
  });
  it('offers an earlier start when an activity now starts before its instrument', () => {
    const impact = ganttImpact(items, edit([ac, { start: '2026-06-01', end: '2026-12-31' }]), stages);
    expect(impact.effects[0]).toMatchObject({ type: 'parent_start', parent: { id: 'DL-1' }, parentStart: '2026-07-01', newStart: '2026-06-01' });
    expect(impact.extensions.map((e) => e.item.id)).toEqual(['DL-1', 'WS-1']);
  });
  it('never overrules a parent the person moved: it reports what no longer fits instead', () => {
    const impact = ganttImpact(items, edit([dl, { start: '2026-10-01', end: '2026-12-15' }]), stages);
    expect(impact.extensions).toEqual([]);
    expect(impact.effects).toEqual([{ type: 'children_outside', parent: { kind: 'deliverable', id: 'DL-1', name: dl.name }, children: [expect.objectContaining({ id: 'AC-1' }), expect.objectContaining({ id: 'MS-1' })] }]);
    expect(impact.affected).toBe(2);
  });
  it('does not count an item the person moved as affected by another', () => {
    const impact = ganttImpact(items, edit([dl, { start: '2026-07-01', end: '2027-01-15' }], [ms, { start: null, end: '2027-02-15' }]), stages);
    expect(impact.effects.some((e) => e.type === 'children_outside')).toBe(true);
    expect(impact.extensions).toEqual([]);
    // MS-1 was moved by the person; only the stage it gates counts.
    expect(impact.affected).toBe(1);
  });
  it('says when a milestone of a stage already complete moves, or one now falls after its stage ends', () => {
    const done = item({ kind: 'milestone', id: 'MS-2', end: '2026-10-15', stage: 'technical_design' });
    const late = item({ kind: 'milestone', id: 'MS-3', end: '2027-02-01', stage: 'validation' });
    const impact = ganttImpact([...items, done, late], edit([done, { start: null, end: '2026-10-20' }], [late, { start: null, end: '2027-03-10' }]), stages);
    expect(impact.effects.map((e) => e.type)).toEqual(['stage_complete', 'after_stage_end']);
  });
  it('leaves out items that cannot move and plans that did not change', () => {
    const closed = item({ kind: 'activity', id: 'AC-2', status: 'complete', start: '2026-09-01', end: '2026-09-30' });
    const impact = ganttImpact([...items, closed], edit([closed, { start: '2026-10-01', end: '2026-10-30' }], [ac, { start: ac.start, end: ac.end }]), stages);
    expect(impact.changes).toEqual([]);
    expect(impact.affected).toBe(0);
  });
});

describe('the address that takes the change', () => {
  it('takes JSON, and counts against the limit for sending updates', () => {
    expect(notAForm('POST', '/api/gantt', 'application/json')).toBe(false);
    expect(notAForm('POST', '/api/gantty', 'application/json')).toBe(true);
    expect(ruleFor('POST', '/api/gantt')).toMatchObject({ limit: LIMITS.submit, by: 'user' });
  });
});
