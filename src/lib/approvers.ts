// Choosing who approves an update (decision 168). The send forms offer a list of the people who
// may approve it; the sender picks one, and only that person (or a programme administrator, as
// the backup) is told and may act on it. The database decides who may approve
// (approver_candidates(), user_may_approve(), migration 0041); this file asks it and reads the form.
import { isUuid } from './http';
import { asUser } from './server-db';

type User = NonNullable<App.Locals['user']>;

export type ApproverCandidate = { userId: string; name: string; role: string; institution: string | null };

/** The form field that carries the choice. */
export const APPROVER_FIELD = 'approver_id';

/** Why a choice cannot be sent: none made while there is someone to choose, or one who may not approve these rows. */
export type ApproverProblem = 'approver_missing' | 'approver_not_allowed';

/**
 * Who may approve these rows, for the list. The rows need not be saved: the update card asks with
 * the item it is about ({ entity, id }), a new-record form with the record as filled in so far.
 */
export async function approverCandidates(user: User, rows: object[], onBehalfPersonId: string | null = null): Promise<ApproverCandidate[]> {
  if (rows.length === 0) return [];
  return asUser(user.claims, async (db) => {
    const { rows: found } = await db.query<{ user_id: string; full_name: string; app_role: string; institution: string | null }>(
      'select user_id, full_name, app_role, institution from approver_candidates($1::jsonb, $2)',
      [JSON.stringify(rows), onBehalfPersonId],
    );
    return found.map((r) => ({ userId: r.user_id, name: r.full_name, role: r.app_role, institution: r.institution }));
  });
}

/** The people a bulk upload's rows were reported by (its reported_by_email column), by person ID. */
export function rowReporters(rows: object[]): string[] {
  const ids = rows.map((r) => (r as { on_behalf_of_person_id?: unknown }).on_behalf_of_person_id).filter((v): v is string => isUuid(v));
  return [...new Set(ids)];
}

/**
 * Who may approve these rows, leaving out anyone a row was reported by: the database will not let
 * a person approve an update entered for them (row_on_behalf in user_may_approve), so choosing
 * them would send the upload to someone who can never act on it (decision 181).
 */
export async function approverCandidatesForRows(user: User, rows: object[]): Promise<ApproverCandidate[]> {
  const reporters = rowReporters(rows);
  if (reporters.length === 0) return approverCandidates(user, rows);
  let kept: ApproverCandidate[] | null = null;
  for (const personId of reporters) {
    const found = await approverCandidates(user, rows, personId);
    kept = kept === null ? found : kept.filter((c) => found.some((f) => f.userId === c.userId));
  }
  return kept ?? [];
}

/**
 * The rows the bulk upload's "Send to" list is worked out from (decision 181): a new workstream in
 * each reform, and an indicator value. Whoever may approve one of them may approve something an
 * upload can carry; the file itself decides, once read, who may approve it.
 */
export function bulkApproverProbes(reformIds: string[]): object[][] {
  return [...reformIds.map((reformId) => [{ entity: 'workstream', op: 'create', fields: { reform_id: reformId } }]), [{ entity: 'indicator_value', op: 'create', fields: {} }]];
}

/** Everyone who may approve any of these sets of rows, once each: for a form whose reform is chosen on the form. */
export async function approverCandidatesForAny(user: User, rowSets: object[][]): Promise<ApproverCandidate[]> {
  const seen = new Map<string, ApproverCandidate>();
  for (const rows of rowSets) for (const c of await approverCandidates(user, rows)) seen.set(c.userId, c);
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The choice as posted, or null when none was made (or it is not an account ID). Undefined when
 * the form has no list at all, as the one-click "Nothing changed" in the My items panel: that
 * goes to every eligible approver, as before.
 */
export function readApproverChoice(form: FormData): string | null | undefined {
  if (!form.has(APPROVER_FIELD)) return undefined;
  const value = String(form.get(APPROVER_FIELD) ?? '').trim();
  return isUuid(value) ? value : null;
}

/**
 * Checks a posted choice against who may approve the rows actually sent. With nobody to choose
 * from, no choice is needed: the update goes to every eligible approver, as before.
 */
export function checkApproverChoice(choice: string | null | undefined, candidates: ApproverCandidate[]): ApproverProblem | null {
  if (candidates.length === 0 || choice === undefined) return null;
  if (choice === null) return 'approver_missing';
  return candidates.some((c) => c.userId === choice) ? null : 'approver_not_allowed';
}

/**
 * The name of the person this user sent an update to, for the "Sent to ..." message. Only a
 * person one of their own updates was sent to: an address cannot be used to look up anyone else.
 */
export async function approverName(user: User, approverUserId: string | null): Promise<string | null> {
  if (!isUuid(approverUserId)) return null;
  return asUser(user.claims, async (db) => {
    const { rows } = await db.query<{ full_name: string | null }>(
      'select user_display_name(assigned_approver) as full_name from submissions where submitted_by = $1 and assigned_approver = $2 limit 1',
      [user.userId, approverUserId],
    );
    return rows[0]?.full_name ?? null;
  });
}

/**
 * The address to go to after sending: the page, with what was sent (`sent`, '1' or a kind of
 * record the page names) and who it was sent to, so it can say so.
 */
export function sentLink(base: string, approverUserId: string | null, sent = '1', extra: Record<string, string> = {}): string {
  const url = new URL(base, 'http://local');
  url.searchParams.set('sent', sent);
  if (approverUserId) url.searchParams.set('to', approverUserId);
  for (const [k, v] of Object.entries(extra)) url.searchParams.set(k, v);
  return `${url.pathname}${url.search}`;
}
