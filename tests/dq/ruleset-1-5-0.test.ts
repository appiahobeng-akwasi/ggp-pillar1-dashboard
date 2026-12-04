// Rule set 1.5.0 (decision 191): the stages of a reform are taken in order. It adds two blocking
// rules to 1.4.0 and changes nothing else; each rule's passing and failing case is in
// tests/dq/fixtures (B18.json, B19.json), and these cases cover the order within one update.
import { describe, expect, it } from 'vitest';
import rulesFile from '../../rules/dq_rules.v1.json';
import { runGate } from '../../src/lib/gate/engine';
import { parseRuleSet } from '../../src/lib/gate/rules';
import type { GateContext, GateRow } from '../../src/lib/gate/types';
import { RULES_ADDED_IN_1_5_0 } from '../support/ruleset-1-5-0';
import { RULES_ADDED_IN_1_6_0 } from '../support/ruleset-1-6-0';
import { rulesBefore1_6_1 } from '../support/ruleset-1-6-1';
import { buildCase, PERSON } from './harness';

/** Rule set 1.5.0 as it was: the file without the rule 1.6.0 adds (decision 205), with B09's one message (decision 211). */
const FILE_1_5_0 = { ...rulesFile, ruleset_version: '1.5.0', rules: rulesBefore1_6_1(rulesFile.rules).filter((r) => !RULES_ADDED_IN_1_6_0.includes(r.id)) };
const RULE_SET_1_5_0 = parseRuleSet(FILE_1_5_0);
const RULE_SET_1_4_0 = parseRuleSet({ ...FILE_1_5_0, ruleset_version: '1.4.0', rules: FILE_1_5_0.rules.filter((r) => !RULES_ADDED_IN_1_5_0.includes(r.id)) });

const stageRow = (id: string, fields: Record<string, unknown>, extra: Partial<GateRow> = {}): GateRow => ({ entity: 'reform_stage', op: 'update', id, fields, ...extra });
const finding = (rows: GateRow[], rule: string, context: Partial<GateContext> = {}) => {
  const { input, context: ctx } = buildCase({ route: 'web_form', rows, context });
  return runGate(input, ctx).findings.filter((f) => f.ruleId === rule);
};

describe('rule set 1.5.0', () => {
  it('is 1.4.0 with B18 and B19 added as blocking rules on stage records, and nothing else changed', () => {
    expect(RULE_SET_1_5_0.version).toBe('1.5.0');
    expect(RULE_SET_1_5_0.threshold).toBe(RULE_SET_1_4_0.threshold);
    const shape = (r: (typeof RULE_SET_1_5_0.rules)[number]) => [r.id, r.tier, r.weight, r.routes, r.appliesTo, r.params, r.messageEn, r.messageFr];
    expect(RULE_SET_1_5_0.rules.filter((r) => !RULES_ADDED_IN_1_5_0.includes(r.id)).map(shape)).toEqual(RULE_SET_1_4_0.rules.map(shape));
    const added = RULE_SET_1_5_0.rules.filter((r) => RULES_ADDED_IN_1_5_0.includes(r.id));
    expect(added.map((r) => [r.id, r.tier, r.appliesTo])).toEqual([
      ['B18', 'blocking', ['reform_stage']],
      ['B19', 'blocking', ['reform_stage']],
    ]);
  });

  it('an update checked under rule set 1.4.0 is checked as 1.4.0 meant: the stage order rules do not run', () => {
    const { input, context } = buildCase({ route: 'web_form', rows: [stageRow('PT-003', { status: 'in_progress' })] });
    const result = runGate(input, context, RULE_SET_1_4_0);
    expect(result.rulesetVersion).toBe('1.4.0');
    expect(result.findings.filter((f) => RULES_ADDED_IN_1_5_0.includes(f.ruleId))).toEqual([]);
    expect(runGate(input, context).findings.map((f) => f.ruleId)).toContain('B18');
  });
});

describe('B18: a stage starts only when the stages before it are complete', () => {
  it('names every open stage before it, by number', () => {
    const open = { stages: { ...buildCase({ route: 'web_form', rows: [] }).context.stages!, 'PT-002': { ...buildCase({ route: 'web_form', rows: [] }).context.stages!['PT-002']!, status: 'not_started' } } };
    const [f] = finding([stageRow('PT-003', { status: 'complete', exit_date: '2026-11-10' }, { evidence_ids: ['EV-001'] })], 'B18', open);
    expect(f?.messageEn).toBe('Row 1: stage 3 cannot start until the stages before it are complete. Still open: stage 2. Complete them first.');
    expect(f?.messageFr).toContain("l'étape 3 ne peut pas commencer");
  });

  it('counts a stage completed by an earlier row of the same update, but not by a later one', () => {
    const finish = stageRow('PT-002', { status: 'complete', exit_date: '2026-11-10' }, { evidence_ids: ['EV-001'] });
    const start = stageRow('PT-003', { status: 'in_progress', entry_date: '2026-11-10' });
    expect(finding([finish, start], 'B18')).toEqual([]);
    expect(finding([start, finish], 'B18').map((f) => f.rowRef)).toEqual([1]);
  });

  it('counts a stage record created earlier in the same update as it will be, and a missing record as not complete', () => {
    const base = buildCase({ route: 'web_form', rows: [] }).context.stages!;
    // Stages 1 to 3 complete; stage 4 has no record yet.
    const done = { stages: { ...base, 'PT-002': { ...base['PT-002']!, status: 'complete' }, 'PT-003': { ...base['PT-003']!, status: 'complete' } } };
    const create = (stage: string, status: string): GateRow => ({ entity: 'reform_stage', op: 'create', fields: { reform_id: 'RA1', stage, status } });
    expect(finding([create('validation', 'in_progress')], 'B18', done).map((f) => f.messageEn)).toEqual([
      'Row 1: stage 5 cannot start until the stages before it are complete. Still open: stage 4. Complete them first.',
    ]);
    expect(finding([create('consultation', 'not_started'), create('validation', 'in_progress')], 'B18', done).map((f) => f.rowRef)).toEqual([2]);
    expect(finding([create('consultation', 'complete'), create('validation', 'in_progress')], 'B18', done)).toEqual([]);
  });

  it('does not apply when the status does not move, or to a stage put on hold or not started', () => {
    expect(finding([stageRow('PT-002', { status: 'in_progress', comments: 'Ministry meeting held' })], 'B18')).toEqual([]);
    expect(finding([stageRow('PT-003', { status: 'blocked' })], 'B18')).toEqual([]);
    expect(finding([stageRow('PT-003', { responsible_person_id: PERSON })], 'B18')).toEqual([]);
  });

  it('is skipped without the live stage records (the browser hint), and never runs on stored records', () => {
    const start = stageRow('PT-003', { status: 'in_progress' });
    const { input, context } = buildCase({ route: 'web_form', rows: [start] });
    const { stages: _stages, ...hint } = context;
    expect(runGate(input, hint).findings.filter((f) => f.ruleId === 'B18')).toEqual([]);
    expect(finding([start], 'B18', { mode: 'stored' })).toEqual([]);
  });
});

describe('B19: a stage is marked complete only when its gate checklist is met', () => {
  const finish = stageRow('PT-002', { status: 'complete', exit_date: '2026-11-10' }, { evidence_ids: ['EV-001'] });
  const base = buildCase({ route: 'web_form', rows: [] }).context.stages!;
  const withPt2 = (over: Record<string, unknown>) => ({ stages: { ...base, 'PT-002': { ...base['PT-002']!, nextNamed: true, ...over } } });

  it('passes when every check is met', () => {
    expect(finding([finish], 'B19', withPt2({}))).toEqual([]);
  });

  it.each([['evidence'], ['risks'], ['owners'], ['go'], ['nextNamed']])('fails when %s is open', (check) => {
    const [f] = finding([finish], 'B19', withPt2({ [check]: false }));
    expect(f?.field).toBe('status');
    expect(f?.messageEn).toMatch(/^Row 1: stage 2 cannot be marked complete until its gate checklist is met/);
  });

  it('accepts the next stage lead named by another row of the same update', () => {
    expect(finding([finish, stageRow('PT-003', { responsible_person_id: PERSON })], 'B19', withPt2({ nextNamed: false }))).toEqual([]);
  });
});
