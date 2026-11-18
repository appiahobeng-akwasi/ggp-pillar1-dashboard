// The two fields added with the revised scope (decision 143): the institutional owner of a
// workstream, instrument, activity or milestone, and the kind of instrument. Neither needs a rule
// of its own: the institution is free text, checked like any other text (B14), and the kind of
// instrument is a choice from a list, checked like any other choice (B04; X02 reads a known value
// whatever its capitals). One passing and one failing case for each field.
import { describe, expect, it } from 'vitest';
import { ENTITY_SPECS, textFields } from '../../src/lib/gate/entities';
import { runGate } from '../../src/lib/gate/engine';
import type { GateRow } from '../../src/lib/gate/types';
import { buildCase } from './harness';

// As in lookup_values after migration 0036 (tests/db/instruments.test.ts checks the two agree).
export const INSTRUMENT_TYPES = [
  'law', 'decree', 'ministerial_order', 'regulation', 'standards_norms', 'policy_framework', 'roadmap',
  'regulatory_guideline', 'methodology', 'institutional_framework', 'mou', 'technical_instrument',
];
const DELIVERABLE = {
  deliverable_id: 'DL-RA1-001',
  workstream_id: 'WS-RA1-01',
  name: 'Agricultural credit guarantee reform note',
  status: 'on_track',
  progress_pct: 40,
  start_date: '2026-07-01',
  due_date: '2026-12-15',
  owner_person_id: '11111111-1111-4111-8111-111111111111',
  next_action: 'Complete the technical parameters',
  evidence_confidence: 'medium',
  acceptance_criteria: 'Technical note completed and validated by the central bank',
  last_confirmed_at: '2026-11-10T09:00:00Z',
};
const base = buildCase({ route: 'web_form', rows: [] }).context;
const context = { lists: { ...base.lists, instrument_type: INSTRUMENT_TYPES }, stored: { ...base.stored, 'deliverable:DL-RA1-001': DELIVERABLE } };
const run = (rows: GateRow[]) => {
  const { input, context: full } = buildCase({ route: 'web_form', rows, context });
  return runGate(input, full);
};
const update = (entity: string, id: string, fields: Record<string, unknown>): GateRow => ({ entity, op: 'update', id, fields });

describe('owner_institution', () => {
  it.each(['workstream', 'deliverable', 'activity', 'milestone'])('is a free-text field a submission may change on a %s', (entity) => {
    const spec = ENTITY_SPECS[entity]!;
    expect(spec.writable).toContain('owner_institution');
    expect(textFields(spec)).toContain('owner_institution');
  });

  it('is not a field of a risk, a decision or an action update', () => {
    for (const entity of ['risk', 'decision', 'action', 'reform_stage']) expect(ENTITY_SPECS[entity]!.writable).not.toContain('owner_institution');
  });

  it('passes: a short institution name, as the source writes it', () => {
    const result = run([update('milestone', 'MS-001', { owner_institution: 'BCC' })]);
    expect(result.findings.filter((f) => f.field === 'owner_institution')).toEqual([]);
    expect(result.checksRun['B14']).toBeGreaterThan(0);
    expect(result.outcome).toBe('pass');
  });

  it('passes: cleared again (the item then shows the institution above it)', () => {
    const result = run([update('milestone', 'MS-001', { owner_institution: null })]);
    expect(result.findings.filter((f) => f.field === 'owner_institution')).toEqual([]);
    expect(result.outcome).toBe('pass');
  });

  it.each([
    ['code', '<b>BCC</b>'],
    ['more than 2,000 characters', 'x'.repeat(2001)],
  ])('fails: %s is refused by the text rule (B14)', (_label, value) => {
    const result = run([update('milestone', 'MS-001', { owner_institution: value })]);
    const found = result.findings.filter((f) => f.field === 'owner_institution');
    expect(found.map((f) => [f.ruleId, f.severity])).toEqual([['B14', 'error']]);
    expect(result.outcome).toBe('reject');
  });
});

describe('instrument_type', () => {
  it('is a choice from the instrument_type list, on deliverables only', () => {
    expect(ENTITY_SPECS['deliverable']!.controlled['instrument_type']).toBe('instrument_type');
    for (const entity of ['workstream', 'activity', 'milestone']) expect(ENTITY_SPECS[entity]!.writable).not.toContain('instrument_type');
  });

  it.each(INSTRUMENT_TYPES)('passes: %s', (code) => {
    const result = run([update('deliverable', 'DL-RA1-001', { instrument_type: code })]);
    expect(result.findings.filter((f) => f.field === 'instrument_type')).toEqual([]);
    expect(result.checksRun['B04']).toBeGreaterThan(0);
    expect(result.outcome).toBe('pass');
  });

  it('passes: left empty, because the source gives no kind of instrument yet', () => {
    const result = run([update('deliverable', 'DL-RA1-001', { instrument_type: null })]);
    expect(result.findings.filter((f) => f.field === 'instrument_type')).toEqual([]);
    expect(result.outcome).toBe('pass');
  });

  it('fails: a value that is not on the list is refused (B04), and the message names the choices', () => {
    const result = run([update('deliverable', 'DL-RA1-001', { instrument_type: 'edict' })]);
    const found = result.findings.filter((f) => f.field === 'instrument_type');
    expect(found.map((f) => [f.ruleId, f.severity, f.valueSeen])).toEqual([['B04', 'error', 'edict']]);
    expect(found[0]!.messageEn).toContain('ministerial_order');
    expect(found[0]!.messageFr).toContain('ministerial_order');
    expect(result.outcome).toBe('reject');
  });

  it('reads a known value whatever its capitals (X02), like every other choice', () => {
    const result = run([update('deliverable', 'DL-RA1-001', { instrument_type: 'Decree' })]);
    expect(result.findings.filter((f) => f.field === 'instrument_type').map((f) => [f.ruleId, f.severity])).toEqual([['X02', 'fixed']]);
    expect(result.rows[0]!.fields?.['instrument_type']).toBe('decree');
    expect(result.outcome).toBe('pass');
  });
});
