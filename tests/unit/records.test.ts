// On-screen entry for risks and decisions (decision 123): the form's values become the same rows
// a bulk upload would send, and the gate passes a complete one and stops an incomplete one.
import { describe, expect, it } from 'vitest';
import { runGate } from '../../src/lib/gate/engine';
import { SCHEMA_LISTS } from '../../src/lib/gate/entities';
import type { GateContext } from '../../src/lib/gate/types';
import {
  actionInput,
  decisionRows,
  fieldsFor,
  isRecordEntity,
  MAX_ACTIONS,
  newRiskRow,
  readActions,
  readReforms,
  readValues,
  recordValue,
  riskUpdateRow,
} from '../../src/lib/records';

const PERSON = '6f1c2b0e-0000-4000-8000-000000000001';
const context: GateContext = {
  today: '2026-11-07',
  mode: 'gate',
  lists: {
    risk_category: ['political', 'institutional'],
    risk_status: ['open', 'monitoring', 'closed'],
    treatment: ['treat', 'tolerate'],
    decision_type: ['continue', 'pause'],
    decision_status: ['open', 'closed'],
    action_status: ['open', 'done'],
    action_source: ['decision', 'risk'],
    pathway_stage: ['technical_design'],
    ...SCHEMA_LISTS,
  },
  existing: [`person:${PERSON}`, 'reform:RA1', 'reform:RA2'],
};
const from = (values: Record<string, string>) => (name: string) => values[name] ?? null;

describe('reading the form', () => {
  it('knows its two kinds of record', () => {
    expect(isRecordEntity('risk')).toBe(true);
    expect(isRecordEntity('decision')).toBe(true);
    expect(isRecordEntity('milestone')).toBe(false);
  });

  it('blank is null; scores and governance tiers are numbers; text is trimmed', () => {
    const score = fieldsFor('risk').find((f) => f.name === 'likelihood')!;
    const tier = fieldsFor('decision').find((f) => f.name === 'governance_tier')!;
    const text = fieldsFor('risk').find((f) => f.name === 'mitigation')!;
    expect(recordValue(score, '4')).toBe(4);
    expect(recordValue(tier, '2')).toBe(2);
    expect(recordValue(text, '  Talk to the minister  ')).toBe('Talk to the minister');
    expect(recordValue(text, '   ')).toBeNull();
    expect(recordValue(text, null)).toBeNull();
  });

  it('reads every field of the form', () => {
    const values = readValues('risk', from({ description: 'Reshuffle', likelihood: '3' }));
    expect(Object.keys(values).sort()).toEqual(fieldsFor('risk').map((f) => f.name).sort());
    expect(values).toMatchObject({ description: 'Reshuffle', likelihood: 3, impact: null });
  });

  it('keeps only real reform codes, once each, in order', () => {
    expect(readReforms(['RA2', 'RA1', 'RA2', 'bad', 7])).toEqual(['RA1', 'RA2']);
  });

  it('leaves out blank action rows and stops at the limit', () => {
    const values: Record<string, string> = {
      [actionInput(1, 'description')]: 'Brief the minister',
      [actionInput(3, 'due_date')]: '2026-12-01',
    };
    expect(readActions(from(values), 3)).toEqual([
      { description: 'Brief the minister', owner_person_id: null, due_date: null },
      { description: null, owner_person_id: null, due_date: '2026-12-01' },
    ]);
    const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [actionInput(i + 1, 'description'), `Action ${i + 1}`]));
    expect(readActions(from(many), 20)).toHaveLength(MAX_ACTIONS);
  });
});

describe('the rows sent', () => {
  it('a new risk sends only what was filled in, linked to its reforms', () => {
    expect(newRiskRow({ description: 'Reshuffle', category: 'political', mitigation: null }, ['RA1'])).toEqual({
      entity: 'risk',
      op: 'create',
      fields: { description: 'Reshuffle', category: 'political' },
      links: [{ object_type: 'reform', object_id: 'RA1' }],
    });
  });

  it('an update to a risk sends only what changed, with the version the person saw', () => {
    const stored = { description: 'Reshuffle', likelihood: 3, mitigation: null, status: 'open' };
    const row = riskUpdateRow('RK-001', stored, { description: 'Reshuffle', likelihood: 4, mitigation: '', status: 'open' }, 'v1');
    expect(row).toEqual({ entity: 'risk', op: 'update', id: 'RK-001', fields: { likelihood: 4 }, base_updated_at: 'v1' });
  });

  it('a decision on its own has no ID yet (approval assigns it) and starts open', () => {
    const rows = decisionRows({ summary: 'Pause the decree', decision_date: '2026-11-05', reason: null }, ['RA1'], [], null);
    expect(rows).toEqual([
      { entity: 'decision', op: 'create', id: null, fields: { status: 'open', summary: 'Pause the decree', decision_date: '2026-11-05' }, links: [{ object_type: 'reform', object_id: 'RA1' }] },
    ]);
  });

  it('further actions point at the reserved decision ID and carry its reforms', () => {
    const rows = decisionRows({ summary: 'Pause' }, ['RA1', 'RA2'], [{ description: 'Brief the minister', owner_person_id: PERSON, due_date: null }], 'DC-123');
    expect(rows[0]!.id).toBe('DC-123');
    expect(rows[1]).toEqual({
      entity: 'action',
      op: 'create',
      fields: { source_type: 'decision', source_id: 'DC-123', status: 'open', description: 'Brief the minister', owner_person_id: PERSON },
      source_reforms: ['RA1', 'RA2'],
    });
  });
});

describe('the same checks as everywhere else', () => {
  const blocking = (rows: Parameters<typeof runGate>[0]['rows']) =>
    runGate({ route: 'web_form', rows }, context).findings.filter((f) => f.severity === 'error').map((f) => f.ruleId);

  it('a complete risk passes', () => {
    const row = newRiskRow(
      { description: 'Ministerial reshuffle delays the land decree', category: 'political', status: 'open', likelihood: 4, impact: 4, residual_likelihood: 3, residual_impact: 3, mitigation: 'Brief the new minister', trigger: 'A reshuffle is announced', owner_person_id: PERSON, review_date: '2026-12-15', treatment: 'treat' },
      ['RA1'],
    );
    const result = runGate({ route: 'web_form', rows: [row] }, context);
    expect(result.outcome).toBe('pass');
    expect(result.qualityScore).toBeGreaterThanOrEqual(80);
  });

  it('a risk with a made-up category is stopped', () => {
    expect(blocking([newRiskRow({ description: 'Something', category: 'weather', status: 'open', owner_person_id: PERSON }, ['RA1'])])).toContain('B04');
  });

  it('a complete decision with an action passes; the action may point at the decision in the same package', () => {
    const rows = decisionRows(
      { summary: 'Pause the decree until the survey is signed off', decision_date: '2026-11-05', decision_type: 'pause', reason: 'The survey is late', follow_up_action: 'Ask the cadastre for a date', follow_up_owner_person_id: PERSON, follow_up_due: '2026-11-20' },
      ['RA1'],
      [{ description: 'Brief the minister', owner_person_id: PERSON, due_date: '2026-11-30' }],
      'DC-123',
    );
    const result = runGate({ route: 'web_form', rows }, context);
    expect(result.findings.filter((f) => f.severity === 'error')).toEqual([]);
    expect(result.outcome).toBe('pass');
  });

  it('a decision without its follow-up loses score (Q13)', () => {
    const rows = decisionRows({ summary: 'Pause the decree', decision_date: '2026-11-05', decision_type: 'pause' }, ['RA1'], [], null);
    expect(runGate({ route: 'web_form', rows }, context).findings.map((f) => f.ruleId)).toContain('Q13');
  });
});
