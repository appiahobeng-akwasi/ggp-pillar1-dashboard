// Pure builder for on-screen pathway stage updates (section 3.1): turns form values into a
// submission row for `reform_stage` that goes through the standard DQ gate and approval workflow.
import type { GateRow } from './gate/types';

export const STAGE_STATUSES = ['not_started', 'in_progress', 'complete', 'blocked'] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];
export function isStageStatus(value: unknown): value is StageStatus {
  return typeof value === 'string' && (STAGE_STATUSES as readonly string[]).includes(value);
}

export type StageValues = {
  status: StageStatus;
  entry_date: string | null;
  exit_date: string | null;
  responsible_person_id: string | null;
  escalation_needed: boolean;
  escalation_to: string | null;
  comments: string | null;
};

const blank = (v: unknown) => v === null || v === undefined || v === '';
const same = (a: unknown, b: unknown) => (blank(a) && blank(b)) || String(a) === String(b);

export function readStageForm(read: (name: string) => unknown, fallbackStatus: StageStatus): StageValues {
  const str = (name: string, max = 2000) => {
    const raw = read(name);
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim().slice(0, max);
    return trimmed === '' ? null : trimmed;
  };
  const statusRaw = str('stage_status', 40);
  const escalationNeeded = read('escalation_needed') === 'on' || read('escalation_needed') === 'true';
  return {
    status: isStageStatus(statusRaw) ? statusRaw : fallbackStatus,
    entry_date: str('entry_date', 20),
    exit_date: str('exit_date', 20),
    responsible_person_id: str('responsible_person_id', 60),
    escalation_needed: escalationNeeded,
    escalation_to: escalationNeeded ? str('escalation_to', 200) : null,
    comments: str('stage_comments', 2000),
  };
}

export function stageUpdateRow(stageRecordId: string, stored: Partial<StageValues>, next: StageValues, version: string): GateRow {
  const fields: Record<string, unknown> = {};
  const keys: (keyof StageValues)[] = ['status', 'entry_date', 'exit_date', 'responsible_person_id', 'escalation_needed', 'escalation_to', 'comments'];
  for (const key of keys) {
    if (!same(next[key], stored[key])) fields[key] = next[key];
  }
  return { entity: 'reform_stage', op: 'update', id: stageRecordId, fields, base_updated_at: version };
}

/** One stage record as "Mark stage as complete" needs it. */
export type StageRecordRef = {
  stage_record_id: string;
  status: string;
  entry_date: string | null;
  exit_date: string | null;
  responsible_person_id: string | null;
  version: string;
};

/**
 * "Mark stage as complete" (decision 191), as on a sales path: the stage is complete today and the
 * next one starts today, in one update so they are approved together. The completion comes first,
 * because the database applies rows in order and the next stage may only start once this one is
 * complete. `nextLead` names who leads the next stage when nobody does yet. The last stage has no
 * next one; a next stage already under way is left as it is.
 */
export function markCompleteRows(current: StageRecordRef, next: StageRecordRef | null, today: string, nextLead: string | null): GateRow[] {
  const rows: GateRow[] = [
    {
      entity: 'reform_stage',
      op: 'update',
      id: current.stage_record_id,
      fields: { status: 'complete', ...(current.exit_date ? {} : { exit_date: today }) },
      base_updated_at: current.version,
    },
  ];
  if (next === null) return rows;
  const fields: Record<string, unknown> = {};
  if (next.status === 'not_started') {
    fields['status'] = 'in_progress';
    if (!next.entry_date) fields['entry_date'] = today;
  }
  if (!next.responsible_person_id && nextLead) fields['responsible_person_id'] = nextLead;
  if (Object.keys(fields).length > 0) rows.push({ entity: 'reform_stage', op: 'update', id: next.stage_record_id, fields, base_updated_at: next.version });
  return rows;
}
