// Rule set 1.4.0 (decision 147): what it changes from 1.3.0, each with a case that passes and a
// case that fails, and the same rows under 1.3.0 to show that a run under the earlier rule set is
// still checked the way that rule set meant.
//
//   B08  The owner of an open item is an institution or a named person. The institution may be
//        the item's own, or the one it takes from its instrument and then its workstream, in the
//        same submission or already stored. A risk or an action still needs a named person.
//   B14  The institutional owner is 200 characters or fewer (other text: 2,000).
//   A reform's own details (its names, lead institutions and scope note) are checked by the
//        eleven rules that check every record a submission can carry: `reform` is added to their
//        applies_to lists (decision 152). Those cases are in reform-details.test.ts.
//
// The lists are not part of the rule set: the six newer workstream types and the kinds of
// instrument are values of lookup_values, which rule B04 reads. They are tested here because the
// template's manifest now carries them.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import rulesFile from '../../rules/dq_rules.v1.json';
import manifest from '../../templates/template_manifest.v1.json';
import { runGate } from '../../src/lib/gate/engine';
import { parseRuleSet, type RuleSet } from '../../src/lib/gate/rules';
import { RULES_ADDED_IN_1_5_0 } from '../support/ruleset-1-5-0';
import { RULES_ADDED_IN_1_6_0 } from '../support/ruleset-1-6-0';
import { rulesBefore1_6_1 } from '../support/ruleset-1-6-1';
import type { GateContext, GateRow, Route } from '../../src/lib/gate/types';
import { INSTRUMENT_TYPES } from '../support/instrument-types';
import { RULES_THAT_CHECK_A_REFORM, withoutReformCovered } from '../support/reform-coverage';
import { buildCase, PERSON, type Fixture } from './harness';

/** Rule set 1.4.0 as it was: the file without the rules 1.5.0 and 1.6.0 add (decisions 191 and 205), with B09's one message (decision 211). */
const FILE_1_4_0 = { ...rulesFile, ruleset_version: '1.4.0', rules: rulesBefore1_6_1(rulesFile.rules).filter((r) => !RULES_ADDED_IN_1_5_0.includes(r.id) && !RULES_ADDED_IN_1_6_0.includes(r.id)) };
const RULE_SET_1_4_0: RuleSet = parseRuleSet(FILE_1_4_0);

/** Rule set 1.3.0 as it was: the same rules, with none of the settings 1.4.0 adds, and no general rule naming a reform. */
const RULE_SET_1_3_0: RuleSet = parseRuleSet({
  ...FILE_1_4_0,
  ruleset_version: '1.3.0',
  rules: withoutReformCovered(FILE_1_4_0).rules.map(({ params: _params, ...rule }: Record<string, unknown>) => rule),
});

const run = (rows: GateRow[], options: { route?: Route; context?: Partial<GateContext>; ruleSet?: RuleSet } = {}) => {
  const { input, context } = buildCase({ route: options.route ?? 'bulk_upload', rows, ...(options.context ? { context: options.context } : {}) });
  return runGate(input, context, options.ruleSet ?? RULE_SET_1_4_0);
};
const b08 = (rows: GateRow[], options: Parameters<typeof run>[1] = {}) => run(rows, options).findings.filter((f) => f.ruleId === 'B08');

const workstream = (fields: Record<string, unknown> = {}): GateRow => ({
  entity: 'workstream',
  op: 'create',
  id: 'WS-RA1-80',
  fields: { reform_id: 'RA1', name: 'Agricultural finance reform instruments', workstream_type: 'policy_framework', start_date: '2026-11-01', due_date: '2027-03-31', status: 'on_track', progress_pct: 20, next_action: 'Hold the first working group', ...fields },
  ref: { sheet: 'Workstreams', row: 2 },
});
const instrument = (fields: Record<string, unknown> = {}): GateRow => ({
  entity: 'deliverable',
  op: 'create',
  id: 'DL-RA1-800',
  fields: { workstream_id: 'WS-RA1-80', name: 'Agricultural credit guarantee decree', start_date: '2026-11-01', due_date: '2027-03-31', status: 'on_track', progress_pct: 20, next_action: 'Draft the decree', acceptance_criteria: 'Decree signed and published', ...fields },
  ref: { sheet: 'Deliverables', row: 2 },
});
const activity = (fields: Record<string, unknown> = {}): GateRow => ({
  entity: 'activity',
  op: 'create',
  id: 'AC-RA1-8000',
  fields: { deliverable_id: 'DL-RA1-800', name: 'Review the existing guarantee instruments', start_date: '2026-11-01', due_date: '2027-01-31', status: 'on_track', progress_pct: 20, next_action: 'Collect the texts', ...fields },
  ref: { sheet: 'Activities', row: 2 },
});
const milestone = (fields: Record<string, unknown> = {}): GateRow => ({
  entity: 'milestone',
  op: 'create',
  id: 'MS-800',
  fields: { reform_id: 'RA1', deliverable_id: 'DL-RA1-800', name: 'Draft decree sent for consultation', planned_date: '2027-02-15', status: 'on_track', next_action: 'Agree the list of consultees', ...fields },
  ref: { sheet: 'Milestones', row: 2 },
});

describe('rule set 1.4.0', () => {
  it('is the rule set in the file, with the same threshold and the same rules as 1.3.0', () => {
    expect(RULE_SET_1_4_0.version).toBe('1.4.0');
    expect(RULE_SET_1_4_0.threshold).toBe(80);
    expect(RULE_SET_1_4_0.rules.map((r) => r.id)).toEqual(RULE_SET_1_3_0.rules.map((r) => r.id));
    expect(RULE_SET_1_4_0.rules.map((r) => [r.id, r.tier, r.weight, r.routes, r.messageEn, r.messageFr])).toEqual(RULE_SET_1_3_0.rules.map((r) => [r.id, r.tier, r.weight, r.routes, r.messageEn, r.messageFr]));
  });

  it('applies each rule to the records 1.3.0 did, and eleven of them to a reform as well', () => {
    const added = RULE_SET_1_4_0.rules.filter((r) => {
      const before = RULE_SET_1_3_0.rules.find((b) => b.id === r.id)!.appliesTo;
      expect(r.appliesTo.filter((entity) => entity !== 'reform' || before.includes('reform')), r.id).toEqual(before);
      return r.appliesTo.length !== before.length;
    });
    expect(added.map((r) => r.id).sort()).toEqual([...RULES_THAT_CHECK_A_REFORM].sort());
  });

  it('changes the check of only B08 and B14, and says how in the rules file', () => {
    const withSettings = RULE_SET_1_4_0.rules.filter((r) => Object.keys(r.params).length > 0).map((r) => [r.id, r.params]);
    expect(withSettings).toEqual([
      ['B08', { owner: 'institution_or_person' }],
      ['B14', { max_length: { owner_institution: 200 } }],
    ]);
  });

  it('refuses a setting the gate does not know, so a rule set cannot ask for a check the code does not make', () => {
    const odd = { ...rulesFile, rules: rulesFile.rules.map((r) => (r.id === 'B08' ? { ...r, params: { owner: 'anyone' } } : r)) };
    expect(() => parseRuleSet(odd)).toThrow(/B08\.params\.owner/);
  });
});

// One passing and one failing fixture for each thing 1.4.0 changes, in the format of
// tests/dq/fixtures (CLAUDE.md rule 12). B08.json there holds the plainest pair: an institution of
// the item's own, and neither an institution nor a person.
const DIR = join(import.meta.dirname, 'fixtures', '1.4.0');
const changes = readdirSync(DIR)
  .filter((name) => name.endsWith('.json'))
  .map((name) => [name, JSON.parse(readFileSync(join(DIR, name), 'utf8')) as Fixture & { about: string }] as const);

describe.each(changes)('fixture %s', (_name, fixture) => {
  it(`passes: ${fixture.about}`, () => {
    const { input, context } = buildCase(fixture.pass);
    const result = runGate(input, context);
    expect(result.findings.filter((f) => f.ruleId === fixture.rule)).toEqual([]);
    expect(result.checksRun[fixture.rule] ?? 0).toBeGreaterThan(0);
  });

  it('fails without it, and the same rows are judged as before under rule set 1.3.0', () => {
    const { input, context } = buildCase(fixture.fail);
    const result = runGate(input, context);
    const found = result.findings.filter((f) => f.ruleId === fixture.rule);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]).toMatchObject({ severity: 'error', field: fixture.fail.expect?.field });
    expect(found[0]!.messageEn).not.toMatch(/\{\w+\}/);
    expect(found[0]!.messageFr).not.toMatch(/\{\w+\}/);
    expect(result.outcome).toBe('reject');
    // Under 1.3.0 an institution did not count for B08, and its name could be 2,000 characters long.
    const passing = buildCase(fixture.pass);
    const before = runGate(passing.input, passing.context, RULE_SET_1_3_0).findings.filter((f) => f.ruleId === fixture.rule);
    expect(before.length > 0).toBe(fixture.rule === 'B08');
  });
});

it('has a fixture for each rule that 1.4.0 changes', () => {
  expect([...new Set(changes.map(([, f]) => f.rule))].sort()).toEqual(['B08', 'B14']);
});

describe('B08: an institution or a named person', () => {
  it('passes: a workstream, an instrument, an activity and a milestone each naming their own institution, and no person', () => {
    const rows = [workstream({ owner_institution: 'BCC' }), instrument({ owner_institution: 'BCC' }), activity({ owner_institution: 'BCC' }), milestone({ owner_institution: 'BCC' })];
    const result = run(rows);
    expect(result.findings.filter((f) => f.ruleId === 'B08')).toEqual([]);
    expect(result.checksRun['B08']).toBe(4);
  });

  it('fails: the same rows with neither an institution nor a person, and says what to give in English and French', () => {
    const found = b08([workstream(), instrument(), activity(), milestone()]);
    expect(found.map((f) => [f.entity, f.field, f.severity])).toEqual([
      ['workstream', 'owner_institution', 'error'],
      ['deliverable', 'owner_institution', 'error'],
      ['activity', 'owner_institution', 'error'],
      ['milestone', 'owner_institution', 'error'],
    ]);
    expect(found[0]!.messageEn).toBe('Row 2: no owner. Give the institution that owns this item, or a named person. A risk or an action needs a named person.');
    expect(found[0]!.messageFr).toBe("Ligne 2 : aucun responsable. Indiquez l'institution responsable de cet élément, ou une personne nommée. Un risque ou une action doit avoir une personne nommée.");
  });

  it('passes: a named person and no institution, as before', () => {
    expect(b08([workstream({ owner_person_id: PERSON }), instrument({ owner_person_id: PERSON })])).toEqual([]);
  });

  it('passes: the institution of a parent in the same upload (workstream, then instrument, then activity and milestone)', () => {
    expect(b08([workstream({ owner_institution: 'BCC' }), instrument(), activity(), milestone()])).toEqual([]);
    expect(b08([workstream(), instrument({ owner_institution: 'ARCA' }), activity(), milestone()]).map((f) => f.entity)).toEqual(['workstream']);
  });

  it('fails: a blank or space-only institution names nobody', () => {
    expect(b08([workstream({ owner_institution: '   ' })]).map((f) => f.field)).toEqual(['owner_institution']);
  });

  it('passes: the institution of a stored instrument, or of the stored workstream above it', () => {
    const own = { owners: { 'deliverable:DL-RA1-001': { institution: 'BCC', parent: 'WS-RA1-01' }, 'workstream:WS-RA1-01': { institution: null, parent: null } } };
    const above = { owners: { 'deliverable:DL-RA1-001': { institution: null, parent: 'WS-RA1-01' }, 'workstream:WS-RA1-01': { institution: 'BCC', parent: null } } };
    for (const context of [own, above]) {
      expect(b08([activity({ deliverable_id: 'DL-RA1-001' }), milestone({ deliverable_id: 'DL-RA1-001' })], { context })).toEqual([]);
    }
    expect(b08([instrument({ workstream_id: 'WS-RA1-01' })], { context: above })).toEqual([]);
  });

  it('fails: nothing above names an institution either', () => {
    const none = { owners: { 'deliverable:DL-RA1-001': { institution: null, parent: 'WS-RA1-01' }, 'workstream:WS-RA1-01': { institution: null, parent: null } } };
    expect(b08([activity({ deliverable_id: 'DL-RA1-001' }), milestone({ deliverable_id: 'DL-RA1-001' })], { context: none }).map((f) => f.entity)).toEqual(['activity', 'milestone']);
  });

  it('fails: a milestone under no instrument has only its own institution, because a reform names none', () => {
    const { deliverable_id: _none, ...fields } = milestone().fields!;
    expect(b08([{ ...milestone(), fields }]).map((f) => f.field)).toEqual(['owner_institution']);
    expect(b08([{ ...milestone(), fields: { ...fields, owner_institution: 'MINAGRI' } }])).toEqual([]);
  });

  it('a parent changed in the same upload counts as it will be: the stored institution it loses no longer covers what sits under it', () => {
    const context: Partial<GateContext> = {
      existing: ['reform:RA1', 'workstream:WS-RA1-01', 'deliverable:DL-RA1-001'],
      stored: { 'deliverable:DL-RA1-001': { deliverable_id: 'DL-RA1-001', workstream_id: 'WS-RA1-01', name: 'Agricultural credit guarantee note', status: 'on_track', progress_pct: 40, owner_institution: 'BCC', next_action: 'Complete the parameters', acceptance_criteria: 'Note validated' } },
      owners: { 'deliverable:DL-RA1-001': { institution: 'BCC', parent: 'WS-RA1-01' }, 'workstream:WS-RA1-01': { institution: null, parent: null } },
    };
    const cleared: GateRow = { entity: 'deliverable', op: 'update', id: 'DL-RA1-001', fields: { owner_institution: null } };
    expect(b08([milestone({ deliverable_id: 'DL-RA1-001' })], { context })).toEqual([]);
    expect(b08([cleared, milestone({ deliverable_id: 'DL-RA1-001' })], { context }).map((f) => f.entity)).toEqual(['deliverable', 'milestone']);
  });

  it('is left to the server when the browser does not know what sits above the item', () => {
    const { owners: _owners, ...partial } = buildCase({ route: 'web_form', rows: [] }).context;
    const result = runGate({ route: 'web_form', rows: [milestone({ deliverable_id: 'DL-RA1-001' })] }, partial);
    expect(result.checksRun['B08']).toBeUndefined();
    expect(result.findings.filter((f) => f.ruleId === 'B08')).toEqual([]);
  });

  it('a risk or an action still needs a named person: neither carries an institution in a submission', () => {
    const risk: GateRow = { entity: 'risk', op: 'create', id: 'RK-800', fields: { category: 'institutional', description: 'Coordination between the central bank and lenders may slip', likelihood: 3, impact: 4, status: 'open' }, links: [{ object_type: 'reform', object_id: 'RA1' }] };
    const action: GateRow = { entity: 'action', op: 'create', id: 'AN-8000', fields: { source_type: 'review', description: 'Confirm the drafting plan with the regulator', status: 'open' } };
    expect(b08([risk, action]).map((f) => [f.entity, f.field])).toEqual([
      ['risk', 'owner_person_id'],
      ['action', 'owner_person_id'],
    ]);
    expect(b08([{ ...risk, fields: { ...risk.fields, owner_person_id: PERSON } }, { ...action, fields: { ...action.fields, owner_person_id: PERSON } }])).toEqual([]);
  });

  it('under rule set 1.3.0 the same rows are refused as they were: an institution did not count', () => {
    const rows = [workstream({ owner_institution: 'BCC' }), instrument(), activity(), milestone()];
    const result = run(rows, { ruleSet: RULE_SET_1_3_0 });
    expect(result.rulesetVersion).toBe('1.3.0');
    expect(result.findings.filter((f) => f.ruleId === 'B08').map((f) => f.field)).toEqual(['owner_person_id', 'owner_person_id', 'owner_person_id', 'owner_person_id']);
    expect(run(rows).rulesetVersion).toBe('1.4.0');
  });
});

describe('B14: the institutional owner is 200 characters or fewer', () => {
  const b14 = (value: string, ruleSet?: RuleSet) => run([workstream({ owner_institution: value })], ruleSet ? { ruleSet } : {}).findings.filter((f) => f.ruleId === 'B14');

  it('passes: 200 characters', () => {
    expect(b14('M'.repeat(200))).toEqual([]);
  });

  it('fails: 201 characters', () => {
    expect(b14('M'.repeat(201)).map((f) => [f.field, f.severity])).toEqual([['owner_institution', 'error']]);
  });

  it('other text keeps the general limit of 2,000 characters', () => {
    expect(run([workstream({ owner_institution: 'BCC', comments: 'c'.repeat(2000) })]).findings.filter((f) => f.ruleId === 'B14')).toEqual([]);
    expect(run([workstream({ owner_institution: 'BCC', comments: 'c'.repeat(2001) })]).findings.filter((f) => f.ruleId === 'B14').map((f) => f.field)).toEqual(['comments']);
  });

  it('under rule set 1.3.0 an institution of 201 characters passed', () => {
    expect(b14('M'.repeat(201), RULE_SET_1_3_0)).toEqual([]);
    expect(b14('M'.repeat(2001), RULE_SET_1_3_0).map((f) => f.field)).toEqual(['owner_institution']);
  });
});

describe('the lists the template carries', () => {
  const b04 = (rows: GateRow[], context?: Partial<GateContext>) => run(rows, context ? { context } : {}).findings.filter((f) => f.ruleId === 'B04');

  it.each(manifest.lists.workstream_type)('passes: workstream type %s', (type) => {
    expect(b04([workstream({ owner_institution: 'BCC', workstream_type: type })])).toEqual([]);
  });

  it('keeps the four earlier workstream types beside the six newer ones (open question 47)', () => {
    expect(manifest.lists.workstream_type).toEqual(['policy', 'technical', 'stakeholder', 'implementation', 'regulatory_reform', 'policy_framework', 'standards_and_norms', 'institutional_reform', 'financing_instrument', 'implementation_support']);
  });

  it('fails: a workstream type that is on neither list', () => {
    expect(b04([workstream({ owner_institution: 'BCC', workstream_type: 'value_chain' })]).map((f) => [f.field, f.valueSeen])).toEqual([['workstream_type', 'value_chain']]);
  });

  it('carries the twelve kinds of instrument: one passes, one that is not on the list fails', () => {
    expect(manifest.lists.instrument_type).toEqual(INSTRUMENT_TYPES);
    expect(b04([workstream({ owner_institution: 'BCC' }), instrument({ instrument_type: 'decree' })])).toEqual([]);
    expect(b04([workstream({ owner_institution: 'BCC' }), instrument({ instrument_type: 'edict' })]).map((f) => [f.field, f.valueSeen])).toEqual([['instrument_type', 'edict']]);
  });
});
