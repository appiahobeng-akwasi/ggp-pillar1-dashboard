// Stage gates (decision 109): the checklist order and the decision row sent through the gate.
import { describe, expect, it } from 'vitest';
import { gateChecklist, gateChoiceOf, gateDecisionRow, gateMet, isGateChoice, type StageGate } from '../../src/lib/stage-gate';

const gate = (checks: Partial<StageGate> = {}): StageGate => ({
  stage_record_id: 'PT-003',
  reform_id: 'RA1',
  stage: 'technical_design',
  evidence_linked: 0,
  evidence_validated: 0,
  risks_open: 0,
  risks_review_due: 0,
  items_open: 0,
  items_no_owner: 0,
  next_stage_record_id: 'PT-004',
  gate_decision_id: null,
  gate_decision_type: null,
  gate_decision_date: null,
  gate_decision_maker: null,
  check_evidence: false,
  check_risks: true,
  check_owners: false,
  check_next: true,
  check_decision: false,
  ...checks,
});

const input = {
  stageRecordId: 'PT-003',
  reformId: 'RA1',
  stage: 'technical_design',
  choice: 'go' as const,
  decisionDate: '2026-11-05',
  decisionMaker: ' Steering Committee ',
  reason: ' Design validated by the ministry. ',
  followUp: '',
  followUpOwner: 'p-1',
  followUpDue: '2026-12-01',
  summary: 'Stage gate, RA1 Technical design: Go',
};

describe('stage gate', () => {
  it('lists the five checks in order and counts the ones met', () => {
    expect(gateChecklist(gate()).map((c) => c.check)).toEqual(['evidence', 'risks', 'owners', 'next', 'decision']);
    expect(gateMet(gate())).toBe(2);
    expect(gateMet(gate({ check_evidence: true, check_owners: true, check_decision: true }))).toBe(5);
  });

  it('maps go, hold and stop to the decision types, and back', () => {
    expect(gateChoiceOf('continue')).toBe('go');
    expect(gateChoiceOf('pause')).toBe('hold');
    expect(gateChoiceOf('stop')).toBe('stop');
    expect(gateChoiceOf('adapt')).toBeNull();
    expect(isGateChoice('hold')).toBe(true);
    expect(isGateChoice('toString')).toBe(false);
  });

  it('a decision with no follow-up is implemented when recorded, linked to the stage and the reform', () => {
    const row = gateDecisionRow(input);
    expect(row).toEqual({
      entity: 'decision',
      op: 'create',
      fields: {
        decision_date: '2026-11-05',
        decision_type: 'continue',
        decision_maker: 'Steering Committee',
        governance_tier: 3,
        summary: 'Stage gate, RA1 Technical design: Go',
        reason: 'Design validated by the ministry.',
        follow_up_action: null,
        follow_up_owner_person_id: null,
        follow_up_due: null,
        status: 'implemented',
        pathway_stage: 'technical_design',
      },
      links: [
        { object_type: 'reform_stage', object_id: 'PT-003' },
        { object_type: 'reform', object_id: 'RA1' },
      ],
    });
  });

  it('a decision with a follow-up stays open with its owner and due date', () => {
    const row = gateDecisionRow({ ...input, choice: 'hold', followUp: 'Validate the evidence' });
    expect(row.fields).toMatchObject({ decision_type: 'pause', status: 'open', follow_up_action: 'Validate the evidence', follow_up_owner_person_id: 'p-1', follow_up_due: '2026-12-01' });
  });
});
