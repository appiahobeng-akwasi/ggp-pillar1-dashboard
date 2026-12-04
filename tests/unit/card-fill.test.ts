// Decision 207: the update card tints each field as filled or still needed. Which fields are needed
// comes only from the gate's findings, so these tests run the real engine on real rows.
import { describe, expect, it } from 'vitest';
import { fieldFill, flaggedFields, tally } from '../../src/lib/card-fill';
import { runGate } from '../../src/lib/gate/engine';
import type { GateContext } from '../../src/lib/gate/types';
import { buildUpdateRow } from '../../src/lib/item-rows';

describe('fieldFill', () => {
  it('is filled when there is a value and the checks are content', () => {
    expect(fieldFill('Send the decree', false)).toBe('filled');
  });
  it('is missing when the checks need it and it is empty, spaces included', () => {
    expect(fieldFill('', true)).toBe('missing');
    expect(fieldFill('   ', true)).toBe('missing');
  });
  it('asks for a check when it has a value the checks question', () => {
    expect(fieldFill('2031-12-31', true)).toBe('check');
  });
  it('is optional when it is empty and nothing asks for it', () => {
    expect(fieldFill('', false)).toBe('optional');
  });
});

describe('flaggedFields', () => {
  it('keeps the fields of the item itself, not other rows, points with no field, or points put right', () => {
    const flagged = flaggedFields([
      { field: 'next_action', row: 1, severity: 'warning' },
      { field: 'forecast_date', row: null, severity: 'error' },
      { field: 'title', row: 2, severity: 'error' },
      { field: null, row: 1, severity: 'error' },
      { field: 'name', row: 1, severity: 'fixed' },
    ]);
    expect([...flagged].sort()).toEqual(['forecast_date', 'next_action']);
  });
});

describe('tally', () => {
  it('counts the fields with a value, including those to check, and the needed ones still empty', () => {
    expect(tally(['filled', 'check', 'missing', 'optional', 'missing'])).toEqual({ filled: 2, total: 5, missing: 2 });
  });
  it('is empty for no fields', () => {
    expect(tally([])).toEqual({ filled: 0, total: 0, missing: 0 });
  });
});

describe('what the card shows, from the gate itself', () => {
  const record = {
    milestone_id: 'MS-900',
    scope: 'reform',
    reform_id: 'RA1',
    name: 'Decree signed',
    owner_institution: 'BCC',
    planned_date: '2027-03-31',
    status: 'delayed',
    progress_pct: 40,
    next_action: null,
    blocker: null,
    forecast_date: null,
    evidence_confidence: 'medium',
  };
  const fields = ['name', 'owner_institution', 'owner_person_id', 'status', 'progress_pct', 'forecast_date', 'next_action', 'blocker'];
  const context: GateContext = {
    today: '2026-12-04',
    mode: 'gate',
    lists: { delivery_status: ['not_started', 'on_track', 'at_risk', 'delayed', 'blocked', 'complete', 'cancelled'], confidence: ['high', 'medium', 'low'] },
    existing: ['milestone:MS-900', 'reform:RA1'],
    stored: { 'milestone:MS-900': record },
  } as GateContext;
  const states = (values: Record<string, unknown>) => {
    const row = buildUpdateRow({ entity: 'milestone', id: 'MS-900', record, version: 'v1' }, values, fields);
    const result = runGate({ route: 'web_form', rows: [row] }, context);
    const flagged = flaggedFields(result.findings.map((f) => ({ field: f.field, row: f.rowRef, severity: f.severity })));
    const shown = (field: string) => String(values[field] ?? record[field as keyof typeof record] ?? '');
    return Object.fromEntries(fields.map((field) => [field, fieldFill(shown(field), flagged.has(field))]));
  };

  it('marks a delayed item with no next action, blocker or new date as missing those three', () => {
    const shown = states({});
    expect(shown['next_action']).toBe('missing');
    expect(shown['blocker']).toBe('missing');
    expect(shown['forecast_date']).toBe('missing');
    expect(shown['name']).toBe('filled');
    expect(shown['owner_person_id']).toBe('optional');
  });

  it('turns them filled once they are given', () => {
    const shown = states({ next_action: 'Meet the minister', blocker: 'Waiting for a signature', forecast_date: '2027-05-31' });
    expect(shown['next_action']).toBe('filled');
    expect(shown['blocker']).toBe('filled');
    expect(shown['forecast_date']).toBe('filled');
  });
});
