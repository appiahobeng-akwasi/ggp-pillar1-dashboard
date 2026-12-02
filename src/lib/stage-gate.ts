// Stage gates (decision 109). The checklist comes from v_stage_gates (migration 0027); the gate
// decision is an ordinary decision, sent through the gate and approval like any other change,
// linked to the stage record and to the reform.
import type { GateRow } from './gate/types';

/** Go, hold and stop, as the decision types the decisions table already knows. */
export const GATE_DECISIONS = { go: 'continue', hold: 'pause', stop: 'stop' } as const;
export type GateChoice = keyof typeof GATE_DECISIONS;

export function isGateChoice(value: unknown): value is GateChoice {
  return typeof value === 'string' && Object.hasOwn(GATE_DECISIONS, value);
}

/** The choice a recorded decision type stands for, or null for a type that is not a gate decision. */
export function gateChoiceOf(decisionType: string | null): GateChoice | null {
  const found = (Object.entries(GATE_DECISIONS) as [GateChoice, string][]).find(([, type]) => type === decisionType);
  return found ? found[0] : null;
}

export type StageGate = {
  stage_record_id: string;
  reform_id: string;
  stage: string;
  evidence_linked: number;
  evidence_validated: number;
  risks_open: number;
  risks_review_due: number;
  items_open: number;
  items_no_owner: number;
  next_stage_record_id: string | null;
  gate_decision_id: string | null;
  gate_decision_type: string | null;
  gate_decision_date: string | null;
  gate_decision_maker: string | null;
  check_evidence: boolean;
  check_risks: boolean;
  check_owners: boolean;
  check_next: boolean;
  check_decision: boolean;
};

export const GATE_CHECKS = ['evidence', 'risks', 'owners', 'next', 'decision'] as const;
export type GateCheck = (typeof GATE_CHECKS)[number];

/** Each check, met or open, in the order the panel lists them. */
export function gateChecklist(gate: StageGate): { check: GateCheck; met: boolean }[] {
  return GATE_CHECKS.map((check) => ({ check, met: gate[`check_${check}`] }));
}

/** How many of the five checks are met. */
export function gateMet(gate: StageGate): number {
  return gateChecklist(gate).filter((c) => c.met).length;
}

export type GateDecisionInput = {
  stageRecordId: string;
  reformId: string;
  stage: string;
  choice: GateChoice;
  decisionDate: string;
  decisionMaker: string;
  reason: string;
  followUp: string;
  followUpOwner: string | null;
  followUpDue: string | null;
  /** The one-line summary, already in the person's language. */
  summary: string;
};

/**
 * The decision row for a gate decision. Tier 3: the decision makers approve. With a follow-up
 * action the decision stays open until it is done; without one it is implemented when recorded.
 */
export function gateDecisionRow(input: GateDecisionInput): GateRow {
  const followUp = input.followUp.trim();
  return {
    entity: 'decision',
    op: 'create',
    fields: {
      decision_date: input.decisionDate,
      decision_type: GATE_DECISIONS[input.choice],
      decision_maker: input.decisionMaker.trim() || null,
      governance_tier: 3,
      summary: input.summary,
      reason: input.reason.trim() || null,
      follow_up_action: followUp || null,
      follow_up_owner_person_id: followUp ? input.followUpOwner || null : null,
      follow_up_due: followUp ? input.followUpDue || null : null,
      status: followUp ? 'open' : 'implemented',
      pathway_stage: input.stage,
    },
    links: [
      { object_type: 'reform_stage', object_id: input.stageRecordId },
      { object_type: 'reform', object_id: input.reformId },
    ],
  };
}

// --- Stages in order (decision 191) -----------------------------------------------------------
// A stage starts only when the stages before it are complete (rule B18) and is marked complete
// only when its checklist is met and the gate decision is go (rule B19). The gate and the database
// decide; these helpers only say on the page what still stands in the way.

/** What still stands between a stage and "complete", in the order the panel lists it. */
export const COMPLETION_NEEDS = ['earlier', 'evidence', 'risks', 'owners', 'next', 'go'] as const;
export type CompletionNeed = (typeof COMPLETION_NEEDS)[number];

/**
 * The needs still open for a stage. `earlierOpen` lists the numbers of the stages before it that
 * are not complete; `nextLeadGiven` is true when the person marking it complete names the next
 * stage's lead in the same update.
 */
export function completionNeeds(gate: StageGate | null, earlierOpen: readonly number[], nextLeadGiven = false): CompletionNeed[] {
  const open: CompletionNeed[] = [];
  if (earlierOpen.length > 0) open.push('earlier');
  if (gate === null) return [...open, 'evidence', 'risks', 'owners', 'next', 'go'];
  if (!gate.check_evidence) open.push('evidence');
  if (!gate.check_risks) open.push('risks');
  if (!gate.check_owners) open.push('owners');
  if (!gate.check_next && !nextLeadGiven) open.push('next');
  if (gate.gate_decision_type !== GATE_DECISIONS.go) open.push('go');
  return open;
}

/** The numbers (1 for the first) of the stages before `position` that are not complete. */
export function earlierOpenStages(stages: readonly { status: string }[], position: number): number[] {
  return stages.slice(0, Math.max(0, position - 1)).flatMap((s, i) => (s.status === 'complete' ? [] : [i + 1]));
}

/** The rules whose refusal is shown as the stage path's snag (rather than a field's message). */
export const STAGE_ORDER_RULES: readonly string[] = ['B18', 'B19'];
