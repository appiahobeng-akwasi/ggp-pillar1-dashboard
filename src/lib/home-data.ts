// The home page's records (decision 193), read through row-level security as the person in one
// round trip: what needs them (their updates sent back, their items overdue or not confirmed for
// 30 days, counted as My items counts them) and the recent activity they may see. Approvals
// waiting and unread notices come from the shell's counts, which every page reads already.
import type pg from 'pg';
import { RECENT_MAX, type RecentRow } from './home';

export type HomeData = { returned: number; stopped: number; overdue: number; stale: number; recent: RecentRow[] };

/**
 * `sends`: whether this person sends updates. Only they own items and send updates, so only for
 * them are their own items counted.
 */
export async function loadHomeData(db: pg.ClientBase, sends: boolean): Promise<HomeData> {
  const { rows } = await db.query<HomeData>(
    `with mine as materialized (
       select f.days_overdue, f.is_stale
         from v_delivery_flags f
        where $1 and f.owner_person_id = (select (me()).person_id) and f.status not in ('complete', 'cancelled')
     ),
     my_subs as materialized (
       select s.status
         from submissions s
        where $1 and s.submitted_by = (select (me()).user_id)
          and s.status in ('returned', 'rejected_by_gate')
          and not exists (select 1 from submissions n where n.previous_submission_id = s.submission_id)
     ),
     recent as (
       (select 'update'::text as event, i.object_type as kind, i.object_id as id, i.name, i.reform_id as reform, i.is_sample,
               (i.last_confirmed_at at time zone 'Africa/Kinshasa')::date as day, i.last_confirmed_at as at
          from v_delivery_items i
         where i.last_confirmed_at is not null
         order by i.last_confirmed_at desc, i.object_id
         limit $2)
       union all
       (select 'decision', 'decision', d.decision_id, d.summary, null, false, d.decision_date,
               d.decision_date::timestamp at time zone 'Africa/Kinshasa'
          from v_decision_log d
         where d.decision_date <= kinshasa_today()
         order by d.decision_date desc, d.decision_id desc
         limit $2)
     )
     select (select count(*) filter (where status = 'returned')::int from my_subs) as returned,
            (select count(*) filter (where status = 'rejected_by_gate')::int from my_subs) as stopped,
            (select count(*) filter (where days_overdue > 0)::int from mine) as overdue,
            (select count(*) filter (where is_stale)::int from mine) as stale,
            coalesce((select json_agg(json_build_object('event', r.event, 'kind', r.kind, 'id', r.id, 'name', r.name, 'reform', r.reform,
                                                        'is_sample', r.is_sample, 'day', r.day::text, 'at', r.at)
                                      order by r.day desc, r.at desc, r.id)
                        from recent r), '[]'::json) as recent`,
    [sends, RECENT_MAX],
  );
  const row = rows[0];
  return row ?? { returned: 0, stopped: 0, overdue: 0, stale: 0, recent: [] };
}
