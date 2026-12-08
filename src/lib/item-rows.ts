// Building submission rows from the update card. No server code, so the browser uses the same
// functions for its live hints as the server uses to save.
import { ENTITY_SPECS } from './gate/entities';
import type { GateRow } from './gate/types';
import { DETAIL_FIELDS } from './single-record';

export const DELIVERY_ENTITIES = {
  workstream: { table: 'workstreams' },
  deliverable: { table: 'deliverables' },
  activity: { table: 'activities' },
  milestone: { table: 'milestones' },
} as const;
export type DeliveryEntity = keyof typeof DELIVERY_ENTITIES;

export function isDeliveryEntity(value: unknown): value is DeliveryEntity {
  return typeof value === 'string' && value in DELIVERY_ENTITIES;
}

/** The planned date of an item: planned_date for milestones, due_date for the rest (decision 107). */
export function plannedField(entity: DeliveryEntity): 'planned_date' | 'due_date' {
  return entity === 'milestone' ? 'planned_date' : 'due_date';
}

/** Fields on the update card, in order. The record's own details (its name, its type, its start
 * date: every field of its template sheet the card could not set before, decision 154); the kind
 * of instrument (deliverables) and the institutional owner for anyone who may send an update
 * (decision 143); the named person only for reform leads and admins (decision 23); a new planned
 * date with its reason and impact for anyone who may send an update (decision 107). */
export function cardFields(entity: DeliveryEntity, canAssignOwner: boolean): string[] {
  const spec = ENTITY_SPECS[entity]!;
  const fields = ['status', 'progress_pct', 'forecast_date', 'actual_date', plannedField(entity), 'date_change_reason', 'date_change_impact', 'next_action', 'blocker', 'comments', 'acceptance_criteria', 'evidence_confidence'];
  const details = detailFields(entity);
  // The details go last, so the card's fields stay in the order they had.
  return [...(canAssignOwner ? ['owner_person_id'] : []), ...['owner_institution', 'instrument_type', ...fields].filter((f) => spec.writable.includes(f) && !details.includes(f)), ...details];
}

/** The detail fields of the card, by name (decision 154). */
export function detailFields(entity: DeliveryEntity): string[] {
  return DETAIL_FIELDS[entity].map((f) => f.name);
}

/** Fields the record cannot be stored without: a blank one is not sent as a change. */
function requiredFields(entity: DeliveryEntity): string[] {
  return DETAIL_FIELDS[entity].filter((f) => f.required).map((f) => f.name);
}

/** A form value as it should be stored: blank is null; progress is a number when it is one. */
export function formValue(field: string, raw: FormDataEntryValue | null): unknown {
  if (raw === null || typeof raw !== 'string') return null;
  const value = raw.trim();
  if (value === '') return null;
  if (field === 'progress_pct' && /^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  // Yes or no, as the select sends it.
  if (field === 'is_decision_gate' && (value === 'true' || value === 'false')) return value === 'true';
  return value;
}

function sameValue(a: unknown, b: unknown): boolean {
  if ((a === null || a === undefined || a === '') && (b === null || b === undefined || b === '')) return true;
  return String(a) === String(b);
}

/**
 * The update row: only the fields that changed (docs/04: send only changed fields). A "nothing
 * changed" confirmation is an update with no fields; approval then refreshes last_confirmed_at.
 */
export function buildUpdateRow(
  item: { entity: DeliveryEntity; id: string; record: Record<string, unknown>; version: string },
  values: Record<string, unknown>,
  allowedFields: readonly string[],
): GateRow {
  const fields: Record<string, unknown> = {};
  const required = requiredFields(item.entity);
  for (const field of allowedFields) {
    if (!(field in values)) continue;
    // A name or a type left blank is not a change: the record keeps what it has.
    if (required.includes(field) && (values[field] === null || values[field] === '')) continue;
    // The reason and impact belong to this change, not to the record (decision 107): send them
    // whenever they are filled, even if the same words were given for an earlier change. Left
    // blank they say nothing, so they are not sent: the card always shows them empty, and a blank
    // must not read as "remove the reason given last time".
    if (field === 'date_change_reason' || field === 'date_change_impact') {
      if (values[field] !== null && values[field] !== undefined && values[field] !== '') fields[field] = values[field];
      continue;
    }
    if (!sameValue(values[field], item.record[field])) fields[field] = values[field];
  }
  return { entity: item.entity, op: 'update', id: item.id, fields, base_updated_at: item.version };
}

/** An evidence row for a checked upload, linked to the item (B09, B16). */
/** A file attached to an item in a change already sent, with the details given for it. */
export type AttachedFile = { uploadId: string; title: string; evidenceType: string; evidenceDate: string; source: string };

/**
 * The files a sent change attaches to this item as evidence, so the card can show them again: in
 * a change still waiting for approval, or in an attempt the checks refused.
 */
export function attachedFiles(rows: readonly GateRow[], item: { entity: string; id: string }): AttachedFile[] {
  const text = (v: unknown) => (typeof v === 'string' ? v : '');
  return rows
    .filter(
      (r) =>
        r.op === 'create' &&
        r.entity === 'evidence_item' &&
        typeof r.upload_id === 'string' &&
        (r.links ?? []).some((l) => l.object_type === item.entity && l.object_id === item.id),
    )
    .map((r) => ({
      uploadId: r.upload_id!,
      title: text(r.fields?.['title']),
      evidenceType: text(r.fields?.['evidence_type']) || 'other',
      evidenceDate: text(r.fields?.['evidence_date']),
      source: text(r.fields?.['source_institution']),
    }));
}

/**
 * The evidence row for a file attached to an item. `upload` is null for the hints shown before
 * sending: the browser does not know where the file was stored, only the details typed for it.
 * Those details are what the scored checks read (Q08, Q19), so the score the card shows while
 * typing is the score the server gives the same content.
 */
export function evidenceRow(
  upload: { upload_id: string; file_name: string; file_path: string; file_sha256: string; file_mime: string; file_bytes: number } | null,
  details: { title: string; evidenceType: string; evidenceDate: string | null; sourceInstitution: string | null },
  item: { entity: string; id: string },
): GateRow {
  return {
    entity: 'evidence_item',
    op: 'create',
    fields: {
      title: details.title,
      evidence_type: details.evidenceType,
      evidence_date: details.evidenceDate,
      source_institution: details.sourceInstitution,
      access_level: 'restricted',
      ...(upload ? { file_path: upload.file_path, file_sha256: upload.file_sha256, file_mime: upload.file_mime, file_bytes: Number(upload.file_bytes) } : {}),
    },
    links: [{ object_type: item.entity, object_id: item.id }],
    ...(upload ? { upload_id: upload.upload_id } : {}),
  };
}
