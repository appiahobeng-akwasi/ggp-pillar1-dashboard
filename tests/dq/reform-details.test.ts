// A reform's own details through the gate (migration 0039, decision 165).
//
// The gate checks a row only with the rules whose applies_to names its entity (CLAUDE.md rule 3:
// the rule set is the one source of truth). Rule set 1.4.0 names `reform` in no blocking rule, so
// the gate refuses a reform row outright rather than pass it unchecked. The second half shows
// what the gate does once a rule set applies the general rules to a reform: one passing and one
// failing case for the entity and for each field a submission may change.
import { describe, expect, it } from 'vitest';
import rulesV1 from '../../rules/dq_rules.v1.json';
import { ruleSetCovers, runGate } from '../../src/lib/gate/engine';
import { ENTITY_SPECS, textFields } from '../../src/lib/gate/entities';
import { parseRuleSet, RULE_SET_V1 } from '../../src/lib/gate/rules';
import type { GateRow, Route } from '../../src/lib/gate/types';
import { RULES_A_REFORM_NEEDS, withReformCovered } from '../support/reform-coverage';
import { buildCase } from './harness';

const ROUTES: Route[] = ['web_form', 'bulk_upload', 'on_behalf'];
const COVERED = parseRuleSet(withReformCovered(rulesV1));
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
const run = (rows: GateRow[], context: Parameters<typeof buildCase>[0]['context'] = {}, ruleSet = COVERED) => {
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

describe('rule set 1.4.0: the boundary', () => {
  it('has no blocking rule for a reform, on any route', () => {
    for (const route of ROUTES) expect(ruleSetCovers('reform', route, RULE_SET_V1), route).toBe(false);
  });

  it('covers every other record a submission can carry, on every route', () => {
    for (const entity of Object.keys(ENTITY_SPECS).filter((e) => e !== 'reform')) {
      for (const route of ROUTES) expect(ruleSetCovers(entity, route, RULE_SET_V1), `${entity} ${route}`).toBe(true);
    }
  });

  it('refuses a reform row instead of passing it unchecked', () => {
    expect(() => run([update({ scope_note: 'A new scope note for the reform' })], {}, RULE_SET_V1)).toThrow(/no blocking rule for "reform"/);
  });

  it('still checks stored reforms with the rule that names them (Q06), as before', () => {
    const base = buildCase({ route: 'web_form', rows: [update({})] });
    const result = runGate(base.input, { ...base.context, mode: 'stored', stored: { 'reform:RA1': { ...RA1, rag_override: 'green', rag_override_reason: null, computed_rag: 'red' } } }, RULE_SET_V1);
    expect(rules(result)).toEqual(['Q06']);
  });

  it('the change the next rule set needs is the general rules, and only those', () => {
    const before = new Map(RULE_SET_V1.rules.map((rule) => [rule.id, rule.appliesTo.includes('reform')]));
    const changed = COVERED.rules.filter((rule) => rule.appliesTo.includes('reform') && before.get(rule.id) === false).map((rule) => rule.id);
    expect(changed.sort()).toEqual([...RULES_A_REFORM_NEEDS].sort());
    expect(COVERED.version).toBe(RULE_SET_V1.version);
    for (const route of ROUTES) expect(ruleSetCovers('reform', route, COVERED), route).toBe(true);
  });
});

describe('once a rule set covers a reform', () => {
  it('passes: a new scope note', () => {
    const result = run([update({ scope_note: 'Agricultural credit, risk sharing, credit guarantees and warehouse receipt financing.' })]);
    expect(result.findings).toEqual([]);
    expect(result.outcome).toBe('pass');
    for (const rule of ['B01', 'B03', 'B11', 'B14', 'Q08']) expect(result.checksRun[rule], rule).toBeGreaterThan(0);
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

  it('fails: a reform that does not exist (B03)', () => {
    const result = run([update({ scope_note: 'A scope note for a reform nobody has' }, 'RA9')]);
    expect(rules(result, 'reform_id')).toEqual(['B03']);
    expect(result.outcome).toBe('reject');
  });

  it('fails: a code that is not a reform code (B01)', () => {
    expect(rules(run([update({ scope_note: 'A scope note' }, 'REFORM-1')]), 'reform_id')).toContain('B01');
  });

  it('fails: a new reform with no code, because the system never gives one (B01)', () => {
    const result = run([{ entity: 'reform', op: 'create', fields: { name_en: 'Agricultural Mechanisation' } }]);
    expect(rules(result, 'reform_id')).toEqual(['B01']);
    expect(result.outcome).toBe('reject');
  });

  it('fails: someone outside the reform (B11)', () => {
    const result = run([update({ scope_note: 'A scope note from someone outside the reform' })], { rowScope: [false] });
    expect(rules(result)).toEqual(['B11']);
    expect(result.outcome).toBe('reject');
  });

  it('tidies a code typed with spaces (X01) and then checks it', () => {
    const result = run([update({ scope_note: 'Agricultural credit and guarantees' }, ' RA1 ')]);
    expect(result.rows[0]!.id).toBe('RA1');
    expect(result.outcome).toBe('pass');
  });
});
