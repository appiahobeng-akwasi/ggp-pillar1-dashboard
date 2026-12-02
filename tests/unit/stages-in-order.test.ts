// Stages in order on Pathway (decision 191): what still stands in the way of completing a stage,
// and the update "Mark stage as complete" sends. The gate and the database decide (rules B18 and
// B19); these only say it on the page. And the celebration's kinds (decision 192).
import { describe, expect, it } from 'vitest';
import { isCheer } from '../../src/lib/approvals';
import { completionNeeds, earlierOpenStages, type StageGate } from '../../src/lib/stage-gate';
import { markCompleteRows, type StageRecordRef } from '../../src/lib/stage-update';

const gate = (over: Partial<StageGate> = {}): StageGate => ({
  stage_record_id: 'PT-002',
  reform_id: 'RA1',
  stage: 'reform_agreed',
  evidence_linked: 1,
  evidence_validated: 1,
  risks_open: 2,
  risks_review_due: 0,
  items_open: 5,
  items_no_owner: 0,
  next_stage_record_id: 'PT-003',
  gate_decision_id: 'DC-010',
  gate_decision_type: 'continue',
  gate_decision_date: '2026-11-20',
  gate_decision_maker: 'Steering Committee',
  check_evidence: true,
  check_risks: true,
  check_owners: true,
  check_next: true,
  check_decision: true,
  ...over,
});

describe('completionNeeds', () => {
  it('is empty when every check is met and the decision is go', () => {
    expect(completionNeeds(gate(), [])).toEqual([]);
  });

  it('lists the open checks in the panel order, with the stages before it first', () => {
    expect(completionNeeds(gate({ check_evidence: false, check_owners: false, check_next: false }), [1])).toEqual(['earlier', 'evidence', 'owners', 'next']);
  });

  it('asks for a go decision when the decision recorded is hold or stop', () => {
    expect(completionNeeds(gate({ gate_decision_type: 'pause' }), [])).toEqual(['go']);
    expect(completionNeeds(gate({ gate_decision_type: null, gate_decision_id: null, check_decision: false }), [])).toEqual(['go']);
  });

  it('counts the next stage lead named in the same update', () => {
    expect(completionNeeds(gate({ check_next: false }), [], true)).toEqual([]);
  });

  it('without a checklist (a person who may not see it), every check is open', () => {
    expect(completionNeeds(null, [])).toEqual(['evidence', 'risks', 'owners', 'next', 'go']);
  });
});

describe('earlierOpenStages', () => {
  const stages = [{ status: 'complete' }, { status: 'in_progress' }, { status: 'not_started' }, { status: 'not_started' }];
  it('gives the numbers of the stages before it that are not complete', () => {
    expect(earlierOpenStages(stages, 1)).toEqual([]);
    expect(earlierOpenStages(stages, 2)).toEqual([]);
    expect(earlierOpenStages(stages, 4)).toEqual([2, 3]);
  });
});

describe('markCompleteRows', () => {
  const ref = (id: string, over: Partial<StageRecordRef> = {}): StageRecordRef => ({
    stage_record_id: id,
    status: 'not_started',
    entry_date: null,
    exit_date: null,
    responsible_person_id: null,
    version: '2026-11-20 09:00:00+00',
    ...over,
  });

  it('completes the stage today, then starts the next today with its lead, in that order', () => {
    const rows = markCompleteRows(ref('PT-002', { status: 'in_progress', entry_date: '2026-05-05' }), ref('PT-003'), '2026-12-02', 'person-1');
    expect(rows).toEqual([
      { entity: 'reform_stage', op: 'update', id: 'PT-002', fields: { status: 'complete', exit_date: '2026-12-02' }, base_updated_at: '2026-11-20 09:00:00+00' },
      { entity: 'reform_stage', op: 'update', id: 'PT-003', fields: { status: 'in_progress', entry_date: '2026-12-02', responsible_person_id: 'person-1' }, base_updated_at: '2026-11-20 09:00:00+00' },
    ]);
  });

  it('keeps a completion date already set, and leaves a next stage already under way and led as it is', () => {
    const rows = markCompleteRows(ref('PT-002', { status: 'in_progress', exit_date: '2026-11-30' }), ref('PT-003', { status: 'in_progress', responsible_person_id: 'p' }), '2026-12-02', null);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.fields).toEqual({ status: 'complete' });
  });

  it('the last stage has no next one', () => {
    expect(markCompleteRows(ref('PT-007', { status: 'in_progress' }), null, '2026-12-02', null)).toHaveLength(1);
  });
});

describe('isCheer', () => {
  it('accepts the three kinds of celebration and nothing else', () => {
    expect(['stage', 'pathway', 'milestone'].every(isCheer)).toBe(true);
    expect(isCheer('<script>')).toBe(false);
    expect(isCheer(null)).toBe(false);
  });
});
