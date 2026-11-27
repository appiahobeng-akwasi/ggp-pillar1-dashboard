// Unit tests for section 3 features: decision updates, standalone actions, pathway stage updates,
// and admin threshold validation.
import { describe, expect, it } from 'vitest';
import { isValidThreshold } from '../../src/lib/admin/config';
import { runGate } from '../../src/lib/gate/engine';
import { SCHEMA_LISTS } from '../../src/lib/gate/entities';
import type { GateContext } from '../../src/lib/gate/types';
import { actionUpdateRow, decisionUpdateRow, isRecordEntity, newActionRow, sectionsFor } from '../../src/lib/records';
import { readStageForm, stageUpdateRow } from '../../src/lib/stage-update';

const PERSON = '6f1c2b0e-0000-4000-8000-000000000001';
const context: GateContext = {
  today: '2026-11-26',
  mode: 'gate',
  lists: {
    decision_type: ['continue', 'pause'],
    decision_status: ['open', 'in_progress', 'on_hold', 'implemented', 'closed', 'cancelled'],
    action_status: ['open', 'done', 'cancelled'],
    action_source: ['decision', 'risk', 'review'],
    stage_status: ['not_started', 'in_progress', 'complete', 'blocked'],
    pathway_stage: ['technical_design'],
    ...SCHEMA_LISTS,
  },
  existing: [`person:${PERSON}`, 'reform:RA1', 'decision:DC-001', 'action:AN-0001', 'reform_stage:PT-002'],
  stored: {
    'decision:DC-001': {
      summary: 'Approve technical note',
      decision_date: '2026-11-18',
      decision_type: 'continue',
      status: 'open',
      reason: 'Aligned with BCC',
      follow_up_action: 'Publish circular',
      follow_up_owner_person_id: PERSON,
      follow_up_due: '2026-12-15',
    },
    'action:AN-0001': {
      source_type: 'review',
      description: 'Confirm ministerial sign-off',
      owner_person_id: PERSON,
      due_date: '2026-12-10',
      status: 'open',
    },
    'reform_stage:PT-002': {
      reform_id: 'RA1',
      stage: 'reform_agreed',
      status: 'not_started',
      entry_date: null,
      exit_date: null,
    },
  },
};

describe('decision update and standalone actions', () => {
  it('recognises action as a record entity and exposes status on decision edits', () => {
    expect(isRecordEntity('action')).toBe(true);
    expect(sectionsFor('decision', true).flatMap((s) => s.fields).some((f) => f.name === 'status')).toBe(false);
    expect(sectionsFor('decision', false).flatMap((s) => s.fields).some((f) => f.name === 'status')).toBe(true);
  });

  it('decisionUpdateRow sends only changed fields and passes the gate for status transitions', () => {
    const stored = context.stored!['decision:DC-001']!;
    const row = decisionUpdateRow('DC-001', stored, { ...stored, status: 'in_progress' }, 'v1');
    expect(row).toEqual({ entity: 'decision', op: 'update', id: 'DC-001', fields: { status: 'in_progress' }, base_updated_at: 'v1' });
    const result = runGate({ route: 'web_form', rows: [row] }, context);
    expect(result.outcome).toBe('pass');
  });

  it('newActionRow and actionUpdateRow pass the gate', () => {
    const created = newActionRow({ source_type: 'review', description: 'Follow up with ARCA', owner_person_id: PERSON, due_date: '2026-12-20' });
    expect(created).toMatchObject({ entity: 'action', op: 'create', fields: { status: 'open', source_type: 'review' } });
    expect(runGate({ route: 'web_form', rows: [created] }, context).outcome).toBe('pass');

    const stored = context.stored!['action:AN-0001']!;
    const updated = actionUpdateRow('AN-0001', stored, { ...stored, status: 'done', completed_at: '2026-11-26' }, 'v1');
    expect(updated).toEqual({ entity: 'action', op: 'update', id: 'AN-0001', fields: { status: 'done', completed_at: '2026-11-26' }, base_updated_at: 'v1' });
    expect(runGate({ route: 'web_form', rows: [updated] }, context).outcome).toBe('pass');
  });
});

describe('pathway stage updates', () => {
  it('reads stage form values, clears escalation_to when unchecked, and produces a valid gate row', () => {
    const values = readStageForm(
      (name) =>
        ({
          stage_status: 'in_progress',
          entry_date: '2026-11-20',
          exit_date: '',
          responsible_person_id: PERSON,
          escalation_needed: null,
          escalation_to: 'Should be cleared',
          stage_comments: 'Started consultation',
        })[name] ?? null,
      'not_started',
    );
    expect(values.escalation_needed).toBe(false);
    expect(values.escalation_to).toBeNull();
    const row = stageUpdateRow('PT-002', { status: 'not_started', entry_date: null, exit_date: null, responsible_person_id: null, escalation_needed: false, escalation_to: null, comments: null }, values, 'v1');
    expect(row).toEqual({
      entity: 'reform_stage',
      op: 'update',
      id: 'PT-002',
      fields: { status: 'in_progress', entry_date: '2026-11-20', responsible_person_id: PERSON, comments: 'Started consultation' },
      base_updated_at: 'v1',
    });
    expect(runGate({ route: 'web_form', rows: [row] }, context).outcome).toBe('pass');
  });
});

describe('admin rule-set threshold validation', () => {
  it('accepts valid 0..100 values with at most one decimal place and rejects invalid values', () => {
    expect(isValidThreshold(0)).toBe(true);
    expect(isValidThreshold(80)).toBe(true);
    expect(isValidThreshold(82.5)).toBe(true);
    expect(isValidThreshold(100)).toBe(true);
    expect(isValidThreshold(-1)).toBe(false);
    expect(isValidThreshold(100.5)).toBe(false);
    expect(isValidThreshold(80.25)).toBe(false);
    expect(isValidThreshold(Number.NaN)).toBe(false);
  });
});
