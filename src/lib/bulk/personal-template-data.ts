// What goes into one person's pre-filled template (decision 177): their delivery items, read as
// them (row-level security decides what they may read), limited to the reforms they work on, and
// the next free IDs. The IDs are read, never taken: nothing is reserved by downloading a file.
import { asUser, inServerTransaction } from '../server-db';
import { nextFreeIds } from './next-ids';
import type { PersonalTemplateInput, PrefilledSheet, PrefillValue } from './personal-template';

export { idsFrom } from './next-ids';

type User = NonNullable<App.Locals['user']>;

/** Roles that work across the programme; a reform lead's file holds their own reforms. */
const PROGRAMME_ROLES = ['super_admin', 'programme_admin', 'merl_officer'];
const HOW_MANY = 5;

type Row = Record<string, PrefillValue>;

const QUERIES: Record<PrefilledSheet, string> = {
  Workstreams: `select to_jsonb(w) || jsonb_build_object('owner_email', p.email, '__version', coalesce(w.updated_at::text, '')) as r
                  from workstreams w left join people p on p.person_id = w.owner_person_id
                 where w.archived_at is null and w.status <> 'cancelled' and ($1::text[] is null or w.reform_id = any ($1))
                 order by w.workstream_id`,
  Deliverables: `select to_jsonb(d) || jsonb_build_object('owner_email', p.email, '__version', coalesce(d.updated_at::text, '')) as r
                   from deliverables d join workstreams w using (workstream_id) left join people p on p.person_id = d.owner_person_id
                  where d.archived_at is null and d.status <> 'cancelled' and ($1::text[] is null or w.reform_id = any ($1))
                  order by d.deliverable_id`,
  Activities: `select to_jsonb(a) || jsonb_build_object('owner_email', p.email, '__version', coalesce(a.updated_at::text, '')) as r
                 from activities a join deliverables d using (deliverable_id) join workstreams w using (workstream_id)
                 left join people p on p.person_id = a.owner_person_id
                where a.archived_at is null and a.status <> 'cancelled' and ($1::text[] is null or w.reform_id = any ($1))
                order by a.activity_id`,
  Milestones: `select to_jsonb(m) || jsonb_build_object('owner_email', p.email, '__version', coalesce(m.updated_at::text, '')) as r
                 from milestones m left join people p on p.person_id = m.owner_person_id
                where m.archived_at is null and m.status <> 'cancelled' and ($1::text[] is null or m.reform_id = any ($1))
                order by m.milestone_id`,
};

export async function personalTemplateData(user: User): Promise<Omit<PersonalTemplateInput, 'template' | 'preparedOn'>> {
  const { reforms, rows } = await asUser(user.claims, async (db) => {
    const all = (await db.query<{ reform_id: string }>('select reform_id from reforms order by reform_id')).rows.map((r) => r.reform_id);
    const mine = PROGRAMME_ROLES.includes(user.role)
      ? null
      : (await db.query<{ reform_id: string }>('select reform_id from user_reform_scope where user_id = $1 order by reform_id', [user.userId])).rows.map((r) => r.reform_id);
    const rows: Partial<Record<PrefilledSheet, Row[]>> = {};
    for (const [sheet, sql] of Object.entries(QUERIES) as [PrefilledSheet, string][]) {
      rows[sheet] = (await db.query<{ r: Row }>(sql, [mine])).rows.map((x) => x.r);
    }
    return { reforms: mine ?? all, rows };
  });

  const nextIds = await inServerTransaction((db) => nextFreeIds(db, reforms, HOW_MANY));

  return { rows, nextIds, preparedFor: user.email };
}
