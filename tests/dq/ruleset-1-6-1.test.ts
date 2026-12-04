// Rule set 1.6.1 (decision 211): B09 says which is missing when an item is marked complete, the
// evidence, the completion date, or both. 1.6.0 had one message for all three, so an item with its
// evidence attached was told it had none. Only the messages change: the same rows pass and fail,
// on the same field. B09's passing and failing case is in tests/dq/fixtures/B09.json.
import { describe, expect, it } from 'vitest';
import rulesFile from '../../rules/dq_rules.v1.json';
import { runGate } from '../../src/lib/gate/engine';
import { parseRuleSet, RULE_SET_V1, type RuleSet } from '../../src/lib/gate/rules';
import type { GateRow } from '../../src/lib/gate/types';
import { B09_MESSAGES_BEFORE_1_6_1, rulesBefore1_6_1 } from '../support/ruleset-1-6-1';
import { buildCase } from './harness';

const RULE_SET_1_6_0 = parseRuleSet({ ...rulesFile, ruleset_version: '1.6.0', rules: rulesBefore1_6_1(rulesFile.rules) });

const milestone = (fields: Record<string, unknown>, evidence: boolean): GateRow => ({
  entity: 'milestone',
  op: 'update',
  id: 'MS-001',
  fields: { status: 'complete', ...fields },
  ...(evidence ? { evidence_ids: ['EV-001'] } : {}),
});
const b09 = (row: GateRow, ruleSet: RuleSet = RULE_SET_V1) => {
  const { input, context } = buildCase({ route: 'web_form', rows: [row] });
  return runGate(input, context, ruleSet)
    .findings.filter((f) => f.ruleId === 'B09')
    .map((f) => ({ field: f.field, en: f.messageEn, fr: f.messageFr }));
};

describe('rule set 1.6.1', () => {
  it('is 1.6.0 with only the messages of B09 changed', () => {
    expect(RULE_SET_V1.version).toBe('1.6.1');
    expect(RULE_SET_V1.threshold).toBe(RULE_SET_1_6_0.threshold);
    const shape = (r: RuleSet['rules'][number]) => [r.id, r.tier, r.weight, r.routes, r.appliesTo, r.params, r.field];
    expect(RULE_SET_V1.rules.map(shape)).toEqual(RULE_SET_1_6_0.rules.map(shape));
    const messages = (set: RuleSet) => set.rules.filter((r) => r.id !== 'B09').map((r) => [r.id, r.messageEn, r.messageFr, r.variants]);
    expect(messages(RULE_SET_V1)).toEqual(messages(RULE_SET_1_6_0));
    const rule = RULE_SET_V1.rules.find((r) => r.id === 'B09')!;
    expect(Object.keys(rule.variants).sort()).toEqual(['no_date', 'no_evidence']);
    expect(RULE_SET_1_6_0.rules.find((r) => r.id === 'B09')!.variants).toEqual({});
  });

  it('says the completion date is missing when the evidence is there', () => {
    expect(b09(milestone({}, true))).toEqual([
      {
        field: 'actual_date',
        en: 'Row 1: marked complete with no completion date. Give the date it was completed.',
        fr: "Ligne 1 : marqué terminé sans date d'achèvement. Indiquez la date d'achèvement.",
      },
    ]);
  });

  it('says the evidence is missing when the date is there', () => {
    expect(b09(milestone({ actual_date: '2026-11-10' }, false))).toEqual([
      {
        field: 'evidence',
        en: 'Row 1: marked complete with no evidence. Attach the evidence (minute, letter, report).',
        fr: 'Ligne 1 : marqué terminé sans preuve. Joignez la preuve (procès-verbal, lettre, rapport).',
      },
    ]);
  });

  it('says both are missing when neither is there, still as one failure', () => {
    expect(b09(milestone({}, false))).toEqual([
      {
        field: 'evidence',
        en: 'Row 1: marked complete with no evidence and no completion date. Attach the evidence (minute, letter, report) and give the date it was completed.',
        fr: "Ligne 1 : marqué terminé sans preuve ni date d'achèvement. Joignez la preuve (procès-verbal, lettre, rapport) et indiquez la date d'achèvement.",
      },
    ]);
    expect(b09(milestone({ actual_date: '2026-11-10' }, true))).toEqual([]);
  });

  it('under 1.6.0, the same rows fail on the same field with the one message 1.6.0 had', () => {
    const cases = [milestone({}, true), milestone({ actual_date: '2026-11-10' }, false), milestone({}, false), milestone({ actual_date: '2026-11-10' }, true)];
    const old = (row: GateRow) => b09(row, RULE_SET_1_6_0);
    const fill = (template: string) => template.replace('{row}', '1');
    for (const row of cases) {
      const now = b09(row);
      expect(old(row).map((f) => f.field)).toEqual(now.map((f) => f.field));
      for (const f of old(row)) expect([f.en, f.fr]).toEqual([fill(B09_MESSAGES_BEFORE_1_6_1.message_en), fill(B09_MESSAGES_BEFORE_1_6_1.message_fr)]);
    }
  });

  it('refuses a rule set whose messages for a failure are not in both languages or are badly named', () => {
    const withVariants = (variants: unknown) => ({ ...rulesFile, rules: rulesFile.rules.map((r) => (r.id === 'B09' ? { ...r, message_variants: variants } : r)) });
    expect(() => parseRuleSet(withVariants({ no_date: { message_en: 'No date.' } }))).toThrow('B09.message_variants.no_date needs messages in English and French');
    expect(() => parseRuleSet(withVariants({ 'No date': { message_en: 'No date.', message_fr: 'Pas de date.' } }))).toThrow('B09.message_variants.No date is not a valid name');
    expect(() => parseRuleSet(withVariants(['no_date']))).toThrow('B09.message_variants must be an object');
    expect(parseRuleSet(withVariants(null)).rules.find((r) => r.id === 'B09')!.variants).toEqual({});
  });
});
