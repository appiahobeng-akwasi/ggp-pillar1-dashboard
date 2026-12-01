// Who an update waiting for approval is waiting for (decision 189), so "Waiting for approval" is
// never a dead end: the person it was sent to, or everyone who may approve it, by name. The list
// is the one the Send to menu offers (`approver_candidates()`): it follows the same rules as the
// approval itself and never names the sender or the person it was entered for (for a bulk upload,
// the person any row was reported for).
import type pg from 'pg';
import { intlLocale, t, type Lang } from '../i18n';

export type WaitingFor = { chosen: boolean; names: string[] };

/** For each submission still waiting (status proposed), who may act on it. */
export async function loadWaitingFor(db: pg.PoolClient | pg.Client, submissionIds: string[]): Promise<Map<string, WaitingFor>> {
  if (submissionIds.length === 0) return new Map();
  const { rows } = await db.query<{ submission_id: string; chosen: boolean; names: string[] | null }>(
    `select s.submission_id::text,
            s.assigned_approver is not null as chosen,
            case when s.assigned_approver is not null
                 then array_remove(array[user_display_name(s.assigned_approver)], null)
                 else array(select c.full_name from approver_candidates(s.payload -> 'rows', s.on_behalf_of_person_id) c
                             where c.user_id is distinct from s.submitted_by
                               -- In a bulk upload each row may name who it was reported for; as the
                               -- approval itself (row_on_behalf in user_may_approve), never them: keep
                               -- only those also offered when each reporter is left out (as Send to does).
                               and not exists (
                                 select 1 from jsonb_array_elements(s.payload -> 'rows') r
                                  where r.value ->> 'on_behalf_of_person_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                                    and not exists (
                                      select 1 from approver_candidates(s.payload -> 'rows', (r.value ->> 'on_behalf_of_person_id')::uuid) k
                                       where k.user_id = c.user_id))
                             order by lower(c.full_name))
            end as names
       from submissions s
      where s.submission_id::text = any ($1) and s.status = 'proposed'`,
    [submissionIds],
  );
  return new Map(rows.map((r) => [r.submission_id, { chosen: r.chosen, names: r.names ?? [] }]));
}

/** How many names to show before "and N others". */
const SHOWN = 3;

/** "Waiting for Mike Nkongolo", "Waiting for any of A, B or C", or that nobody may approve it yet. */
export function waitingForText(lang: Lang, waiting: WaitingFor): string {
  const { names } = waiting;
  if (names.length === 0) return t(lang, 'approvals.waiting_for_nobody');
  if (names.length === 1) return t(lang, 'approvals.waiting_for_one', { name: names[0]! });
  if (names.length <= SHOWN) {
    const list = new Intl.ListFormat(intlLocale(lang), { type: 'disjunction' }).format(names);
    return t(lang, 'approvals.waiting_for_any', { names: list });
  }
  return t(lang, 'approvals.waiting_for_some', { names: names.slice(0, SHOWN).join(', '), n: names.length - SHOWN });
}
