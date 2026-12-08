// Submission withdrawal and self-service inspection (spec 01 section 7.5):
// - A submitter may withdraw any unapproved submission (enforced by RLS policy sub_withdraw_own).
// - Returned or gate-rejected submissions for any entity (including new items, risks, decisions,
//   and reform details) route to a real screen instead of looping back to /my-items.
import type { AuthClaims } from './auth';
import type { GateRow } from './gate/types';
import { asUser } from './server-db';

type SignedIn = { claims: AuthClaims };

export const WITHDRAWABLE_STATUSES = ['draft', 'rejected_by_gate', 'proposed', 'returned'] as const;

export function isWithdrawable(status: string): boolean {
  return (WITHDRAWABLE_STATUSES as readonly string[]).includes(status);
}

/** Where a user goes to fix or review a returned/rejected submission from My items. */
export function submissionFixHref(item: {
  route: string;
  submissionId: string;
  entity: string | null;
  itemId: string | null;
}): string {
  if (item.route === 'bulk_upload') return `/uploads/${item.submissionId}`;
  if (item.entity && item.itemId && ['workstream', 'deliverable', 'activity', 'milestone'].includes(item.entity)) {
    return `/items/${item.entity}/${encodeURIComponent(item.itemId)}`;
  }
  return `/submissions/${item.submissionId}`;
}

/** Where to re-open the form for a non-bulk submission shown on /submissions/[id]. */
export function submissionFormHref(row: GateRow | undefined): string | null {
  if (!row) return null;
  const id = row.op === 'update' && row.id ? encodeURIComponent(row.id) : null;
  if (['workstream', 'deliverable', 'activity', 'milestone'].includes(row.entity)) {
    return id ? `/items/${row.entity}/${id}` : `/items/${row.entity}/new`;
  }
  if (row.entity === 'risk') return id ? `/records/risk/${id}` : '/records/risk/new';
  if (row.entity === 'decision') return id ? `/records/decision/${id}` : '/records/decision/new';
  if (row.entity === 'action') return id ? `/records/action/${id}` : '/records/action/new';
  if (row.entity === 'reform' && id) return `/records/reform/${id}`;
  if (row.entity === 'reform_stage') return id ? `/pathway?stage=${id}` : '/pathway';
  if (row.entity === 'evidence_item') {
    const link = row.links?.[0];
    if (link?.object_type === 'reform_stage' && link.object_id) return `/pathway?stage=${encodeURIComponent(link.object_id)}`;
    if (link && ['workstream', 'deliverable', 'activity', 'milestone'].includes(link.object_type) && link.object_id) {
      return `/items/${link.object_type}/${encodeURIComponent(link.object_id)}`;
    }
  }
  return null;
}

/** Withdraw the signed-in user's own unapproved submission. Returns true if updated. */
export async function withdrawSubmission(user: SignedIn, submissionId: string): Promise<boolean> {
  return asUser(user.claims, async (db) => {
    const res = await db.query(
      `update submissions
          set status = 'withdrawn'
        where submission_id = $1
          and submitted_by = (select (me()).user_id)
          and status in ('draft', 'rejected_by_gate', 'proposed', 'returned')`,
      [submissionId],
    );
    return (res.rowCount ?? 0) > 0;
  });
}

export type OwnSubmissionDetail = {
  submissionId: string;
  route: string;
  status: string;
  createdAt: string;
  reviewNote: string | null;
  qualityScore: number | null;
  rows: GateRow[];
  findings: { ruleId: string; severity: string; field: string | null; messageEn: string; messageFr: string }[];
};

export async function loadOwnSubmission(user: SignedIn, submissionId: string): Promise<OwnSubmissionDetail | null> {
  return asUser(user.claims, async (db) => {
    const { rows } = await db.query<{
      submission_id: string;
      route: string;
      status: string;
      created_at: string;
      review_note: string | null;
      payload: { rows?: GateRow[] };
      quality_score: string | null;
    }>(
      `select s.submission_id, s.route, s.status, s.created_at::text, s.review_note, s.payload,
              (select r.quality_score from dq_runs r where r.submission_id = s.submission_id order by r.started_at desc, r.attempt_no desc limit 1) as quality_score
         from submissions s
        where s.submission_id = $1 and s.submitted_by = (select (me()).user_id)`,
      [submissionId],
    );
    const sub = rows[0];
    if (!sub) return null;
    const findingsRes = await db.query<{ rule_id: string; severity: string; field: string | null; message_en: string; message_fr: string }>(
      `select f.rule_id, f.severity, f.field, f.message_en, f.message_fr
         from dq_findings f
        where f.dq_run_id = (select r.dq_run_id from dq_runs r where r.submission_id = $1 order by r.started_at desc, r.attempt_no desc limit 1)
        order by f.finding_id`,
      [submissionId],
    );
    return {
      submissionId: sub.submission_id,
      route: sub.route,
      status: sub.status,
      createdAt: sub.created_at,
      reviewNote: sub.review_note,
      qualityScore: sub.quality_score === null ? null : Number(sub.quality_score),
      rows: Array.isArray(sub.payload?.rows) ? sub.payload.rows : [],
      findings: findingsRes.rows.map((f) => ({
        ruleId: f.rule_id,
        severity: f.severity,
        field: f.field,
        messageEn: f.message_en,
        messageFr: f.message_fr,
      })),
    };
  });
}
