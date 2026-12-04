// Blocking rules B01 to B20. One failure rejects the submission, whatever the score.
import { dateOf, isIsoDate } from '../dates';
import { entityOfId, textFields } from '../entities';
import {
  checked,
  exists,
  failIf,
  hasEvidence,
  institutionOf,
  isActive,
  isBlank,
  NA,
  numberOf,
  PASS,
  status,
  text,
  UNKNOWN,
  type CheckEnv,
  type CheckRow,
  type Failure,
  type RowCheck,
} from './common';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_MIN = '2026-01-01';
const DATE_MAX = '2031-12-31';
const TEXT_MAX = 2000;
const HTML_OR_SCRIPT = /<\s*\/?\s*[a-z!?][^>]*>|javascript\s*:/i;
const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
const EVIDENCE_TYPES: Record<string, readonly string[]> = {
  pdf: ['application/pdf'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
};

/** Every (field, id) reference a row makes, for B03. */
function references(row: CheckRow, idPatterns: Record<string, string>): { field: string; type: string | null; id: string }[] {
  const found: { field: string; type: string | null; id: string }[] = [];
  for (const [field, type] of Object.entries(row.spec.references)) {
    const value = text(row.fields[field]);
    if (value !== null) found.push({ field, type, id: value });
  }
  if (row.entity === 'action') {
    const sourceType = text(row.merged['source_type']);
    const sourceId = text(row.fields['source_id']);
    if (sourceId !== null && (sourceType === 'decision' || sourceType === 'risk' || sourceType === 'adaptation')) {
      found.push({ field: 'source_id', type: sourceType, id: sourceId });
    }
  }
  for (const link of row.row.links ?? []) found.push({ field: 'links', type: link.object_type, id: link.object_id });
  for (const id of row.row.evidence_ids ?? []) found.push({ field: 'evidence_ids', type: 'evidence_item', id });
  for (const id of row.row.depends_on ?? []) found.push({ field: 'depends_on', type: entityOfId(id, idPatterns), id });
  if (row.row.on_behalf_of_person_id) found.push({ field: 'on_behalf_of_person_id', type: 'person', id: row.row.on_behalf_of_person_id });
  return found;
}

export const BLOCKING: Record<string, RowCheck> = {
  B01(row, env) {
    const field = row.spec.idField;
    if (row.id === null) {
      const allowed = row.op === 'create' && row.spec.generatesId && (env.route === 'web_form' || row.spec.idPattern === null);
      return failIf(!allowed, { field, value: '', vars: { example: row.spec.example } });
    }
    const pattern = row.spec.idPattern === null ? UUID : new RegExp(env.ruleSet.idPatterns[row.spec.idPattern] ?? '^$');
    return failIf(!pattern.test(row.id), { field, value: row.id, vars: { example: row.spec.example } });
  },

  B02(row, env) {
    if (row.id === null) return NA;
    const first = env.rows.find((other) => other.entity === row.entity && other.id === row.id);
    return failIf(first !== undefined && first.index !== row.index, { field: row.spec.idField, value: row.id });
  },

  B03(row, env) {
    const failures: Failure[] = [];
    let unknown = false;
    if (row.op === 'update' && row.id !== null) {
      const found = exists(env, row.entity, row.id);
      if (found === undefined) unknown = true;
      else if (!found) failures.push({ field: row.spec.idField, value: row.id });
    }
    for (const ref of references(row, env.ruleSet.idPatterns)) {
      if (ref.type === null) {
        failures.push({ field: ref.field, value: ref.id });
        continue;
      }
      const found = exists(env, ref.type, ref.id);
      if (found === undefined) unknown = true;
      else if (!found) failures.push({ field: ref.field, value: ref.id });
    }
    if (failures.length === 0 && unknown) return UNKNOWN;
    return checked(failures);
  },

  B04(row, env) {
    const failures: Failure[] = [];
    for (const [field, listName] of Object.entries(row.spec.controlled)) {
      const value = text(row.fields[field]);
      const list = env.context.lists[listName];
      if (value === null || list === undefined) continue;
      if (!list.includes(value)) failures.push({ field, value, vars: { allowed: list.join(', ') } });
    }
    // Yes/no fields come from the template's yes_no list; the upload reads yes/no as true/false.
    for (const field of row.spec.booleans) {
      const value = row.fields[field];
      if (value === undefined || value === null || typeof value === 'boolean') continue;
      failures.push({ field, value, vars: { allowed: 'yes, no' } });
    }
    return checked(failures);
  },

  B05(row) {
    const failures: Failure[] = [];
    for (const field of row.spec.dates) {
      const value = row.fields[field];
      if (isBlank(value)) continue;
      const date = field === 'completed_at' ? dateOf(value) : isIsoDate(value) ? value : null;
      if (date === null || date < DATE_MIN || date > DATE_MAX) failures.push({ field, value });
    }
    return checked(failures);
  },

  B06(row) {
    const { startField, dueField } = row.spec;
    if (startField === null || dueField === null || startField === dueField) return NA;
    const start = row.merged[startField];
    const due = row.merged[dueField];
    if (!isIsoDate(start) || !isIsoDate(due)) return NA;
    return failIf(start > due, { field: startField, value: start });
  },

  B07(row, env) {
    const field = row.spec.actualField;
    if (field === null) return NA;
    const actual = row.merged[field];
    if (!isIsoDate(actual)) return NA;
    return failIf(actual > env.context.today, { field, value: actual });
  },

  // Rule set 1.4.0 (decision 147): the owner of an open item is an institution or a named person.
  // The institution may be the item's own or the one it takes from its instrument or workstream.
  // Risks and actions carry no institution in a submission, so they still need a named person.
  B08(row, env, rule) {
    const field = row.spec.ownerField;
    if (field === null || !isActive(row)) return NA;
    if (!isBlank(row.merged[field])) return PASS;
    if (rule.params.owner !== 'institution_or_person' || !row.spec.writable.includes('owner_institution')) return checked([{ field }]);
    const institution = institutionOf(row, env);
    if (institution === undefined) return UNKNOWN;
    return failIf(institution === null, { field: 'owner_institution' });
  },

  // Rule set 1.6.1: the message says which is missing, the evidence, the date, or both.
  B09(row, env) {
    if (status(row) !== 'complete') return NA;
    const evidence = hasEvidence(row, env);
    if (evidence === undefined) return UNKNOWN;
    const dateField = row.spec.actualField;
    const dated = dateField !== null && !isBlank(row.merged[dateField]);
    const variant = evidence ? 'no_date' : dated ? 'no_evidence' : null;
    return failIf(!evidence || !dated, { field: evidence ? dateField : 'evidence', ...(variant ? { variant } : {}) });
  },

  B10(row) {
    const failures: Failure[] = [];
    for (const [field, rule] of Object.entries(row.spec.numbers)) {
      const value = row.fields[field];
      if (isBlank(value)) continue;
      const n = numberOf(value);
      // A whole number typed as "50.0" (every CSV cell is text) is a whole number to JavaScript
      // but not to the database, which would refuse it at approval: it must be written whole.
      const wholeText = typeof value !== 'string' || /^-?\d+$/.test(value.trim());
      const bad = n === null || (rule.integer && (!Number.isInteger(n) || !wholeText)) || n < rule.min || (rule.max !== null && n > rule.max);
      if (bad) failures.push({ field, value, vars: { min: rule.min, max: rule.max ?? '∞' } });
    }
    return checked(failures);
  },

  B11(row, env) {
    const allowed = env.context.rowScope?.[row.index];
    if (allowed === undefined) return UNKNOWN;
    const reforms = env.context.rowReforms?.[row.index] ?? [];
    return failIf(!allowed, { field: 'reform_id', value: reforms.length > 0 ? reforms.join(', ') : row.id ?? row.entity });
  },

  B12(row, env) {
    const period = row.merged['period_end'];
    if (!isIsoDate(period)) return NA;
    if (env.context.lockedPeriods === undefined) return UNKNOWN;
    return failIf(env.context.lockedPeriods.includes(period), { field: 'period_end', value: period });
  },

  B13(row) {
    if (status(row) !== 'not_started') return NA;
    const field = row.spec.actualField ?? 'actual_date';
    return failIf(!isBlank(row.merged[field]), { field, value: row.merged[field] });
  },

  B14(row, _env, rule) {
    const failures: Failure[] = [];
    for (const field of textFields(row.spec)) {
      const value = row.fields[field];
      if (typeof value !== 'string') continue;
      // Rule set 1.4.0: a field may have a shorter limit (an institution's name: 200 characters).
      const max = rule.params.max_length?.[field] ?? TEXT_MAX;
      if (value.length > max || HTML_OR_SCRIPT.test(value)) failures.push({ field, value: value.slice(0, 80) });
    }
    return checked(failures);
  },

  B15(row, env) {
    const path = text(row.merged['file_path']);
    const sha = text(row.merged['file_sha256']);
    if (path === null && sha === null) return NA;
    const extension = path?.split('.').pop()?.toLowerCase() ?? '';
    const mime = text(row.merged['file_mime']);
    const typeOk = extension in EVIDENCE_TYPES && (mime === null || (EVIDENCE_TYPES[extension] ?? []).includes(mime));
    const bytes = numberOf(row.merged['file_bytes']);
    const sizeOk = bytes !== null && bytes <= EVIDENCE_MAX_BYTES;
    if (!typeOk || !sizeOk) return checked([{ field: 'file', value: path, vars: { existing: '' } }]);
    if (sha === null) return PASS;
    // The same file twice in one update: the second copy could never be stored (one file, one record).
    const earlier = env.rows.find((other) => other.index < row.index && other.entity === 'evidence_item' && text(other.merged['file_sha256']) === sha);
    if (earlier) return checked([{ field: 'file', value: path, vars: { existing: earlier.id ?? '' } }]);
    if (env.context.evidenceFiles === undefined) return UNKNOWN;
    const existing = env.context.evidenceFiles[sha];
    return failIf(existing !== undefined && existing !== row.id, { field: 'file', value: path, vars: { existing } });
  },

  B16(row, env) {
    if ((row.row.links ?? []).length > 0) return PASS;
    if (row.op === 'create' || row.id === null) return checked([{ field: 'links' }]);
    if (env.context.evidenceWithLinks === undefined) return UNKNOWN;
    return failIf(!env.context.evidenceWithLinks.includes(row.id), { field: 'links' });
  },

  // Decision 107: a new planned (or due) date needs a reason. The update card sends
  // date_change_reason; a bulk upload row may give it in comments instead.
  B17(row, env) {
    if (row.op !== 'update' || row.id === null) return NA;
    const dateField = row.entity === 'milestone' ? 'planned_date' : 'due_date';
    if (!(dateField in row.fields)) return NA;
    const stored = env.context.stored?.[`${row.entity}:${row.id}`];
    if (stored === undefined) return UNKNOWN;
    if (String(row.fields[dateField] ?? '') === String(stored[dateField] ?? '')) return NA;
    const reason = row.fields['date_change_reason'] ?? (env.route === 'bulk_upload' ? row.fields['comments'] : undefined);
    return failIf(isBlank(reason), { field: 'date_change_reason' });
  },

  // Decision 191: the stages of a reform are taken in order. A stage starts or finishes only when
  // every stage before it is complete. Rows earlier in the same update count as they will be once
  // applied (the database applies them in order and checks again, migration 0052), and a stage
  // before it with no record at all is not complete.
  B18(row, env) {
    const move = stageMove(row, env);
    if (move === null) return NA;
    const { stageOrder, stages } = env.context;
    if (stageOrder === undefined || stages === undefined) return UNKNOWN;
    const reformId = text(row.merged['reform_id']);
    const position = stageOrder.indexOf(text(row.merged['stage']) ?? '') + 1;
    if (reformId === null || position === 0) return NA;
    const statusAt = new Map<number, string>();
    for (const s of Object.values(stages)) if (s.reformId === reformId) statusAt.set(s.position, s.status);
    for (const other of env.rows) {
      if (other.index >= row.index || other.entity !== 'reform_stage' || text(other.merged['reform_id']) !== reformId) continue;
      const at = stageOrder.indexOf(text(other.merged['stage']) ?? '') + 1;
      if (at > 0) statusAt.set(at, text(other.merged['status']) ?? 'not_started');
    }
    const open = Array.from({ length: position - 1 }, (_, i) => i + 1).filter((at) => statusAt.get(at) !== 'complete');
    return failIf(open.length > 0, { field: 'status', value: move, vars: { stage: position, stages: open.join(', ') } });
  },

  // Decision 191: a stage is marked complete only when its gate checklist (decision 109) is met.
  // The next stage's responsible person may be named by a row of the same update.
  B19(row, env) {
    if (stageMove(row, env) !== 'complete') return NA;
    const { stageOrder, stages } = env.context;
    if (stageOrder === undefined || stages === undefined) return UNKNOWN;
    const position = stageOrder.indexOf(text(row.merged['stage']) ?? '') + 1;
    const facts = row.id === null ? undefined : stages[row.id];
    // A stage record created already complete has nothing linked to it yet, so its checklist is open.
    const nextNamed = facts !== undefined && (facts.nextNamed || namedInUpdate(facts.next, env));
    const met = facts !== undefined && facts.evidence && facts.risks && facts.owners && facts.go && nextNamed;
    return failIf(!met, { field: 'status', value: 'complete', vars: { stage: position > 0 ? position : (row.id ?? '') } });
  },

  // Decision 205: a pre-filled template locks the cells that say which item a row is (decision
  // 203), but Excel's lock can be lifted outside Excel. A row of an item listed in the file must
  // keep those cells as the file's hidden copy of the row has them (its Baseline sheet). New rows
  // and the blank template have no such copy and are not checked.
  B20(row, _env, rule) {
    const baseline = row.row.baseline;
    const typed = row.row.source;
    const columns = rule.params.locked_columns?.[row.entity];
    if (row.op !== 'update' || baseline === undefined || typed === undefined || columns === undefined) return NA;
    const changed = columns.filter((column) => cellText(typed[column]) !== cellText(baseline.cells[column]));
    return checked(changed.map((column) => ({ field: column, value: typed[column] ?? null })));
  },
};

/** A template cell as text, for comparing it with the row as downloaded. */
function cellText(value: unknown): string {
  return value === null || value === undefined ? '' : String(value).trim();
}

/** The status a stage row moves into, when it starts or finishes the stage; null otherwise. */
function stageMove(row: CheckRow, env: CheckEnv): 'in_progress' | 'complete' | null {
  if (row.entity !== 'reform_stage' || env.context.mode === 'stored' || !('status' in row.fields)) return null;
  const next = text(row.fields['status']);
  if (next !== 'in_progress' && next !== 'complete') return null;
  const before = row.op === 'update' && row.id !== null ? text(env.context.stored?.[`reform_stage:${row.id}`]?.['status']) : null;
  return before === next ? null : next;
}

/** A row of the same update names the responsible person of this stage record. */
function namedInUpdate(stageRecordId: string | null, env: CheckEnv): boolean {
  return stageRecordId !== null && env.rows.some((other) => other.entity === 'reform_stage' && other.id === stageRecordId && !isBlank(other.fields['responsible_person_id']));
}
