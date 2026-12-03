// The next free IDs of each kind (decision 177), shared by the pre-filled template and the work
// plan import (decision 202). Read only: nothing is reserved, so two files made at the same time can
// offer the same ID. The second upload's preview then shows that row as an update of the first
// one's item, and the person takes the next ID.
import type pg from 'pg';
import type { PersonalTemplateInput } from './personal-template';

/** The IDs after `first`, keeping its prefix and width: WS-RA1-03, WS-RA1-04 ... */
export function idsFrom(first: string, count: number): string[] {
  const m = /^(.*?)(\d+)$/.exec(first);
  if (!m) return [first];
  const width = m[2]!.length;
  return Array.from({ length: count }, (_, i) => `${m[1]}${String(Number(m[2]) + i).padStart(width, '0')}`);
}

/**
 * The next free IDs: per reform for the IDs that carry it, programme-wide for the others. The
 * counters are only read (the higher of the counter and the highest ID in use, below the range
 * kept for sample records).
 */
export async function nextFreeIds(db: Pick<pg.ClientBase, 'query'>, reforms: string[], howMany: number): Promise<PersonalTemplateInput['nextIds']> {
  const out: PersonalTemplateInput['nextIds'] = [];
  for (const [sheet, entity] of [['Workstreams', 'workstream'], ['Deliverables', 'deliverable'], ['Activities', 'activity']] as const) {
    for (const reform of reforms) {
      const { rows: r } = await db.query<{ id: string }>('select next_child_id($1, $2) as id', [entity, reform]);
      if (r[0]?.id) out.push({ sheet, reform, ids: idsFrom(r[0].id, howMany) });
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
    out.push({ sheet, reform: null, ids: idsFrom(`${prefix}${String(n).padStart(width, '0')}`, howMany) });
  }
  return out;
}
