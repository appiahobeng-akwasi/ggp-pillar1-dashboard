// On-screen entry for risks, decisions and standalone actions (decision 123), in place of the bulk
// upload template. Pure code, shared by the server and the browser (live hints): it turns the
// form's values into submission rows, which then go through the same gate and approval as every
// other update (CLAUDE.md rules 2 and 3).
import type { GateRow } from './gate/types';

export type RecordEntity = 'risk' | 'decision' | 'action';
export const RECORD_ENTITIES: readonly RecordEntity[] = ['risk', 'decision', 'action'];
export function isRecordEntity(value: unknown): value is RecordEntity {
  return typeof value === 'string' && (RECORD_ENTITIES as readonly string[]).includes(value);
}

export type FieldKind = 'text' | 'textarea' | 'select' | 'person' | 'date' | 'score';
export type FieldDef = { name: string; kind: FieldKind; list?: string; required?: boolean };
export type SectionDef = {
  key: 'record.section_risk' | 'record.section_scores' | 'record.section_response' | 'record.section_decision' | 'record.section_follow_up' | 'record.section_action';
  fields: FieldDef[];
};

/** The risk card, in the order people think about a risk. */
export const RISK_SECTIONS: readonly SectionDef[] = [
  {
    key: 'record.section_risk',
    fields: [
      { name: 'description', kind: 'textarea', required: true },
      { name: 'category', kind: 'select', list: 'risk_category', required: true },
      { name: 'owner_person_id', kind: 'person' },
      { name: 'status', kind: 'select', list: 'risk_status', required: true },
    ],
  },
  {
    key: 'record.section_scores',
    fields: [
      { name: 'likelihood', kind: 'score' },
      { name: 'impact', kind: 'score' },
      { name: 'residual_likelihood', kind: 'score' },
      { name: 'residual_impact', kind: 'score' },
    ],
  },
  {
    key: 'record.section_response',
    fields: [
      { name: 'mitigation', kind: 'textarea' },
      { name: 'trigger', kind: 'textarea' },
      { name: 'treatment', kind: 'select', list: 'treatment' },
      { name: 'review_date', kind: 'date' },
    ],
  },
];

/** The decision card. Its main follow-up is stored on the decision itself (rule Q13). */
export const DECISION_SECTIONS: readonly SectionDef[] = [
  {
    key: 'record.section_decision',
    fields: [
      { name: 'summary', kind: 'textarea', required: true },
      { name: 'decision_date', kind: 'date', required: true },
      { name: 'decision_type', kind: 'select', list: 'decision_type', required: true },
      { name: 'decision_body', kind: 'text' },
      { name: 'decision_maker', kind: 'text' },
      { name: 'governance_tier', kind: 'select', list: 'governance_tier' },
      { name: 'reason', kind: 'textarea' },
      { name: 'pathway_stage', kind: 'select', list: 'pathway_stage' },
    ],
  },
  {
    key: 'record.section_follow_up',
    fields: [
      { name: 'follow_up_action', kind: 'textarea' },
      { name: 'follow_up_owner_person_id', kind: 'person' },
      { name: 'follow_up_due', kind: 'date' },
    ],
  },
];

/** Updating an existing decision adds its status field so decisions can move through their lifecycle. */
export const DECISION_EDIT_SECTIONS: readonly SectionDef[] = [
  {
    key: 'record.section_decision',
    fields: [
      { name: 'summary', kind: 'textarea', required: true },
      { name: 'decision_date', kind: 'date', required: true },
      { name: 'decision_type', kind: 'select', list: 'decision_type', required: true },
      { name: 'status', kind: 'select', list: 'decision_status', required: true },
      { name: 'decision_body', kind: 'text' },
      { name: 'decision_maker', kind: 'text' },
      { name: 'governance_tier', kind: 'select', list: 'governance_tier' },
      { name: 'reason', kind: 'textarea' },
      { name: 'pathway_stage', kind: 'select', list: 'pathway_stage' },
    ],
  },
  DECISION_SECTIONS[1]!,
];

/** Standalone action card (create or update). */
export const ACTION_SECTIONS: readonly SectionDef[] = [
  {
    key: 'record.section_action',
    fields: [
      { name: 'description', kind: 'textarea', required: true },
      { name: 'source_type', kind: 'select', list: 'action_source', required: true },
      { name: 'source_id', kind: 'text' },
      { name: 'owner_person_id', kind: 'person' },
      { name: 'due_date', kind: 'date' },
      { name: 'status', kind: 'select', list: 'action_status', required: true },
      { name: 'completed_at', kind: 'date' },
      { name: 'comments', kind: 'textarea' },
    ],
  },
];

/** Each further follow-up action on the decision form. */
export const ACTION_FIELDS: readonly FieldDef[] = [
  { name: 'description', kind: 'textarea' },
  { name: 'owner_person_id', kind: 'person' },
  { name: 'due_date', kind: 'date' },
];

/** At most this many further actions in one decision (more can be added after approval). */
export const MAX_ACTIONS = 10;

export function sectionsFor(entity: RecordEntity, isNew = true): readonly SectionDef[] {
  if (entity === 'risk') return RISK_SECTIONS;
  if (entity === 'action') return ACTION_SECTIONS;
  return isNew ? DECISION_SECTIONS : DECISION_EDIT_SECTIONS;
}
export function fieldsFor(entity: RecordEntity, isNew = true): FieldDef[] {
  return sectionsFor(entity, isNew).flatMap((s) => s.fields);
}

/** The form field name of an action's field: action_2_owner_person_id. */
export const actionInput = (n: number, field: string) => `action_${n}_${field}`;

/** A form value as stored: blank is null; scores and governance tiers are whole numbers. */
export function recordValue(def: FieldDef, raw: unknown): unknown {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value === '') return null;
  if ((def.kind === 'score' || def.name === 'governance_tier') && /^\d+$/.test(value)) return Number(value);
  return value;
}

type Read = (name: string) => unknown;

export function readValues(entity: RecordEntity, read: Read, isNew = true): Record<string, unknown> {
  return Object.fromEntries(fieldsFor(entity, isNew).map((def) => [def.name, recordValue(def, read(def.name))]));
}

/** The further actions filled in on a decision form (a row with nothing in it is left out). */
export function readActions(read: Read, count: number): Record<string, unknown>[] {
  const actions: Record<string, unknown>[] = [];
  for (let n = 1; n <= Math.min(count, MAX_ACTIONS); n++) {
    const values = Object.fromEntries(ACTION_FIELDS.map((def) => [def.name, recordValue(def, read(actionInput(n, def.name)))]));
    if (Object.values(values).some((v) => v !== null)) actions.push(values);
  }
  return actions;
}

/** Reform codes picked on the form, in order, without repeats. */
export function readReforms(values: unknown[]): string[] {
  return [...new Set(values.filter((v): v is string => typeof v === 'string' && /^RA[0-9]$/.test(v)))].sort();
}

const blank = (v: unknown) => v === null || v === undefined || v === '';
const same = (a: unknown, b: unknown) => (blank(a) && blank(b)) || String(a) === String(b);

/** A new risk, linked to its reforms (or programme-wide when none is picked). */
export function newRiskRow(values: Record<string, unknown>, reforms: string[]): GateRow {
  const fields = Object.fromEntries(Object.entries(values).filter(([, v]) => !blank(v)));
  return { entity: 'risk', op: 'create', fields, links: reforms.map((r) => ({ object_type: 'reform', object_id: r })) };
}

/** An update to a stored risk: only what changed, with the version it was opened at (W10). */
export function riskUpdateRow(id: string, stored: Record<string, unknown>, values: Record<string, unknown>, version: string): GateRow {
  const fields = Object.fromEntries(Object.entries(values).filter(([field, v]) => !same(v, stored[field])));
  return { entity: 'risk', op: 'update', id, fields, base_updated_at: version };
}

/** An update to a stored decision: only what changed, with the version it was opened at (W10). */
export function decisionUpdateRow(id: string, stored: Record<string, unknown>, values: Record<string, unknown>, version: string): GateRow {
  const fields = Object.fromEntries(Object.entries(values).filter(([field, v]) => !same(v, stored[field])));
  return { entity: 'decision', op: 'update', id, fields, base_updated_at: version };
}

/** A new standalone action (from a review, risk, decision or meeting). */
export function newActionRow(values: Record<string, unknown>): GateRow {
  const fields = Object.fromEntries(Object.entries(values).filter(([, v]) => !blank(v)));
  return { entity: 'action', op: 'create', fields: { status: 'open', ...fields } };
}

/** An update to a stored action: only what changed, with the version it was opened at (W10). */
export function actionUpdateRow(id: string, stored: Record<string, unknown>, values: Record<string, unknown>, version: string): GateRow {
  const fields = Object.fromEntries(Object.entries(values).filter(([field, v]) => !same(v, stored[field])));
  return { entity: 'action', op: 'update', id, fields, base_updated_at: version };
}

/**
 * A new decision and its further actions. The actions need the decision's ID, so the server
 * reserves one when there are any (otherwise approval assigns it). The database gives each
 * action the decision's reforms from the decision row in the same package (migration 0031).
 */
export function decisionRows(values: Record<string, unknown>, reforms: string[], actions: Record<string, unknown>[], decisionId: string | null): GateRow[] {
  const fields = Object.fromEntries(Object.entries(values).filter(([, v]) => !blank(v)));
  const decision: GateRow = { entity: 'decision', op: 'create', id: decisionId, fields: { status: 'open', ...fields }, links: reforms.map((r) => ({ object_type: 'reform', object_id: r })) };
  if (!decisionId) return [decision];
  return [
    decision,
    ...actions.map(
      (a): GateRow => ({
        entity: 'action',
        op: 'create',
        fields: { source_type: 'decision', source_id: decisionId, status: 'open', ...Object.fromEntries(Object.entries(a).filter(([, v]) => !blank(v))) },
      }),
    ),
  ];
}
