// Gaps on the Connections graph (decision 212): for each gap, one record that has it and one
// that does not.
import { describe, expect, it } from 'vitest';
import { RULE_SET_V1 } from '../../src/lib/gate/rules';
import { GAP_KINDS, GAP_RULE_IDS, gapCounts, gapRule, gapsFor, isGapKind } from '../../src/lib/link-gaps';
import { buildGraph, type GraphRows } from '../../src/lib/link-graph';

type Item = GraphRows['items'][number];
const item = (object_type: Item['object_type'], object_id: string, parent_type: string | null, parent_id: string | null, extra: Partial<Item> = {}): Item => ({
  object_type,
  object_id,
  name: object_id,
  status: 'on_track',
  reform_id: 'RA1',
  parent_type,
  parent_id,
  owner_institution: null,
  is_sample: false,
  ...extra,
});

const ROWS: GraphRows = {
  reforms: [{ reform_id: 'RA1', name_en: 'Agricultural Finance', name_fr: null }],
  items: [
    item('workstream', 'WS-RA1-01', 'reform', 'RA1', { owner_institution: 'BCC' }),
    // Has evidence, and inherits its owner from the workstream: no gap.
    item('deliverable', 'DL-RA1-001', 'workstream', 'WS-RA1-01'),
    // No evidence.
    item('deliverable', 'DL-RA1-002', 'workstream', 'WS-RA1-01'),
    // Marked complete: with no evidence, and with evidence.
    item('milestone', 'MS-001', 'deliverable', 'DL-RA1-001', { status: 'complete' }),
    item('milestone', 'MS-002', 'deliverable', 'DL-RA1-001', { status: 'complete' }),
    // Cancelled: nothing is asked of it.
    item('activity', 'AC-RA1-0001', 'deliverable', 'DL-RA1-001', { status: 'cancelled' }),
    // A workstream with no owner anywhere above it.
    item('workstream', 'WS-RA1-02', 'reform', 'RA1'),
  ],
  evidence: [
    { evidence_id: 'EV-001', title: 'Linked', validation_status: 'validated', link_count: 2 },
    { evidence_id: 'EV-002', title: 'Linked to nothing', validation_status: 'pending', link_count: 0 },
  ],
  risks: [
    { risk_id: 'RK-001', description: 'Only on the reform', status: 'open', link_count: 1, beyond_reform: 0 },
    { risk_id: 'RK-002', description: 'On a deliverable', status: 'open', link_count: 2, beyond_reform: 1 },
    { risk_id: 'RK-003', description: 'On nothing', status: 'open', link_count: 0, beyond_reform: 0 },
    { risk_id: 'RK-004', description: 'Closed, only on the reform', status: 'closed', link_count: 1, beyond_reform: 0 },
  ],
  decisions: [
    { decision_id: 'DC-001', summary: 'Only on the reform', status: 'open', link_count: 1, beyond_reform: 0 },
    { decision_id: 'DC-002', summary: 'On a deliverable', status: 'open', link_count: 1, beyond_reform: 1 },
  ],
  indicators: [],
  links: [
    { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'deliverable', to_id: 'DL-RA1-001' },
    { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'milestone', to_id: 'MS-002' },
    { kind: 'threatens', from_type: 'risk', from_id: 'RK-001', to_type: 'reform', to_id: 'RA1' },
    { kind: 'threatens', from_type: 'risk', from_id: 'RK-002', to_type: 'deliverable', to_id: 'DL-RA1-001' },
    { kind: 'decided', from_type: 'decision', from_id: 'DC-001', to_type: 'reform', to_id: 'RA1' },
    { kind: 'decided', from_type: 'decision', from_id: 'DC-002', to_type: 'deliverable', to_id: 'DL-RA1-001' },
  ],
  stages: [],
};

const gaps = gapsFor(buildGraph(ROWS, 'en'));
const of = (key: string) => gaps.get(key) ?? [];

describe('gaps', () => {
  it('no evidence: a deliverable, activity or milestone that nothing supports', () => {
    expect(of('deliverable:DL-RA1-002')).toEqual(['no_evidence']);
    expect(of('deliverable:DL-RA1-001')).toEqual([]);
    // A workstream is never asked for evidence.
    expect(of('workstream:WS-RA1-01')).toEqual([]);
  });

  it('complete with no evidence: named as that, not as plain "no evidence"', () => {
    expect(of('milestone:MS-001')).toEqual(['complete_no_evidence']);
    expect(of('milestone:MS-002')).toEqual([]);
  });

  it('no owner: an item with no institution of its own and none above it', () => {
    expect(of('workstream:WS-RA1-02')).toEqual(['no_owner']);
    expect(of('deliverable:DL-RA1-001')).toEqual([]);
  });

  it('linked only to a reform: a risk or decision tied to nothing more exact', () => {
    expect(of('risk:RK-001')).toEqual(['reform_only']);
    expect(of('decision:DC-001')).toEqual(['reform_only']);
    expect(of('risk:RK-002')).toEqual([]);
    expect(of('decision:DC-002')).toEqual([]);
  });

  it('linked to nothing: evidence, a risk or a decision with no link at all', () => {
    expect(of('evidence:EV-002')).toEqual(['unlinked']);
    expect(of('risk:RK-003')).toEqual(['unlinked']);
    expect(of('evidence:EV-001')).toEqual([]);
  });

  it('asks nothing of work that is over', () => {
    expect(of('activity:AC-RA1-0001')).toEqual([]);
    expect(of('risk:RK-004')).toEqual([]);
  });

  it('counts the records that have each gap', () => {
    expect(gapCounts(gaps)).toEqual({ no_evidence: 1, complete_no_evidence: 1, no_owner: 1, reform_only: 2, unlinked: 2 });
  });

  it('knows its own kinds', () => {
    expect(GAP_KINDS.every(isGapKind)).toBe(true);
    expect(isGapKind('missing')).toBe(false);
  });

  it('points at the gate rule for the same fact, and only at rules that exist', () => {
    expect(gapRule('complete_no_evidence', 'milestone')).toBe('B09');
    expect(gapRule('unlinked', 'evidence')).toBe('B16');
    // The rule about unlinked evidence says nothing about risks or decisions.
    expect(gapRule('unlinked', 'risk')).toBeNull();
    expect(gapRule('no_owner', 'workstream')).toBeNull();
    const ids = RULE_SET_V1.rules.map((r) => r.id);
    for (const rule of Object.values(GAP_RULE_IDS)) expect(ids).toContain(rule);
  });
});
