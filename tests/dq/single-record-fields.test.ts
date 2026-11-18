// One record at a time on screen (decisions 166 and 167). No rule changed: a new workstream,
// instrument, activity or milestone, and the fields the update card gained (name, type of
// workstream, description, start date, type of milestone, pathway stage, decision gate), are
// checked by the rules that already check those records in a workbook. One passing and one
// failing case for each new record and each newly settable field, built with the same functions
// the forms use, so what is tested is what the forms send.
import { describe, expect, it } from 'vitest';
import { runGate } from '../../src/lib/gate/engine';
import type { GateRow } from '../../src/lib/gate/types';
import { buildUpdateRow, cardFields, formValue, type DeliveryEntity } from '../../src/lib/item-rows';
import { ADD_SECTIONS, fieldsOf, parentFields, parentValue, readSingle, singleCreateRow, type Addable, type Parent } from '../../src/lib/single-record';
import { buildCase, PERSON } from './harness';

const PARENTS: Parent[] = [
  { value: parentValue('reform', 'RA1'), reform: 'RA1', label: 'RA1 · Agricultural Finance' },
  { value: parentValue('workstream', 'WS-RA1-01'), reform: 'RA1', label: 'WS-RA1-01 · Credit guarantees' },
  { value: parentValue('deliverable', 'DL-RA1-001'), reform: 'RA1', label: 'DL-RA1-001 · Credit guarantee reform note' },
];
const LISTS = {
  workstream_type: ['policy', 'technical', 'regulatory_reform', 'financing_instrument'],
  milestone_type: ['legal', 'technical', 'consultation', 'approval', 'operational'],
  pathway_stage: ['problem_identified', 'reform_agreed', 'technical_design', 'consultation'],
  instrument_type: ['law', 'decree', 'regulation'],
};
const STORED = {
  'workstream:WS-RA1-01': { workstream_id: 'WS-RA1-01', reform_id: 'RA1', name: 'Credit guarantees', workstream_type: 'policy', status: 'on_track', progress_pct: 30, start_date: '2026-07-01', due_date: '2027-06-30', owner_institution: 'BCC', next_action: 'Agree the technical note', last_confirmed_at: '2026-11-10T09:00:00Z' },
  'deliverable:DL-RA1-001': { deliverable_id: 'DL-RA1-001', workstream_id: 'WS-RA1-01', name: 'Credit guarantee reform note', description: 'The note that sets out the guarantee', status: 'on_track', progress_pct: 40, start_date: '2026-07-01', due_date: '2026-12-15', owner_person_id: PERSON, next_action: 'Complete the parameters', evidence_confidence: 'medium', acceptance_criteria: 'Validated by the central bank', last_confirmed_at: '2026-11-10T09:00:00Z' },
  'activity:AC-RA1-0001': { activity_id: 'AC-RA1-0001', deliverable_id: 'DL-RA1-001', name: 'Draft the technical note', status: 'on_track', progress_pct: 20, start_date: '2026-07-01', due_date: '2026-12-01', owner_person_id: PERSON, next_action: 'Share the first draft', last_confirmed_at: '2026-11-10T09:00:00Z' },
};
const context = (rows: number) => {
  const base = buildCase({ route: 'web_form', rows: [] }).context;
  return {
    lists: { ...base.lists, ...LISTS },
    existing: [...(base.existing ?? []), 'activity:AC-RA1-0001', ...LISTS.pathway_stage.map((s) => `pathway_stage:${s}`)],
    stored: { ...base.stored, ...STORED },
    owners: { 'workstream:WS-RA1-01': { institution: 'BCC', parent: null }, 'deliverable:DL-RA1-001': { institution: null, parent: 'WS-RA1-01' } },
    rowScope: Array.from({ length: rows }, () => true),
    rowReforms: Array.from({ length: rows }, () => ['RA1']),
  };
};
const run = (rows: GateRow[], extra: Record<string, unknown> = {}) => {
  const built = buildCase({ route: 'web_form', rows, context: { ...context(rows.length), ...extra } });
  return runGate(built.input, built.context);
};
const rules = (result: ReturnType<typeof run>, field?: string) => result.findings.filter((f) => field === undefined || f.field === field).map((f) => f.ruleId);

/** The row the add form sends for these answers, as the page builds it. */
function added(entity: Addable, parent: string, answers: Record<string, string>): GateRow {
  const fields = fieldsOf(ADD_SECTIONS[entity], true);
  const placed = parentFields(entity, parent, PARENTS);
  if (placed === null) throw new Error(`${parent} is not a place for a ${entity}`);
  return singleCreateRow(entity, placed, readSingle(fields, (name) => answers[name] ?? ''));
}
/** The row the update card sends when these fields are typed over what is stored. */
function carded(entity: DeliveryEntity, id: string, answers: Record<string, string>): GateRow {
  const stored = (context(1).stored as Record<string, Record<string, unknown>>)[`${entity}:${id}`]!;
  const values = Object.fromEntries(Object.entries(answers).map(([field, raw]) => [field, formValue(field, raw)]));
  return buildUpdateRow({ entity, id, record: stored, version: 'v1' }, values, cardFields(entity, true));
}

// The form opens on "not started" with progress 0, as a new record is.
const PLAN = { status: 'not_started', progress_pct: '0', start_date: '2026-12-01', due_date: '2027-03-31', next_action: 'Agree the work plan with the central bank' };
const GOOD: Record<Addable, { parent: string; answers: Record<string, string> }> = {
  workstream: { parent: 'reform:RA1', answers: { name: 'Warehouse receipt financing', workstream_type: 'financing_instrument', owner_institution: 'BCC', ...PLAN } },
  deliverable: { parent: 'workstream:WS-RA1-01', answers: { name: 'Warehouse receipt regulation', description: 'The regulation that lets banks lend against stored produce', instrument_type: 'regulation', acceptance_criteria: 'Adopted by the central bank board', ...PLAN } },
  activity: { parent: 'deliverable:DL-RA1-001', answers: { name: 'Consult the commercial banks', ...PLAN } },
  milestone: { parent: 'deliverable:DL-RA1-001', answers: { name: 'Draft regulation shared with banks', milestone_type: 'consultation', pathway_stage: 'consultation', is_decision_gate: 'false', status: 'not_started', planned_date: '2027-02-15', next_action: 'Send the draft to the banking association' } },
};

describe('a new record from the add form', () => {
  it.each(Object.keys(GOOD) as Addable[])('passes: a %s with its parent, a name, dates and a next action; the system will give the ID', (entity) => {
    const row = added(entity, GOOD[entity].parent, GOOD[entity].answers);
    expect(row.op).toBe('create');
    expect(row.id).toBeUndefined();
    const result = run([row]);
    expect(result.findings.filter((f) => f.severity === 'error')).toEqual([]);
    expect(result.outcome).toBe('pass');
    expect(result.checksRun['B01']).toBe(1);
    expect(result.checksRun['B03']).toBe(1);
  });

  it('a milestone under an instrument names the reform and the instrument; under the reform, the reform alone', () => {
    expect(added('milestone', 'deliverable:DL-RA1-001', GOOD.milestone.answers).fields).toMatchObject({ scope: 'reform', reform_id: 'RA1', deliverable_id: 'DL-RA1-001' });
    const loose = added('milestone', 'reform:RA1', { ...GOOD.milestone.answers, owner_institution: 'BCC' });
    expect(loose.fields).toMatchObject({ scope: 'reform', reform_id: 'RA1' });
    expect(loose.fields).not.toHaveProperty('deliverable_id');
    expect(run([loose]).outcome).toBe('pass');
  });

  it.each(Object.keys(GOOD) as Addable[])('fails: a %s under a parent that does not exist (B03)', (entity) => {
    const row = added(entity, GOOD[entity].parent, GOOD[entity].answers);
    const field = entity === 'workstream' ? 'reform_id' : entity === 'deliverable' ? 'workstream_id' : 'deliverable_id';
    const gone = String(row.fields![field]);
    const result = run([row], { existing: (context(1).existing as string[]).filter((key) => !key.endsWith(`:${gone}`)) });
    expect(rules(result, field)).toEqual(['B03']);
    expect(result.outcome).toBe('reject');
  });

  it.each(Object.keys(GOOD) as Addable[])('fails: a %s the sender may not add there (B11)', (entity) => {
    const result = run([added(entity, GOOD[entity].parent, GOOD[entity].answers)], { rowScope: [false] });
    expect(rules(result)).toContain('B11');
    expect(result.outcome).toBe('reject');
  });

  it('fails: a new open workstream that names no institution and no person (B08)', () => {
    const { owner_institution: _none, ...answers } = GOOD.workstream.answers;
    const result = run([added('workstream', 'reform:RA1', answers)]);
    expect(rules(result, 'owner_institution')).toEqual(['B08']);
    expect(result.outcome).toBe('reject');
  });

  it('passes: a new instrument with no institution of its own answers to its workstream (B08)', () => {
    expect(GOOD.deliverable.answers).not.toHaveProperty('owner_institution');
    expect(rules(run([added('deliverable', 'workstream:WS-RA1-01', GOOD.deliverable.answers)]), 'owner_institution')).toEqual([]);
  });

  it('fails: a type of workstream that is not on the list (B04)', () => {
    const result = run([added('workstream', 'reform:RA1', { ...GOOD.workstream.answers, workstream_type: 'strategy' })]);
    expect(rules(result, 'workstream_type')).toEqual(['B04']);
  });

  it('fails: a start date after the due date (B06)', () => {
    const result = run([added('activity', 'deliverable:DL-RA1-001', { ...GOOD.activity.answers, start_date: '2027-06-01' })]);
    expect(rules(result, 'start_date')).toEqual(['B06']);
  });
});

describe('the fields the update card gained', () => {
  const cases: [DeliveryEntity, string, string, string, string, string][] = [
    // entity, id, field, a good value, a bad value, the rule that refuses the bad one
    ['workstream', 'WS-RA1-01', 'workstream_type', 'regulatory_reform', 'strategy', 'B04'],
    ['workstream', 'WS-RA1-01', 'name', 'Credit guarantees and risk sharing', '<b>Credit</b>', 'B14'],
    ['workstream', 'WS-RA1-01', 'start_date', '2026-08-01', '2027-08-01', 'B06'],
    ['deliverable', 'DL-RA1-001', 'name', 'Credit guarantee regulation', '<i>Note</i>', 'B14'],
    ['deliverable', 'DL-RA1-001', 'description', 'Sets out who guarantees what, and for how much', 'x'.repeat(2001), 'B14'],
    ['deliverable', 'DL-RA1-001', 'start_date', '2026-08-01', '01/08/2026', 'B05'],
    ['activity', 'AC-RA1-0001', 'name', 'Draft and cost the technical note', 'javascript:alert(1)', 'B14'],
    ['activity', 'AC-RA1-0001', 'start_date', '2026-08-01', '2027-01-15', 'B06'],
    ['milestone', 'MS-001', 'name', 'Land registry decree adopted by the council', '<u>Decree</u>', 'B14'],
    ['milestone', 'MS-001', 'milestone_type', 'legal', 'ceremony', 'B04'],
    ['milestone', 'MS-001', 'pathway_stage', 'reform_agreed', 'somewhere', 'B04'],
    ['milestone', 'MS-001', 'is_decision_gate', 'true', 'perhaps', 'B04'],
  ];

  it.each(cases)('%s %s: the card can set %s', (entity, _id, field) => {
    expect(cardFields(entity, false)).toContain(field);
  });

  it.each(cases)('passes: %s %s with %s set to "%s"', (entity, id, field, good) => {
    const row = carded(entity, id, { [field]: good });
    expect(Object.keys(row.fields ?? {})).toEqual([field]);
    const result = run([row]);
    expect(rules(result, field)).toEqual([]);
    expect(result.findings.filter((f) => f.severity === 'error')).toEqual([]);
  });

  it.each(cases)('fails: %s %s with %s set to something it cannot be', (entity, id, field, _good, bad, rule) => {
    const result = run([carded(entity, id, { [field]: bad })]);
    expect(rules(result, field)).toContain(rule);
    expect(result.outcome).toBe('reject');
  });

  it('a decision gate is sent as yes or no, never as text', () => {
    expect(carded('milestone', 'MS-001', { is_decision_gate: 'true' }).fields).toEqual({ is_decision_gate: true });
  });

  it('a name or a type of workstream left blank is not a change', () => {
    expect(carded('workstream', 'WS-RA1-01', { name: '  ', workstream_type: '' }).fields).toEqual({});
    expect(carded('milestone', 'MS-001', { name: '' }).fields).toEqual({});
  });

  it('a description or a type of milestone can be cleared', () => {
    expect(carded('deliverable', 'DL-RA1-001', { description: '' }).fields).toEqual({ description: null });
  });
});
