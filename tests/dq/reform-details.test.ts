// A reform's own details through the gate (migration 0039, decision 152).
//
// The gate checks a row only with the rules whose applies_to names its entity (CLAUDE.md rule 3:
// the rule set is the one source of truth). Rule set 1.4.0 names `reform` in the eleven rules
// that check every record a submission can carry, so a reform's names, lead institutions and
// scope note are checked like any other change. One passing and one failing fixture for each of
// those rules that has something of a reform's to look at (tests/dq/fixtures/reform), then the
// fields one by one. The last part is the safety net: a rule set that does not cover a reform
// (every earlier one) has the row refused outright, never passed unchecked.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import rulesV1 from '../../rules/dq_rules.v1.json';
import { ruleSetCovers, runGate } from '../../src/lib/gate/engine';
import { ENTITY_SPECS, textFields } from '../../src/lib/gate/entities';
import { parseRuleSet, RULE_SET_V1 } from '../../src/lib/gate/rules';
import type { GateRow, Route } from '../../src/lib/gate/types';
import { RULES_THAT_CHECK_A_REFORM, withoutReformCovered } from '../support/reform-coverage';
import { buildCase, type Fixture } from './harness';

const ROUTES: Route[] = ['web_form', 'bulk_upload', 'on_behalf'];
/** The rule set as it stood before a reform's details were covered (as 1.0.0 to 1.3.0 are). */
const UNCOVERED = parseRuleSet(withoutReformCovered(rulesV1));
const RA1 = {
  reform_id: 'RA1',
  name_en: 'Agricultural Finance',
  name_fr: null,
  lead_institutions: 'BCC and relevant financial-sector institutions',
  scope_note: 'Agricultural credit and risk-sharing mechanisms.',
  current_stage: null,
  rag_override: null,
};
const update = (fields: Record<string, unknown>, id = 'RA1'): GateRow => ({ entity: 'reform', op: 'update', id, fields });
const run = (rows: GateRow[], context: Parameters<typeof buildCase>[0]['context'] = {}, ruleSet = RULE_SET_V1) => {
  const base = buildCase({ route: 'web_form', rows, context });
  return runGate(base.input, { ...base.context, stored: { ...base.context.stored, 'reform:RA1': RA1 } }, ruleSet);
};
const rules = (result: ReturnType<typeof run>, field?: string) => result.findings.filter((f) => field === undefined || f.field === field).map((f) => f.ruleId);

describe('the reform entity', () => {
  it('lets a submission change four descriptive fields, all free text, and nothing else', () => {
    const spec = ENTITY_SPECS['reform']!;
    expect([...spec.writable].sort()).toEqual(['lead_institutions', 'name_en', 'name_fr', 'scope_note']);
    expect(textFields(spec).sort()).toEqual(['lead_institutions', 'name_en', 'name_fr', 'scope_note']);
    for (const never of ['reform_id', 'current_stage', 'rag_override', 'rag_override_reason']) expect(spec.writable).not.toContain(never);
    expect(spec.generatesId).toBe(false);
  });
});

describe('rule set 1.4.0 covers a reform', () => {
  it('with the eleven rules that check every record a submission can carry, and no other rule changed for it', () => {
    const naming = RULE_SET_V1.rules.filter((rule) => rule.appliesTo.includes('reform')).map((rule) => rule.id);
    // Q06 (a rating set by hand, on stored reforms) named a reform before and still does.
    expect(naming.sort()).toEqual([...RULES_THAT_CHECK_A_REFORM, 'Q06'].sort());
    for (const route of ROUTES) expect(ruleSetCovers('reform', route, RULE_SET_V1), route).toBe(true);
  });

  it('by adding `reform` to those lists and changing nothing else: every check, message, weight, route and setting is as it was', () => {
    const before = parseRuleSet(withoutReformCovered(rulesV1));
    expect(RULE_SET_V1.threshold).toBe(before.threshold);
    expect(RULE_SET_V1.idPatterns).toEqual(before.idPatterns);
    expect(RULE_SET_V1.rules.map(({ appliesTo: _a, ...rule }) => rule)).toEqual(before.rules.map(({ appliesTo: _a, ...rule }) => rule));
    for (const rule of RULE_SET_V1.rules) {
      const was = before.rules.find((r) => r.id === rule.id)!.appliesTo;
      expect(rule.appliesTo, rule.id).toEqual((RULES_THAT_CHECK_A_REFORM as readonly string[]).includes(rule.id) ? [...was, 'reform'] : was);
    }
    // The raw file too: the words of each check and the rest of the document are untouched.
    const strip = (doc: typeof rulesV1) => ({ ...doc, checksum_sha256_of_rules: '', rules: doc.rules.map((rule) => ({ ...rule, applies_to: rule.applies_to.filter((entity) => entity !== 'reform' || rule.id === 'Q06') })) });
    expect(strip(rulesV1)).toEqual(strip(withoutReformCovered(rulesV1)));
  });

  it('every record a submission can carry is covered on every route', () => {
    for (const entity of Object.keys(ENTITY_SPECS)) {
      for (const route of ROUTES) expect(ruleSetCovers(entity, route, RULE_SET_V1), `${entity} ${route}`).toBe(true);
    }
  });
});

// One passing and one failing fixture for each rule that has something of a reform's to check,
// in the format of tests/dq/fixtures (CLAUDE.md rule 12).
const DIR = join(import.meta.dirname, 'fixtures', 'reform');
const fixtures = readdirSync(DIR)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(DIR, name), 'utf8')) as Fixture & { about: string });

describe.each(fixtures.map((f) => [f.rule, f] as const))('reform fixture %s', (ruleId, fixture) => {
  const rule = RULE_SET_V1.rules.find((r) => r.id === ruleId)!;
  const severity = rule.tier === 'scored' ? 'warning' : rule.tier === 'autofix' ? 'fixed' : 'error';

  it(`passes, having actually checked it: ${fixture.about}`, () => {
    const { input, context } = buildCase(fixture.pass);
    expect(input.rows.every((row) => row.entity === 'reform')).toBe(true);
    const result = runGate(input, context);
    expect(result.findings.filter((f) => f.ruleId === ruleId)).toEqual([]);
    if (rule.tier !== 'autofix') expect(result.checksRun[ruleId] ?? 0).toBeGreaterThan(0);
    if (rule.tier === 'scored') expect(result.ruleStats[ruleId]).toEqual({ applicable: rule.weight, passed: rule.weight });
    expect(result.outcome).toBe('pass');
  });

  it('flags its failing fixture, in English and French', () => {
    const { input, context } = buildCase(fixture.fail);
    const result = runGate(input, context);
    const found = result.findings.filter((f) => f.ruleId === ruleId);
    expect(found.length).toBeGreaterThan(0);
    expect(found[0]!.severity).toBe(severity);
    expect(found[0]!.entity).toBe('reform');
    const expected = fixture.fail.expect ?? {};
    if (expected.field !== undefined) expect(found[0]!.field).toBe(expected.field);
    if (expected.value !== undefined) expect(found[0]!.valueSeen).toBe(expected.value);
    expect(found[0]!.messageEn).not.toMatch(/\{\w+\}/);
    expect(found[0]!.messageFr).not.toMatch(/\{\w+\}/);
    if (rule.tier === 'blocking') expect(result.outcome).toBe('reject');
  });

  it('under a rule set that does not cover a reform, neither row is checked: both are refused', () => {
    for (const fixtureCase of [fixture.pass, fixture.fail]) {
      const { input, context } = buildCase(fixtureCase);
      expect(() => runGate(input, context, UNCOVERED)).toThrow(/no blocking rule for "reform"/);
    }
  });
});

describe('the reform fixtures', () => {
  // B04 (choices from a list), B05 (dates), B10 (numbers) and X02 (a choice typed in other
  // capitals) apply to a reform like the rest, but a reform has no field of those kinds a
  // submission may change, so there is nothing a failing fixture could hold. They are listed
  // so that a choice, a date or a number added to a reform later is checked from the first day.
  const NOTHING_TO_CHECK = ['B04', 'B05', 'B10', 'X02'];

  it('cover every rule that names a reform, bar the four with nothing of a reform to look at', () => {
    expect([...fixtures.map((f) => f.rule), ...NOTHING_TO_CHECK].sort()).toEqual([...RULES_THAT_CHECK_A_REFORM].sort());
    const spec = ENTITY_SPECS['reform']!;
    expect([Object.keys(spec.controlled), spec.booleans, spec.dates, Object.keys(spec.numbers)]).toEqual([[], [], [], []]);
  });

  it('those four run on a reform row and find nothing', () => {
    const result = run([update({ scope_note: 'Agricultural credit, guarantees and warehouse receipt financing.' })]);
    for (const ruleId of ['B04', 'B05', 'B10']) expect(result.checksRun[ruleId], ruleId).toBe(1);
    expect(result.findings).toEqual([]);
  });
});

describe('a reform change, field by field', () => {
  it('passes: a new scope note, checked by the general rules', () => {
    const result = run([update({ scope_note: 'Agricultural credit, risk sharing, credit guarantees and warehouse receipt financing.' })]);
    expect(result.findings).toEqual([]);
    expect(result.outcome).toBe('pass');
    expect(result.rulesetVersion).toBe('1.5.0');
    for (const rule of ['B01', 'B02', 'B03', 'B11', 'B14', 'Q08']) expect(result.checksRun[rule], rule).toBeGreaterThan(0);
  });

  it.each(['name_en', 'name_fr', 'lead_institutions', 'scope_note'])('passes: %s changed to plain text', (field) => {
    const result = run([update({ [field]: 'Agricultural finance and credit guarantees' })]);
    expect(rules(result, field)).toEqual([]);
    expect(result.outcome).toBe('pass');
  });

  it.each(['name_en', 'name_fr', 'lead_institutions', 'scope_note'])('fails: %s holding markup (B14)', (field) => {
    const result = run([update({ [field]: 'Finance <script>alert(1)</script>' })]);
    expect(rules(result, field)).toEqual(['B14']);
    expect(result.outcome).toBe('reject');
  });

  it('fails: a scope note longer than 2,000 characters (B14)', () => {
    expect(rules(run([update({ scope_note: 'a'.repeat(2001) })]), 'scope_note')).toEqual(['B14']);
  });

  it('fails: a name that says nothing (Q08), which costs the whole score of a one-rule update', () => {
    const result = run([update({ name_en: 'TBC' })]);
    expect(rules(result, 'name_en')).toEqual(['Q08']);
    expect(result.outcome).toBe('reject');
  });

  it('passes: the French name left empty, as the source leaves it', () => {
    expect(run([update({ name_fr: null })]).outcome).toBe('pass');
  });

  it('fails: a new reform with no code, because the system never gives one (B01)', () => {
    const result = run([{ entity: 'reform', op: 'create', fields: { name_en: 'Agricultural Mechanisation' } }]);
    expect(rules(result, 'reform_id')).toEqual(['B01']);
    expect(result.outcome).toBe('reject');
  });

  it('tidies a code typed with spaces (X01) and then checks it', () => {
    const result = run([update({ scope_note: 'Agricultural credit and guarantees' }, ' RA1 ')]);
    expect(result.rows[0]!.id).toBe('RA1');
    expect(result.outcome).toBe('pass');
  });

  it('the same rules run for an upload or an on-behalf entry, should a reform row ever come that way', () => {
    for (const route of ROUTES) {
      const base = buildCase({ route, rows: [update({ scope_note: 'Agricultural credit and guarantees' })] });
      const result = runGate({ route, rows: base.input.rows }, { ...base.context, stored: { 'reform:RA1': RA1 } });
      expect(result.checksRun['B11'], route).toBe(1);
    }
  });
});

describe('the safety net: a rule set that does not cover a record', () => {
  it('an earlier rule set has no blocking rule for a reform, on any route', () => {
    for (const route of ROUTES) expect(ruleSetCovers('reform', route, UNCOVERED), route).toBe(false);
    for (const entity of Object.keys(ENTITY_SPECS).filter((e) => e !== 'reform')) expect(ruleSetCovers(entity, 'web_form', UNCOVERED), entity).toBe(true);
  });

  it('under it the gate refuses a reform row instead of passing it unchecked', () => {
    expect(() => run([update({ scope_note: 'A new scope note for the reform' })], {}, UNCOVERED)).toThrow(/no blocking rule for "reform"/);
  });

  it('and still checks stored reforms with the rule that names them (Q06), as before', () => {
    const base = buildCase({ route: 'web_form', rows: [update({})] });
    const result = runGate(base.input, { ...base.context, mode: 'stored', stored: { 'reform:RA1': { ...RA1, rag_override: 'green', rag_override_reason: null, computed_rag: 'red' } } }, UNCOVERED);
    expect(rules(result)).toEqual(['Q06']);
  });

  it('a stored-records run under 1.4.0 does not start asking stored reforms for more than Q06 and a real name', () => {
    const base = buildCase({ route: 'web_form', rows: [update({})] });
    const result = runGate(base.input, { ...base.context, mode: 'stored', stored: { 'reform:RA1': { ...RA1, computed_rag: 'red' } } });
    expect(result.findings).toEqual([]);
  });
});
