// What goes into one person's pre-filled template (decision 177): their delivery items, read as
// them (row-level security decides what they may read), limited to the reforms they work on, and
// the next free IDs. The IDs are read, never taken: nothing is reserved by downloading a file.
import { asUser, inServerTransaction } from '../server-db';
import type { PersonalTemplateInput, PrefilledSheet, PrefillValue } from './personal-template';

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

/** The IDs after `first`, keeping its prefix and width: WS-RA1-03, WS-RA1-04 ... */
export function idsFrom(first: string, count: number): string[] {
  const m = /^(.*?)(\d+)$/.exec(first);
  if (!m) return [first];
  const width = m[2]!.length;
  return Array.from({ length: count }, (_, i) => `${m[1]}${String(Number(m[2]) + i).padStart(width, '0')}`);
}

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

  // Next free IDs: per reform for the IDs that carry it, programme-wide for the others. The
  // counters are only read (the higher of the counter and the highest ID in use, below the range
  // kept for sample records).
  const nextIds = await inServerTransaction(async (db) => {
    const out: PersonalTemplateInput['nextIds'] = [];
    for (const [sheet, entity] of [['Workstreams', 'workstream'], ['Deliverables', 'deliverable'], ['Activities', 'activity']] as const) {
      for (const reform of reforms) {
        const { rows: r } = await db.query<{ id: string }>('select next_child_id($1, $2) as id', [entity, reform]);
        if (r[0]?.id) out.push({ sheet, reform, ids: idsFrom(r[0].id, HOW_MANY) });
      }
    }
    const programme = [
      ['Milestones', 'milestones', 'milestone_id', 'milestone_seq', 'MS-', 3, 900],
      ['Risks', 'risks', 'risk_id', 'risk_seq', 'RK-', 3, 1000],
      ['Decisions', 'decisions', 'decision_id', 'decision_seq', 'DC-', 3, 1000],
      ['Actions', 'actions', 'action_id', 'action_seq', 'AN-', 4, 10000],
    ] as const;
    for (const [sheet, table, column, seq, prefix, width, stop] of programme) {
      const { rows: r } = await db.query<{ n: number }>(
        `select greatest(
                  (select case when is_called then last_value + 1 else last_value end from ${seq}),
                  coalesce((select max(right(${column}, ${width})::int) + 1 from ${table}
                             where ${column} ~ $1 and right(${column}, ${width})::int < $2), 1))::int as n`,
        [`^${prefix}[0-9]{${width}}$`, stop],
      );
      const n = r[0]?.n ?? 1;
      out.push({ sheet, reform: null, ids: idsFrom(`${prefix}${String(n).padStart(width, '0')}`, HOW_MANY) });
    }
    return out;
  });

  return { rows, nextIds, preparedFor: user.email };
}
