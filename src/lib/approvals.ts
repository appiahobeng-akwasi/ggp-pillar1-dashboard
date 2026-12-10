// The approvals screen (spec 01 section 7): the queue, one submission side by side, and the
// approve and return actions. Every read runs as the approver; who may approve what is decided
// by the database (can_i_approve, approve_submission), never here.
import type pg from 'pg';
import { ENTITY_TABLES } from './entity-tables';
import { ENTITY_SPECS } from './gate/entities';
import type { GateRow } from './gate/types';
import { t, type Lang, type MessageKey } from '../i18n';
import { logError } from './errors';
import { asUser, inServerTransaction } from './server-db';

type User = NonNullable<App.Locals['user']>;

export type QueueItem = {
  submissionId: string;
  route: string;
  createdAt: string;
  submittedBy: string;
  onBehalfOf: string | null;
  entities: string[];
  reformIds: string[];
  rowCount: number;
  qualityScore: number | null;
  isConfirmation: boolean;
  fileName: string | null;
  /** The approver the sender picked, when set (decision 168). */
  assignedApproverName: string | null;
  /** True when a programme administrator is seeing an item sent to another approver (backup cover, decision 227). */
  isBackupCover: boolean;
  /**
   * The first item in the update, so the inbox can name it ("MS-008: Working group set up"). A
   * record added on screen has no ID until it is approved, so it is named by the name proposed.
   */
  first: { type: string; id: string | null; name: string | null } | null;
};

/** Service window before a waiting update is flagged overdue for review (decision 227). */
export const REVIEW_SLA_DAYS = 3;

export type ApprovalMetrics = {
  waitingCount: number;
  overdueCount: number;
  backupCoverCount: number;
  oldestDays: number;
  decidedCount: number;
  medianHours: number | null;
  p90Hours: number | null;
};

/** Linear-interpolated percentile on a non-empty ascending numeric array. */
export function percentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0]!;
  const pos = (sorted.length - 1) * p;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const weight = pos - lo;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * weight;
}

const DAY_MS = 86_400_000;

/**
 * Computes queue ageing, backup-cover count and 30-day review turnaround statistics (decision 227).
 */
export function computeApprovalMetrics(
  queue: readonly Pick<QueueItem, 'createdAt' | 'isBackupCover'>[],
  decidedHours: readonly number[],
  now = new Date(),
): ApprovalMetrics {
  let oldestDays = 0;
  let overdueCount = 0;
  let backupCoverCount = 0;
  for (const item of queue) {
    const ms = Date.parse(item.createdAt);
    const days = Number.isNaN(ms) ? 0 : Math.max(0, Math.floor((now.getTime() - ms) / DAY_MS));
    if (days > oldestDays) oldestDays = days;
    if (days >= REVIEW_SLA_DAYS) overdueCount += 1;
    if (item.isBackupCover) backupCoverCount += 1;
  }
  const clean = decidedHours.filter((h) => Number.isFinite(h) && h >= 0).sort((a, b) => a - b);
  return {
    waitingCount: queue.length,
    overdueCount,
    backupCoverCount,
    oldestDays,
    decidedCount: clean.length,
    medianHours: percentile(clean, 0.5),
    p90Hours: clean.length >= 5 ? percentile(clean, 0.9) : null,
  };
}

/** How the inbox names an update's first item: "MS-008: Working group set up", or the name alone for a new record. */
export function firstItemTitle(first: NonNullable<QueueItem['first']>): string {
  return [first.id, first.name].filter(Boolean).join(': ');
}

export async function loadQueueWithDb(db: pg.ClientBase): Promise<QueueItem[]> {
  const { rows } = await db.query<{
    submission_id: string;
    route: string;
    created_at: string;
    submitted_by_name: string;
    on_behalf_name: string | null;
    entities: string[];
    reform_ids: string[];
    row_count: number;
    quality_score: string | null;
    is_confirmation: boolean;
    file_name: string | null;
    assigned_approver_name: string | null;
    is_backup_cover: boolean;
    first_type: string | null;
    first_id: string | null;
    first_name: string | null;
  }>(
    `select a.*, a.created_at::text,
            user_display_name(s.assigned_approver) as assigned_approver_name,
            (s.assigned_approver is not null and s.assigned_approver <> (select (me()).user_id)) as is_backup_cover,
            r.entity as first_type, r.id as first_id,
            coalesce(f.name, rf.name_en, k.description, dc.summary, an.description, r.proposed_name) as first_name
       from approvable_submissions() a
       left join submissions s on s.submission_id = a.submission_id
       left join lateral (select e ->> 'entity' as entity, nullif(btrim(e ->> 'id'), '') as id,
                                 coalesce(e -> 'fields' ->> 'name', e -> 'fields' ->> 'description', e -> 'fields' ->> 'summary') as proposed_name
                            from jsonb_array_elements(s.payload -> 'rows') with ordinality as x(e, n)
                           where e ->> 'entity' in ('workstream', 'deliverable', 'activity', 'milestone', 'reform', 'risk', 'decision', 'action')
                           -- An item first, as before; a risk, a decision or an action only when the update has no item.
                           order by (e ->> 'entity' in ('risk', 'decision', 'action')), n limit 1) r on true
       left join v_delivery_flags f on f.object_type = r.entity and f.object_id = r.id
       left join reforms rf on r.entity = 'reform' and rf.reform_id = r.id
       left join risks k on r.entity = 'risk' and k.risk_id = r.id
       left join decisions dc on r.entity = 'decision' and dc.decision_id = r.id
       left join actions an on r.entity = 'action' and an.action_id = r.id
      order by a.created_at, a.submission_id`,
  );
  return rows.map((r) => ({
    submissionId: r.submission_id,
    route: r.route,
    createdAt: r.created_at,
    submittedBy: r.submitted_by_name,
    onBehalfOf: r.on_behalf_name,
    entities: r.entities,
    reformIds: r.reform_ids,
    rowCount: r.row_count,
    qualityScore: r.quality_score === null ? null : Number(r.quality_score),
    isConfirmation: r.is_confirmation,
    fileName: r.file_name,
    assignedApproverName: r.assigned_approver_name,
    isBackupCover: Boolean(r.is_backup_cover),
    first: r.first_type && (r.first_id || r.first_name) ? { type: r.first_type, id: r.first_id, name: r.first_name } : null,
  }));
}

/** Turnaround hours for approved or returned submissions visible to the signed-in reviewer over the past N days. */
export async function loadApprovalTurnaroundWithDb(db: pg.ClientBase, windowDays = 30): Promise<number[]> {
  const { rows } = await db.query<{ hours: number }>(
    `select extract(epoch from (reviewed_at - created_at)) / 3600.0 as hours
       from submissions
      where status in ('applied', 'returned')
        and reviewed_at is not null
        and reviewed_at >= now() - make_interval(days => $1)
        and reviewed_at >= created_at
      order by hours`,
    [windowDays],
  );
  return rows.map((r) => Number(r.hours)).filter((h) => Number.isFinite(h) && h >= 0);
}

export async function loadQueue(user: User): Promise<QueueItem[]> {
  return asUser(user.claims, loadQueueWithDb);
}

export type Change = { field: string; current: unknown; proposed: unknown };
export type ReviewRow = {
  index: number;
  entity: string;
  id: string | null;
  name: string | null;
  op: 'create' | 'update';
  sheet: string | null;
  sheetRow: number | null;
  changes: Change[];
  isConfirmation: boolean;
  links: string[];
  evidenceIds: string[];
  dependsOn: string[];
  reportedBy: string | null;
};

export type Review = {
  submissionId: string;
  /** The gate run this page shows: sent back with the decision (see approve). */
  runId: string | null;
  status: string;
  route: string;
  createdAt: string;
  /** The reforms its rows belong to; empty for programme-wide rows. Read from the update itself, so the sender sees what the approver sees. */
  reformIds: string[];
  submittedBy: string;
  onBehalfOf: string | null;
  /** The approver the sender chose (decision 168), and whether that is the person reading. */
  sentTo: { name: string; isMe: boolean } | null;
  channel: string | null;
  receivedOn: string | null;
  note: string | null;
  canApprove: boolean;
  canBreakGlass: boolean;
  quality: { score: number | null; threshold: number | null; points: { severity: string; ruleId: string; field: string | null; sheet: string | null; rowRef: number | null; messageEn: string; messageFr: string }[] };
  files: { kind: string; label: string; path: string }[];
  rows: ReviewRow[];
  totalRows: number;
  /** Labels for controlled values and names for people, so values read as words. */
  labels: Record<string, { en: string; fr: string }>;
  people: Record<string, string>;
  /** Names of the reforms, workstreams and instruments the rows name as parents: "workstream:WS-RA1-01" → its name. */
  parents: Record<string, string>;
};

// A reform is named by its English name (its details became a submittable record in migration 0039).
const NAME_FIELDS = ['name', 'title', 'summary', 'description', 'change_requested', 'name_en'];
/** Sorts a record's fields into the order its entity lists them; a field the entity does not know goes last. */
export function inRecordOrder<T extends { field: string }>(entity: string, changes: T[]): T[] {
  const order = ENTITY_SPECS[entity]?.writable ?? [];
  const at = (field: string) => (order.indexOf(field) < 0 ? order.length : order.indexOf(field));
  return changes.sort((a, b) => at(a.field) - at(b.field));
}

/** Fields that say where a record belongs, and the kind of record each names. */
export const PARENT_FIELDS: Record<string, 'reform' | 'workstream' | 'deliverable'> = { reform_id: 'reform', workstream_id: 'workstream', deliverable_id: 'deliverable' };

export async function loadReview(user: User, submissionId: string, page: number, pageSize: number): Promise<Review | null> {
  return asUser(user.claims, async (db) => {
    const allowed = await db.query<{ ok: boolean }>('select may_see_submission_detail($1) as ok', [submissionId]);
    if (!allowed.rows[0]?.ok) return null;
    const found = await db.query<{
      status: string;
      route: string;
      created_at: string;
      payload: { rows?: GateRow[] };
      reform_ids: string[] | null;
      submitted_by: string;
      on_behalf: string | null;
      on_behalf_channel: string | null;
      on_behalf_received_on: string | null;
      on_behalf_note: string | null;
      dq_run_id: string | null;
      sent_to: string | null;
      sent_to_me: boolean;
    }>(
      `select s.status, s.route, s.created_at::text, s.payload, s.reform_ids, s.dq_run_id, coalesce(user_display_name(s.submitted_by), '') as submitted_by, pb.full_name as on_behalf,
              s.on_behalf_channel, s.on_behalf_received_on::text, s.on_behalf_note,
              case when s.assigned_approver is not null then coalesce(user_display_name(s.assigned_approver), '') end as sent_to,
              s.assigned_approver is not distinct from (select (me()).user_id) as sent_to_me
         from submissions s
         left join people pb on pb.person_id = s.on_behalf_of_person_id
        where s.submission_id = $1`,
      [submissionId],
    );
    const submission = found.rows[0];
    if (!submission) return null;
    const metaRes = await db.query<{
      approve: boolean;
      break_glass: boolean;
      quality: { quality_score: string | null; threshold: string | null; rule_id: string | null; severity: string | null; field: string | null; sheet: string | null; row_ref: number | null; message_en: string | null; message_fr: string | null }[];
      files: { kind: string; label: string; file_path: string }[];
      lookups: { list_name: string; code: string; label_en: string; label_fr: string }[];
    }>(
      `select can_i_approve($1) as approve,
              my_role() = 'super_admin' and can_i_approve($1, true) as break_glass,
              coalesce((select json_agg(t) from (select * from submission_quality($1)) t), '[]'::json) as quality,
              coalesce((select json_agg(t) from (select * from review_files($1)) t), '[]'::json) as files,
              coalesce((select json_agg(t) from (select list_name, code, label_en, label_fr from lookup_values) t), '[]'::json) as lookups`,
      [submissionId],
    );
    const meta = metaRes.rows[0]!;
    const permissions = { rows: [{ approve: meta.approve, break_glass: meta.break_glass }] };
    const quality = { rows: meta.quality };
    const files = { rows: meta.files };
    const lookups = { rows: meta.lookups };

    const allRows = submission.payload.rows ?? [];
    const pageRows = allRows.slice((page - 1) * pageSize, page * pageSize);
    // Current values of the items this page of rows updates.
    const current = new Map<string, Record<string, unknown>>();
    for (const [entity, table] of Object.entries(ENTITY_TABLES)) {
      const ids = pageRows.filter((r) => r.entity === entity && r.op === 'update' && r.id).map((r) => String(r.id).trim());
      if (ids.length === 0) continue;
      const { rows } = await db.query<{ id: string; record: Record<string, unknown> }>(
        `select t.${table.idField}::text as id, to_jsonb(t) as record from ${table.table} t where t.${table.idField}::text = any ($1)`,
        [ids],
      );
      for (const row of rows) current.set(`${entity}:${row.id}`, row.record);
    }
    const personIds = new Set<string>();
    const parentIds: Record<(typeof PARENT_FIELDS)[keyof typeof PARENT_FIELDS], Set<string>> = { reform: new Set(), workstream: new Set(), deliverable: new Set() };
    const rows: ReviewRow[] = pageRows.map((row, i) => {
      const record = row.id ? (current.get(`${row.entity}:${String(row.id).trim()}`) ?? {}) : {};
      const fields = row.fields ?? {};
      const changes = Object.entries(fields).map(([field, proposed]) => ({ field, current: row.op === 'update' ? (record[field] ?? null) : null, proposed }));
      // A new record has every field to read, so they come in the record's own order (where it
      // belongs first, then its name), not the order the database happens to store them in.
      if (row.op === 'create') inRecordOrder(row.entity, changes);
      for (const change of changes) {
        const type = PARENT_FIELDS[change.field];
        if (type) for (const v of [change.current, change.proposed]) if (typeof v === 'string') parentIds[type].add(v.trim());
      }
      for (const change of changes) {
        for (const v of [change.current, change.proposed]) if (typeof v === 'string' && /person_id$/.test(change.field)) personIds.add(v);
      }
      if (row.on_behalf_of_person_id) personIds.add(row.on_behalf_of_person_id);
      const nameField = NAME_FIELDS.find((f) => typeof (fields[f] ?? record[f]) === 'string');
      const isConfirmation = row.op === 'update' && changes.length === 0 && !row.links?.length && !row.evidence_ids?.length && !row.depends_on?.length;
      return {
        index: (page - 1) * pageSize + i,
        entity: row.entity,
        id: row.id ?? null,
        name: nameField ? String(fields[nameField] ?? record[nameField]) : null,
        op: row.op,
        sheet: row.ref?.sheet ?? null,
        sheetRow: row.ref?.row ?? null,
        changes,
        isConfirmation,
        links: (row.links ?? []).map((l) => l.object_id),
        evidenceIds: row.evidence_ids ?? [],
        dependsOn: row.depends_on ?? [],
        reportedBy: row.on_behalf_of_person_id ?? null,
      };
    });
    const people = personIds.size
      ? Object.fromEntries((await db.query<{ person_id: string; full_name: string }>('select person_id::text, full_name from people where person_id::text = any ($1)', [[...personIds]])).rows.map((p) => [p.person_id, p.full_name]))
      : {};
    // The names of the parents, as far as this person may read them (row-level security).
    const named = await db.query<{ k: string; name: string }>(
      `select 'reform:' || reform_id as k, name_en as name from reforms where reform_id = any ($1)
       union all
       select object_type || ':' || object_id, name from v_delivery_items
        where (object_type = 'workstream' and object_id = any ($2)) or (object_type = 'deliverable' and object_id = any ($3))`,
      [[...parentIds.reform], [...parentIds.workstream], [...parentIds.deliverable]],
    );
    const first = quality.rows[0];
    return {
      submissionId,
      runId: submission.dq_run_id,
      status: submission.status,
      route: submission.route,
      reformIds: submission.reform_ids ?? [],
      createdAt: submission.created_at,
      submittedBy: submission.submitted_by,
      onBehalfOf: submission.on_behalf,
      sentTo: submission.sent_to === null ? null : { name: submission.sent_to, isMe: submission.sent_to_me },
      channel: submission.on_behalf_channel,
      receivedOn: submission.on_behalf_received_on,
      note: submission.on_behalf_note,
      canApprove: permissions.rows[0]?.approve === true,
      canBreakGlass: permissions.rows[0]?.break_glass === true,
      quality: {
        score: first?.quality_score == null ? null : Number(first.quality_score),
        threshold: first?.threshold == null ? null : Number(first.threshold),
        points: quality.rows
          .filter((q) => q.rule_id !== null)
          .map((q) => ({ severity: q.severity!, ruleId: q.rule_id!, field: q.field, sheet: q.sheet, rowRef: q.row_ref, messageEn: q.message_en!, messageFr: q.message_fr! })),
      },
      files: files.rows.map((f) => ({ kind: f.kind, label: f.label, path: f.file_path })),
      rows,
      totalRows: allRows.length,
      labels: Object.fromEntries(lookups.rows.map((l) => [`${l.list_name}:${l.code}`, { en: l.label_en, fr: l.label_fr }])),
      people,
      parents: Object.fromEntries(named.rows.map((r) => [r.k, r.name])),
    };
  });
}

/** `autoReturned`: the approval was refused by a live check and the update went back to its sender (decision 190). */
export type ActionResult = { ok: true; autoReturned?: string; cheer?: Cheer } | { ok: false; code: string; reference?: string };

/**
 * What an approval moved on, for the little celebration (decision 192): a reform's stage
 * completed (and the next one started), the last stage completed, or a milestone completed.
 */
export const CHEERS = ['stage', 'pathway', 'milestone'] as const;
export type Cheer = (typeof CHEERS)[number];
export const isCheer = (value: unknown): value is Cheer => typeof value === 'string' && (CHEERS as readonly string[]).includes(value);

/** What an approved update moved on, from what it carried; read by the server once it is applied. */
async function cheerFor(submissionId: string): Promise<Cheer | undefined> {
  const found = await inServerTransaction(async (db) => {
    const { rows } = await db.query<{ last_stage: boolean; stage: boolean; milestone: boolean }>(
      `select coalesce(bool_or(r ->> 'entity' = 'reform_stage' and r -> 'fields' ->> 'status' = 'complete'
                               and rs.stage = (select code from pathway_stages order by sort_order desc limit 1)), false) as last_stage,
              coalesce(bool_or(r ->> 'entity' = 'reform_stage' and r -> 'fields' ->> 'status' = 'complete'), false) as stage,
              coalesce(bool_or(r ->> 'entity' = 'milestone' and r -> 'fields' ->> 'status' = 'complete'), false) as milestone
         from submissions s
         cross join lateral jsonb_array_elements(s.payload -> 'rows') r
         left join reform_stages rs on rs.stage_record_id = btrim(r ->> 'id')
        where s.submission_id = $1 and s.status in ('applied', 'approved')`,
      [submissionId],
    );
    return rows[0];
  }).catch(() => undefined);
  if (!found) return undefined;
  return found.last_stage ? 'pathway' : found.stage ? 'stage' : found.milestone ? 'milestone' : undefined;
}

/**
 * Refusals the sender has to fix (the approval's live checks and the like, each one an error whose
 * message ends "Return it"): the update goes straight back to the sender with the reason, so it
 * never sits waiting with nobody told. Refusals the approver can resolve (W02, W04, W05, W06,
 * W11) stay with the approver. W12 is not raised by the workflow functions: it is the database
 * refusing a row because a detail it needs is empty (a new item sent with no name), which no
 * blocking rule catches at the gate.
 */
export const AUTO_RETURN_CODES = ['W03', 'W07', 'W08', 'W10', 'W12', 'B01', 'B03', 'B11', 'B12', 'B15', 'B18', 'B19'] as const;
const isAutoReturn = (code: string) => (AUTO_RETURN_CODES as readonly string[]).includes(code);

/** The return note, in the sender's language: who tried, and what the sender must do. */
export function autoReturnNote(lang: Lang, approver: string, code: string): string {
  return t(lang, 'approvals.auto_return_note', { approver, reason: t(lang, `approvals.auto_reason_${code}` as MessageKey) });
}

/** Codes the approvals screen has its own message for; any other failure gets the general one. */
export const APPROVAL_ERROR_CODES = ['W02', 'W03', 'W04', 'W05', 'W06', 'W07', 'W08', 'W10', 'W11', 'W12', 'B01', 'B03', 'B11', 'B12', 'B15', 'B18', 'B19'] as const;

/** The workflow code at the start of a database error (W05, B11 ...), or 'other'. */
export function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : '';
  // The same file attached twice (or already on another record) breaks the one-file rule at approval.
  if (/evidence_items_file_sha256/.test(message)) return 'B15';
  // Postgres 23502, not_null_violation: a row was sent without a detail the record cannot be saved without.
  if ((error as { code?: unknown } | null)?.code === '23502') return 'W12';
  const code = /^(W\d\d|B\d\d)\b/.exec(message)?.[1];
  return code && (APPROVAL_ERROR_CODES as readonly string[]).includes(code) ? code : 'other';
}

/**
 * `runId` is the gate run the reviewer's page showed. If the update was sent again since, the
 * database refuses (W02), so nobody approves or returns values they did not read.
 */
export async function approve(user: User, submissionId: string, note: string | null, breakGlass: boolean, runId: string | null = null): Promise<ActionResult> {
  try {
    await asUser(user.claims, (db) => db.query('select approve_submission($1, $2, $3, $4)', [submissionId, note, breakGlass, runId]));
    const cheer = await cheerFor(submissionId);
    return cheer ? { ok: true, cheer } : { ok: true };
  } catch (error) {
    const code = errorCode(error);
    // A failure with no message of its own must not vanish: it is logged, and the approver is given
    // the reference to quote. W12 is logged too, since it means the gate let an incomplete row through.
    const reference = code === 'other' || code === 'W12' ? await logFailure(user, submissionId, 'approve', error) : undefined;
    if (!isAutoReturn(code)) return reference ? { ok: false, code, reference } : { ok: false, code };
    // The approval changed nothing (its transaction rolled back). Send it back to the sender, in
    // their language, as the approver: the usual notice and email tell them (decision 190).
    // The sender's language only, read by the server: an approver who is not an administrator may
    // not read another person's account, and the note is kept in the language its reader uses.
    const lang = await inServerTransaction(async (db) => {
      const { rows } = await db.query<{ lang: string | null }>(
        `select p.preferred_language as lang from submissions s join app_users u on u.user_id = s.submitted_by
           join people p on p.person_id = u.person_id where s.submission_id = $1`,
        [submissionId],
      );
      return rows[0]?.lang === 'fr' ? 'fr' : 'en';
    }).catch(() => 'en' as const);
    const back = await returnForChanges(user, submissionId, autoReturnNote(lang, user.name, code), runId);
    return back.ok ? { ok: true, autoReturned: code } : { ok: false, code };
  }
}

export async function returnForChanges(user: User, submissionId: string, note: string, runId: string | null = null): Promise<ActionResult> {
  try {
    await asUser(user.claims, (db) => db.query('select return_submission($1, $2, $3)', [submissionId, note, runId]));
    return { ok: true };
  } catch (error) {
    const code = errorCode(error);
    if (code !== 'other') return { ok: false, code };
    return { ok: false, code, reference: await logFailure(user, submissionId, 'return', error) };
  }
}

/** Saves an approval or return that failed for a reason the screen cannot name, and gives its reference. */
function logFailure(user: User, submissionId: string, action: 'approve' | 'return', error: unknown): Promise<string> {
  const column = (error as { column?: unknown } | null)?.column;
  const table = (error as { table?: unknown } | null)?.table;
  return logError({
    source: 'request',
    error,
    method: 'POST',
    path: `/approvals/${submissionId}`,
    userId: user.userId,
    detail: { action, table: typeof table === 'string' ? table : null, column: typeof column === 'string' ? column : null },
  });
}

/** Decision 37: only "nothing changed" confirmations may be approved together. Each is its own transaction. */
export async function approveConfirmations(user: User, submissionIds: string[]): Promise<{ approved: number; failed: number }> {
  const queue = await loadQueue(user);
  const confirmations = new Set(queue.filter((q) => q.isConfirmation).map((q) => q.submissionId));
  let approved = 0;
  let failed = 0;
  for (const id of submissionIds) {
    if (!confirmations.has(id)) {
      failed += 1;
      continue;
    }
    // One a live check sent back to its sender (decision 190) was not approved.
    const result = await approve(user, id, null, false);
    if (result.ok && !result.autoReturned) approved += 1;
    else failed += 1;
  }
  return { approved, failed };
}
