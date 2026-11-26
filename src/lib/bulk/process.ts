// Bulk upload on the server (spec 01 section 5.2): keep the original file for audit, read it,
// turn its rows into one submission, run the gate (file rules included), and let the person fix
// cells in the preview, each fix being a new attempt.
import { createHash } from 'node:crypto';
import type pg from 'pg';
import { approverCandidatesForRows } from '../approvers';
import { notifyEnteredFor, runGateForSubmission } from '../gate-server/run';
import type { Finding, GateResult, GateRow, WorkbookInfo } from '../gate/types';
import { isIsoDate } from '../gate/dates';
import { RULE_SET_V1 } from '../gate/rules';
import { TEMPLATE_SHEETS } from '../gate/template';
import { ENTITY_TABLES } from '../entity-tables';
import { storage } from '../platform/s3-storage';
import { asUser, inServerTransaction } from '../server-db';
import { columnForField, mapRow, mapSheets, SHEETS, type Lookups, type MapOptions, type Stored } from './map';
import { readUpload, type Cell, type SourceRow } from './read';
import { BULK_ROLES } from './roles';

type User = NonNullable<App.Locals['user']>;

export { BULK_ROLES } from './roles';
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // F02 reports anything over 5 MB; the server refuses to keep more than 10 MB
const TABLES = ENTITY_TABLES;

/** Column letter of a template column on a sheet (A, B, ... AA). */
export function columnLetter(sheetName: string, column: string): string | null {
  // A column keeps its letter in every version of the template: columns are only added at the end.
  const index = TEMPLATE_SHEETS[sheetName]?.indexOf(column) ?? -1;
  if (index < 0) return null;
  let n = index + 1;
  let letters = '';
  while (n > 0) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

/** The columns each sheet of an uploaded file has, as the file rules read them. */
export function fileColumns(workbook: Pick<WorkbookInfo, 'sheets'> | null | undefined): Record<string, string[]> {
  return Object.fromEntries((workbook?.sheets ?? []).map((sheet) => [sheet.name, sheet.headers]));
}

/** The spreadsheet cell a finding points at, e.g. "L14", when it is about one column of the file. */
export function cellFor(finding: Pick<Finding, 'sheet' | 'rowRef' | 'field'>, columns?: Record<string, string[]>): string | null {
  if (!finding.sheet || finding.rowRef === null) return null;
  const column = columnForField(finding.sheet, finding.field, columns?.[finding.sheet]);
  const letter = column === null ? null : columnLetter(finding.sheet, column);
  return letter === null ? null : `${letter}${finding.rowRef}`;
}

/** Live data the mapping needs, read as the uploader through row-level security. */
function loadLookups(user: User, sheets: Record<string, SourceRow[]>): Promise<Lookups> {
  return asUser(user.claims, (db) => loadLookupsWith(db, sheets));
}

/** The same, on a connection already acting as the uploader. */
export async function loadLookupsWith(db: Pick<pg.ClientBase, 'query'>, sheets: Record<string, SourceRow[]>): Promise<Lookups> {
  const ids: Record<string, string[]> = {};
  const emails = new Set<string>();
  const valueKeys: { code: string; reform: string; period: string }[] = [];
  for (const [sheetName, rows] of Object.entries(sheets)) {
    const sheet = SHEETS[sheetName];
    if (!sheet) continue;
    for (const { cells } of rows) {
      if (sheet.idColumn && typeof cells[sheet.idColumn] === 'string') (ids[sheet.entity] ??= []).push(String(cells[sheet.idColumn]).trim());
      for (const [column, map] of Object.entries(sheet.columns)) {
        const isPerson = 'person' in map || ('ignore' in map && map.ignore === 'reported_by');
        if (isPerson && cells[column] != null) emails.add(String(cells[column]).trim().toLowerCase());
      }
      const period = cells['period_end'];
      if (sheet.entity === 'indicator_value' && cells['indicator_code'] != null && isIsoDate(period)) {
        valueKeys.push({ code: String(cells['indicator_code']).trim(), reform: String(cells['reform_id'] ?? '').trim(), period });
      }
    }
  }
  const people = await db.query<{ person_id: string; email: string }>('select person_id, lower(email) as email from people where lower(email) = any ($1)', [[...emails]]);
  const stored = new Map<string, Stored>();
  for (const [entity, list] of Object.entries(ids)) {
    const table = TABLES[entity];
    if (!table || list.length === 0) continue;
    const { rows } = await db.query<{ id: string; record: Record<string, unknown>; version: string }>(
      `select t.${table.idField} as id, to_jsonb(t) as record, coalesce(t.updated_at::text, '') as version from ${table.table} t where t.${table.idField} = any ($1)`,
      [list],
    );
    for (const row of rows) stored.set(`${entity}:${row.id}`, { record: row.record, version: row.version });
  }
  const values = await db.query<{ k: string; value_id: string; record: Record<string, unknown> }>(
    `select x.code || '|' || x.reform || '|' || x.period as k, v.value_id, to_jsonb(v) as record
       from unnest($1::text[], $2::text[], $3::date[]) as x(code, reform, period)
       join indicator_values v on v.indicator_code = x.code and coalesce(v.reform_id, '') = x.reform
        and v.period_end = x.period and v.snapshot_type = $4`,
    [valueKeys.map((k) => k.code), valueKeys.map((k) => k.reform), valueKeys.map((k) => k.period), 'Monthly'],
  );
  const byKey = new Map(values.rows.map((r) => [r.k, r]));
  const personByEmail = new Map(people.rows.map((p) => [p.email, p.person_id]));
  return {
    idPatterns: RULE_SET_V1.idPatterns,
    personByEmail: (email) => personByEmail.get(email),
    stored: (entity, id) => stored.get(`${entity}:${id}`),
    indicatorValue: (code, reform, period) => {
      const found = byKey.get(`${code}|${reform ?? ''}|${period}`);
      // indicator_values has no updated_at; values are not version-checked.
      return found ? { id: found.value_id, record: found.record, version: '' } : undefined;
    },
  };
}

/** Only the Secretariat enters updates for someone else (decision 30), so only their uploads attribute rows. */
export function mapOptionsFor(user: Pick<User, 'role'>): MapOptions {
  return { reportedByPerRow: user.role === 'programme_admin' || user.role === 'super_admin' };
}

const gate = (user: User, submissionId: string, workbook?: Parameters<typeof runGateForSubmission>[1]['workbook']) =>
  inServerTransaction(async (db) => {
    const columns = fileColumns(workbook);
    const run = await runGateForSubmission(db, { submissionId, actingUserId: user.userId, cellFor: (finding) => cellFor(finding, workbook ? columns : undefined), ...(workbook ? { workbook } : {}) });
    if (run.result.outcome === 'pass') await notifyEnteredFor(db, submissionId);
    return run;
  });

/** Keeps the original file, reads it and sends it through the gate. Every attempt is logged, even an unreadable file. */
/** A cell as text, for comparing a pre-filled row with the row as downloaded. */
const asText = (value: unknown): string => (value === null || value === undefined ? '' : String(value).trim());

/**
 * A pre-filled row against the row as downloaded (decision 177). Only fields whose cells differ
 * from what was downloaded stay: a value someone else changed since the download is not sent
 * back. The row carries the downloaded version, so approval refuses it if the item has changed
 * since (rule W10). A row with no baseline (a new row, or the blank template) is left as it is.
 */
export function againstBaseline(row: GateRow, baseline: GateRow['baseline'] | undefined): GateRow {
  if (!baseline || row.op !== 'update') return row;
  const sheet = row.ref?.sheet ? SHEETS[row.ref.sheet] : undefined;
  if (!sheet) return row;
  const edited = Object.keys(sheet.columns).filter((column) => asText(row.source?.[column]) !== asText(baseline.cells[column]));
  const keepFields = new Set<string>();
  let keepLinks = false;
  const keepLists = new Set<string>();
  for (const column of edited) {
    const map = sheet.columns[column]!;
    if ('field' in map) keepFields.add(map.field);
    else if ('person' in map) keepFields.add(map.person);
    else if ('yesNo' in map) keepFields.add(map.yesNo);
    else if ('links' in map) keepLinks = true;
    else if ('list' in map) keepLists.add(map.list);
  }
  const next: GateRow = {
    ...row,
    fields: Object.fromEntries(Object.entries(row.fields ?? {}).filter(([field]) => keepFields.has(field))),
    baseline,
    ...(baseline.version ? { base_updated_at: baseline.version } : {}),
  };
  if (!keepLinks) delete next.links;
  if (!keepLists.has('evidence_ids')) delete next.evidence_ids;
  if (!keepLists.has('depends_on')) delete next.depends_on;
  return next;
}

/** An update that changes nothing: no field, link, evidence or dependency (decision 177). */
export function unchangedRow(row: GateRow): boolean {
  return (
    row.op === 'update' &&
    Object.keys(row.fields ?? {}).length === 0 &&
    (row.links ?? []).length === 0 &&
    (row.evidence_ids ?? []).length === 0 &&
    (row.depends_on ?? []).length === 0
  );
}

/** The chosen person cannot approve every row in the file (decision 181). */
export type BulkApproverProblem = 'approver_not_allowed';

/** True when this person may approve every one of these rows, and reported none of them (they are on the "Send to" list for them). */
async function mayApproveAll(user: User, rows: GateRow[], approverId: string): Promise<boolean> {
  return (await approverCandidatesForRows(user, rows)).some((c) => c.userId === approverId);
}

/**
 * Reads, saves and checks an uploaded workbook. `approverChoice` is the person picked under
 * "Send to" (decision 181), or null for anyone who may approve it. When the chosen person cannot
 * approve every row in the file, the upload is saved but not checked or sent: its page asks for
 * someone who can, so the file need not be chosen again.
 */
export async function processUpload(
  user: User,
  file: { bytes: Uint8Array; fileName: string },
  previousSubmissionId: string | null = null,
  approverChoice: string | null = null,
): Promise<{ submissionId: string; result: GateResult | null; approverProblem: BulkApproverProblem | null }> {
  const sha256 = createHash('sha256').update(file.bytes).digest('hex');
  const ext = (file.fileName.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
  const key = `uploads/${new Date().getUTCFullYear()}/${sha256}.${ext}`;
  if (!(await storage.exists(key))) await storage.put(key, file.bytes, 'application/octet-stream');

  const read = readUpload(file.bytes, file.fileName, sha256);
  const lookups = await loadLookups(user, read.sheets);
  const mapped = mapSheets(read.sheets, lookups, mapOptionsFor(user));
  // In a pre-filled template (decision 177) each row is compared with the row as downloaded, not
  // with the database as it is by now, and carries the version it was downloaded at; a row left
  // exactly as it was is not sent, so uploading the file to change one item neither confirms nor
  // undoes anything else. If nothing changed at all, the file has no data rows for rule F07.
  const rows = read.workbook.prefilled
    ? mapped.map((r) => againstBaseline(r, r.ref?.sheet && r.id ? read.baseline?.[`${r.ref.sheet}:${String(r.id).trim()}`] : undefined)).filter((r) => !unchangedRow(r))
    : mapped;
  if (read.workbook.prefilled && rows.length === 0) for (const sheet of read.workbook.sheets) sheet.dataRows = 0;
  // A file with no rows (or one nobody may approve) is checked as usual: the checks say what is wrong.
  const approverProblem: BulkApproverProblem | null =
    approverChoice !== null && rows.length > 0 && !(await mayApproveAll(user, rows, approverChoice)) ? 'approver_not_allowed' : null;
  const reportedBy = [...new Set(Object.values(read.sheets).flatMap((r) => r.map((s) => s.cells['reported_by_email'])).filter((v): v is string => typeof v === 'string').map((v) => v.trim().toLowerCase()))];

  const submissionId = await inServerTransaction(async (db) => {
    const allowed = await db.query(
      `select 1 from app_users where user_id = $1 and auth_user_id = $2 and is_active
         and app_role = any ($3) and (not mfa_required or $4 = 'aal2') for share`,
      [user.userId, user.claims.sub, BULK_ROLES, user.aal],
    );
    if (!allowed.rowCount) throw new Error('The account is not allowed to upload workbooks.');
    const batch = await db.query<{ batch_id: string }>(
      `insert into upload_batches (file_name, file_path, file_sha256, file_bytes, template_version, sheets_found, uploaded_by, reported_by_emails, workbook_info)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning batch_id`,
      [file.fileName.slice(0, 200), key, sha256, file.bytes.length, read.workbook.templateVersion, read.workbook.sheets.map((s) => s.name), user.userId, reportedBy, JSON.stringify(read.workbook)],
    );
    const created = await db.query<{ submission_id: string }>(
      `insert into submissions (route, batch_id, submitted_by, payload, previous_submission_id, assigned_approver)
       values ('bulk_upload', $1, $2, $3, $4, $5) returning submission_id`,
      [batch.rows[0]!.batch_id, user.userId, JSON.stringify({ rows }), previousSubmissionId, approverProblem ? null : approverChoice],
    );
    return created.rows[0]!.submission_id;
  });
  if (approverProblem) return { submissionId, result: null, approverProblem };
  const { result } = await gate(user, submissionId, read.workbook);
  return { submissionId, result, approverProblem: null };
}

/**
 * An upload saved without being sent, because the person chosen could not approve every row:
 * choose again (someone who can, or null for anyone who may approve it), then check and send it.
 * Returns null when the upload is not the person's own or not waiting for this choice.
 */
export async function chooseApproverAndSend(user: User, submissionId: string, approverChoice: string | null): Promise<'sent' | BulkApproverProblem | null> {
  const waiting = await asUser(user.claims, async (db) => {
    const { rows: found } = await db.query<{ payload: { rows: GateRow[] }; workbook_info: WorkbookInfo }>(
      `select s.payload, b.workbook_info
         from submissions s join upload_batches b on b.batch_id = s.batch_id and b.uploaded_by = s.submitted_by
        where s.submission_id = $1 and s.submitted_by = $2 and s.route = 'bulk_upload' and s.status = 'draft'
          and b.workbook_info is not null and not exists (select 1 from dq_runs r where r.submission_id = s.submission_id)`,
      [submissionId, user.userId],
    );
    return found[0] ?? null;
  });
  if (waiting === null) return null;
  if (approverChoice !== null && !(await mayApproveAll(user, waiting.payload.rows, approverChoice))) return 'approver_not_allowed';
  // On the server's own connection, as every change to a bulk upload's submission (migration 0033);
  // ownership and state were read as the uploader just above, and are checked again here.
  const updated = await inServerTransaction((db) =>
    db.query(
      `update submissions set assigned_approver = $1
        where submission_id = $2 and submitted_by = $3 and route = 'bulk_upload' and status = 'draft'`,
      [approverChoice, submissionId, user.userId],
    ),
  );
  if (!updated.rowCount) return null;
  await gate(user, submissionId, waiting.workbook_info);
  return 'sent';
}

export type CellEdit = { rowIndex: number; column: string; value: string };

/** Fixes made in the preview: change the cells, map the rows again, and run the gate as the next attempt. */
export async function applyPreviewEdits(user: User, submissionId: string, edits: CellEdit[]): Promise<GateResult | null> {
  const submission = await asUser(user.claims, async (db) => {
    const { rows: found } = await db.query<{ payload: { rows: GateRow[] }; workbook_info: WorkbookInfo; assigned_approver: string | null }>(
      `select s.payload, b.workbook_info, s.assigned_approver
         from submissions s join upload_batches b on b.batch_id = s.batch_id and b.uploaded_by = s.submitted_by
        where s.submission_id = $1 and s.submitted_by = $2 and s.route = 'bulk_upload'
          and s.status in ('draft', 'rejected_by_gate', 'returned') and b.workbook_info is not null
          and (select r.file_failures from dq_runs r where r.submission_id = s.submission_id order by r.attempt_no desc limit 1) = 0`,
      [submissionId, user.userId],
    );
    return found[0] ?? null;
  });
  if (submission === null) return null;
  const previousPayload = JSON.stringify(submission.payload);
  const { rows } = submission.payload;
  const touched = new Set<number>();
  for (const edit of edits) {
    const row = rows[edit.rowIndex];
    const sheet = row?.ref?.sheet;
    // Only a cell of a column the uploaded file has can be fixed here: a file in template 1.1.0
    // does not gain the columns of 1.2.0 in the preview.
    if (!row || !sheet || !SHEETS[sheet] || !(edit.column in SHEETS[sheet].columns) || !Object.hasOwn(row.source ?? {}, edit.column)) continue;
    const value: Cell = edit.value.trim() === '' ? null : edit.value;
    row.source = { ...(row.source ?? {}), [edit.column]: value };
    touched.add(edit.rowIndex);
  }
  if (touched.size > 0) {
    const sources: Record<string, SourceRow[]> = {};
    for (const i of touched) {
      const row = rows[i]!;
      (sources[row.ref!.sheet!] ??= []).push({ row: row.ref!.row!, cells: row.source ?? {} });
    }
    const lookups = await loadLookups(user, sources);
    for (const i of touched) {
      const row = rows[i]!;
      const mapped = mapRow(row.ref!.sheet!, { row: row.ref!.row!, cells: row.source ?? {} }, lookups, mapOptionsFor(user));
      if (mapped.base_updated_at === '') delete mapped.base_updated_at;
      // A pre-filled row keeps being compared with the row as downloaded (decision 177).
      rows[i] = againstBaseline(mapped, row.baseline);
    }
  }
  // The person chosen under "Send to" stays chosen while they may still approve every row; a fix
  // that moves a row to a reform they do not approve for sends the upload to anyone who may.
  const assigned =
    submission.assigned_approver !== null && touched.size > 0 && !(await mayApproveAll(user, rows, submission.assigned_approver)) ? null : submission.assigned_approver;
  // Saved on the server's own connection: the database lets nobody rewrite a bulk upload's rows
  // directly (migration 0033), so the only way in is this one, which re-maps the edited rows from
  // the checked file's cells. Ownership and state were read as the uploader just above, and are
  // checked again here.
  const updated = await inServerTransaction((db) =>
    db.query(
      `update submissions set payload = $1, status = 'draft', assigned_approver = $5 where submission_id = $2 and submitted_by = $3
        and route = 'bulk_upload' and status in ('draft', 'rejected_by_gate', 'returned') and payload = $4::jsonb`,
      [JSON.stringify({ rows }), submissionId, user.userId, previousPayload, assigned],
    ),
  );
  if (!updated.rowCount) return null;
  return (await gate(user, submissionId, submission.workbook_info)).result;
}
