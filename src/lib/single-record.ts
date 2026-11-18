// One record at a time, on screen, in place of a workbook row (decisions 152 to 154): the form
// to change a reform's details, and the forms that add a workstream, a reform instrument, an
// activity or a milestone. Pure code, shared by the server and the browser (live hints): it says
// which fields each form has and turns the form's values into one submission row, which then goes
// through the same gate and approval as every other update (CLAUDE.md rules 2 and 3). No rule is
// checked here; the rule set does that.
import type { GateRow } from './gate/types';

export const ADDABLE = ['workstream', 'deliverable', 'activity', 'milestone'] as const;
export type Addable = (typeof ADDABLE)[number];
export function isAddable(value: unknown): value is Addable {
  return typeof value === 'string' && (ADDABLE as readonly string[]).includes(value);
}

export type SingleKind = 'text' | 'textarea' | 'select' | 'person' | 'date' | 'percent' | 'yes_no';
export type SingleField = {
  name: string;
  kind: SingleKind;
  /** The controlled list a select takes its choices from. */
  list?: string;
  /** The record cannot be stored without it (a NOT NULL column): a blank is never sent as a change. */
  required?: boolean;
  /** Only people who may name the person who updates an item see it (decision 23). */
  assignOnly?: boolean;
};
export type SingleSection = { key: SectionKey; fields: SingleField[] };
export type SectionKey = 'single.section_reform' | 'single.section_what' | 'single.section_plan' | 'card.section_owner' | 'card.section_next' | 'card.section_evidence';

const text = (name: string, required = false): SingleField => ({ name, kind: 'text', ...(required ? { required } : {}) });
const area = (name: string): SingleField => ({ name, kind: 'textarea' });
const date = (name: string): SingleField => ({ name, kind: 'date' });
const pick = (name: string, list: string, required = false): SingleField => ({ name, kind: 'select', list, ...(required ? { required } : {}) });

/** A reform's own details: what migration 0039 lets a submission change, and nothing else. */
export const REFORM_SECTIONS: readonly SingleSection[] = [
  { key: 'single.section_reform', fields: [text('name_en', true), text('name_fr'), area('lead_institutions'), area('scope_note')] },
];

const OWNER: SingleSection = { key: 'card.section_owner', fields: [text('owner_institution'), { name: 'owner_person_id', kind: 'person', assignOnly: true }] };
const NEXT: SingleSection = { key: 'card.section_next', fields: [area('next_action'), area('blocker'), area('comments')] };
const STATUS = pick('status', 'delivery_status', true);
const PROGRESS: SingleField = { name: 'progress_pct', kind: 'percent' };

/**
 * The fields of each "add" form: those of the template sheet for that record, less the ID (the
 * system gives it), the parent (chosen at the top of the form), and the columns that point at
 * other records by ID (evidence, depends on), which stay with the workbook.
 */
export const ADD_SECTIONS: Record<Addable, readonly SingleSection[]> = {
  workstream: [
    { key: 'single.section_what', fields: [text('name', true), pick('workstream_type', 'workstream_type', true)] },
    OWNER,
    { key: 'single.section_plan', fields: [STATUS, PROGRESS, date('start_date'), date('due_date')] },
    NEXT,
  ],
  deliverable: [
    { key: 'single.section_what', fields: [text('name', true), area('description'), pick('instrument_type', 'instrument_type')] },
    OWNER,
    { key: 'single.section_plan', fields: [STATUS, PROGRESS, date('start_date'), date('due_date'), date('forecast_date'), date('actual_date')] },
    NEXT,
    { key: 'card.section_evidence', fields: [area('acceptance_criteria'), pick('evidence_confidence', 'confidence')] },
  ],
  activity: [
    { key: 'single.section_what', fields: [text('name', true)] },
    OWNER,
    { key: 'single.section_plan', fields: [STATUS, PROGRESS, date('start_date'), date('due_date'), date('forecast_date'), date('actual_date')] },
    NEXT,
  ],
  milestone: [
    { key: 'single.section_what', fields: [text('name', true), pick('milestone_type', 'milestone_type'), pick('pathway_stage', 'pathway_stage'), { name: 'is_decision_gate', kind: 'yes_no' }] },
    OWNER,
    { key: 'single.section_plan', fields: [STATUS, date('planned_date'), date('forecast_date'), date('actual_date')] },
    NEXT,
    { key: 'card.section_evidence', fields: [area('acceptance_criteria'), pick('evidence_confidence', 'confidence')] },
  ],
};

/**
 * What the update card gains (decision 154): the fields of each record's template sheet that the
 * card could not set. Each is an ordinary field of the record, sent only when it changes.
 */
export const DETAIL_FIELDS: Record<Addable, readonly SingleField[]> = {
  workstream: [text('name', true), pick('workstream_type', 'workstream_type', true), date('start_date')],
  deliverable: [text('name', true), area('description'), date('start_date')],
  activity: [text('name', true), date('start_date')],
  milestone: [text('name', true), pick('milestone_type', 'milestone_type'), pick('pathway_stage', 'pathway_stage'), { name: 'is_decision_gate', kind: 'yes_no' }],
};

/** The fields a form shows this person, in order. */
export function fieldsOf(sections: readonly SingleSection[], canAssignOwner: boolean): SingleField[] {
  return sections.flatMap((s) => s.fields).filter((f) => canAssignOwner || !f.assignOnly);
}

/** A form value as stored: blank is null; progress is a whole number when it is one; yes and no are true and false. */
export function singleValue(def: Pick<SingleField, 'kind'>, raw: unknown): unknown {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value === '') return null;
  if (def.kind === 'percent' && /^-?\d+$/.test(value)) return Number(value);
  if (def.kind === 'yes_no' && (value === 'true' || value === 'false')) return value === 'true';
  return value;
}

type Read = (name: string) => unknown;

export function readSingle(fields: readonly SingleField[], read: Read): Record<string, unknown> {
  return Object.fromEntries(fields.map((def) => [def.name, singleValue(def, read(def.name))]));
}

const blank = (v: unknown) => v === null || v === undefined || v === '';
const same = (a: unknown, b: unknown) => (blank(a) && blank(b)) || String(a) === String(b);

/**
 * The change to a stored record: only the fields that differ from what is stored, with the
 * version the form was opened at (W10). A required field left blank is not a change: the record
 * keeps what it has.
 */
export function singleUpdateRow(entity: string, id: string, stored: Record<string, unknown>, values: Record<string, unknown>, fields: readonly SingleField[], version: string): GateRow {
  const changed: Record<string, unknown> = {};
  for (const def of fields) {
    if (!(def.name in values)) continue;
    const value = values[def.name];
    if (def.required && blank(value)) continue;
    if (!same(value, stored[def.name])) changed[def.name] = value;
  }
  return { entity, op: 'update', id, fields: changed, base_updated_at: version };
}

/** Where a new record may go: the form's choice (`value`), its reform, and the words shown. */
export type Parent = { value: string; reform: string; label: string };

/** The form value for a parent: "reform:RA1", "workstream:WS-RA1-01", "deliverable:DL-RA1-001". */
export const parentValue = (type: 'reform' | 'workstream' | 'deliverable', id: string) => `${type}:${id}`;

/** The kind of record each new record sits under. A milestone sits under a reform or one of its instruments. */
export const PARENT_TYPES: Record<Addable, readonly ('reform' | 'workstream' | 'deliverable')[]> = {
  workstream: ['reform'],
  deliverable: ['workstream'],
  activity: ['deliverable'],
  milestone: ['deliverable', 'reform'],
};

/**
 * The fields that place a new record under the parent chosen, or null when the choice is not one
 * of those offered to this person (the database checks again: rule B11).
 */
export function parentFields(entity: Addable, chosen: unknown, parents: readonly Parent[]): Record<string, unknown> | null {
  const parent = parents.find((p) => p.value === chosen);
  if (!parent) return null;
  const [type, id] = parent.value.split(':') as [string, string];
  if (!(PARENT_TYPES[entity] as readonly string[]).includes(type)) return null;
  if (entity === 'workstream') return { reform_id: id };
  if (entity === 'deliverable') return { workstream_id: id };
  if (entity === 'activity') return { deliverable_id: id };
  // A milestone of a reform names the reform, and its instrument when it has one.
  return type === 'deliverable' ? { scope: 'reform', reform_id: parent.reform, deliverable_id: id } : { scope: 'reform', reform_id: id };
}

/** A new record under its parent. The system gives the ID when the change is approved. */
export function singleCreateRow(entity: Addable, placed: Record<string, unknown>, values: Record<string, unknown>): GateRow {
  const fields = Object.fromEntries(Object.entries(values).filter(([, v]) => !blank(v)));
  return { entity, op: 'create', fields: { ...placed, ...fields } };
}

/** What the browser needs to build the same row as the server, for live hints. */
export type SingleConfig =
  | { op: 'update'; entity: string; id: string; fields: SingleField[] }
  | { op: 'create'; entity: Addable; fields: SingleField[]; parents: Parent[] };

export function singleRowFromForm(config: SingleConfig, read: Read, stored: Record<string, unknown>, version: string): GateRow {
  const values = readSingle(config.fields, read);
  if (config.op === 'update') return singleUpdateRow(config.entity, config.id, stored, values, config.fields, version);
  return singleCreateRow(config.entity, parentFields(config.entity, read('parent'), config.parents) ?? {}, values);
}
