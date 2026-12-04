// Decision 209: what the check asks for is filled in on the Gantt chart's review, not on another page.
import { describe, expect, it } from 'vitest';
import { fixInput, readFixes, rowsWithFixes, withFixes } from '../../src/lib/gantt-fix';
import type { GateRow } from '../../src/lib/gate/types';

const moved: GateRow = { entity: 'activity', op: 'update', id: 'AC-RA1-0002', fields: { due_date: '2026-12-11', date_change_reason: 'delays anticipated' }, base_updated_at: 'v1' };
const stored = new Map([['activity:AC-RA1-0002', { status: 'delayed', blocker: null, next_action: 'Draft the parameters', owner_institution: null }]]);

describe('fixInput', () => {
  it('offers a box for the details of an item’s own update card', () => {
    expect(fixInput('activity', 'blocker')).toBe('long');
    expect(fixInput('milestone', 'next_action')).toBe('long');
    expect(fixInput('deliverable', 'acceptance_criteria')).toBe('long');
    expect(fixInput('activity', 'status')).toBe('select');
    expect(fixInput('activity', 'forecast_date')).toBe('date');
    expect(fixInput('activity', 'owner_institution')).toBe('text');
  });

  it('offers none for what the chart cannot take: a named owner, an unknown field, another kind of record', () => {
    expect(fixInput('activity', 'owner_person_id')).toBeNull();
    expect(fixInput('activity', 'rag_override')).toBeNull();
    expect(fixInput('activity', null)).toBeNull();
    expect(fixInput('risk', 'blocker')).toBeNull();
    // Acceptance criteria belong to deliverables and milestones, not activities.
    expect(fixInput('activity', 'acceptance_criteria')).toBeNull();
  });
});

describe('readFixes', () => {
  it('keeps known items and fields, as text, cut to length', () => {
    const read = readFixes({ 'activity:AC-RA1-0002': { blocker: 'x'.repeat(3000), status: 'delayed', rag_override: 'green', next_action: 5 } });
    expect(read).toEqual({ 'activity:AC-RA1-0002': { blocker: 'x'.repeat(2000), status: 'delayed' } });
  });

  it('drops anything else', () => {
    expect(readFixes(null)).toEqual({});
    expect(readFixes([])).toEqual({});
    expect(readFixes({ 'risk:RK-1': { blocker: 'a' }, 'activity:bad id!': { blocker: 'a' }, 'milestone:MS-1': 'a' })).toEqual({});
  });
});

describe('withFixes', () => {
  it('puts the details on the item the change moves, next to its dates', () => {
    const rows = withFixes([moved], { 'activity:AC-RA1-0002': { blocker: '  Admin delays ' } }, stored);
    expect(rows[0]!.fields).toEqual({ due_date: '2026-12-11', date_change_reason: 'delays anticipated', blocker: 'Admin delays' });
  });

  it('sends only what changes: a status left as it is, or an empty box, is not a change', () => {
    const rows = withFixes([moved], { 'activity:AC-RA1-0002': { status: 'delayed', owner_institution: '', next_action: 'Draft the parameters' } }, stored);
    expect(rows[0]!.fields).toEqual(moved.fields);
    // Nothing changed, so the row is the one that came in.
    expect(rows[0]).toBe(moved);
  });

  it('never touches an item the change does not carry, or a field the card does not have', () => {
    const rows = withFixes([moved], { 'activity:AC-RA1-0003': { blocker: 'a' }, 'activity:AC-RA1-0002': { rag_override: 'green' } as Record<string, string> }, stored);
    expect(rows).toEqual([moved]);
  });
});

describe('rowsWithFixes', () => {
  // A change of the person's still waits with AC-RA1-0002 and AC-RA1-0003; the chart moves only 0002.
  const carried: GateRow = { entity: 'activity', op: 'update', id: 'AC-RA1-0003', fields: { due_date: '2027-01-31', status: 'delayed' }, base_updated_at: 'v2' };
  const evidence: GateRow = { entity: 'evidence', op: 'create', fields: { title: 'Signed minutes' }, links: [{ object_type: 'activity', object_id: 'AC-RA1-0003' }] };
  const merged = [{ ...moved, fields: { ...moved.fields, blocker: 'Admin delays' } }, carried, evidence];
  const records = new Map<string, Record<string, unknown>>([...stored, ['activity:AC-RA1-0003', { status: 'on_track', blocker: null }]]);

  it('puts a detail given for an item the waiting change carries along on that item, sent as it waits', () => {
    const rows = rowsWithFixes([moved], merged, { 'activity:AC-RA1-0003': { blocker: 'Waiting for the ministry' } }, records);
    expect(rows).toEqual([moved, { ...carried, fields: { due_date: '2027-01-31', status: 'delayed', blocker: 'Waiting for the ministry' } }]);
  });

  it('leaves a carried item given nothing, or nothing new, to the replacement', () => {
    expect(rowsWithFixes([moved], merged, {}, records)).toEqual([moved]);
    expect(rowsWithFixes([moved], merged, { 'activity:AC-RA1-0003': { status: 'delayed' } }, records)).toEqual([moved]);
  });

  it('compares an answer with the item as the change leaves it: what waits, over what is stored', () => {
    // The box showed the waiting blocker; keeping it is not a change, emptying it is.
    expect(rowsWithFixes([moved], merged, { 'activity:AC-RA1-0002': { blocker: 'Admin delays' } }, records)).toEqual([moved]);
    const cleared = rowsWithFixes([moved], merged, { 'activity:AC-RA1-0002': { blocker: '' } }, records);
    expect(cleared[0]!.fields).toMatchObject({ blocker: null });
  });
});
