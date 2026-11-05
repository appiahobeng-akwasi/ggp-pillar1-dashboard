-- 0026: tolerances, management by exception (decision 108, PRINCE2).
--
-- Each delivery item's slip is how far its expected finish is past its baseline (0025):
--   expected finish = the actual date when complete; otherwise the forecast, or the planned date,
--   and never earlier than today for an open item (an overdue item is at least as late as today).
-- The slip falls in one of three bands, proposed until the project lead confirms them:
--   within   up to 14 days: the owner manages it;
--   lead     15 to 30 days: the reform lead decides, with an exception note;
--   director over 30 days: the Programme Director decides.
-- The bands live in one function, delivery_tolerance(), mirrored for display in
-- src/lib/tolerance.ts (a test checks they agree). The views gain three columns at the end.

create or replace function delivery_tolerance(p_slip_days int) returns text
language sql immutable as $$
  select case when p_slip_days is null then null when p_slip_days <= 14 then 'within' when p_slip_days <= 30 then 'lead' else 'director' end
$$;
comment on function delivery_tolerance(int) is 'Tolerance band for a slip in days (decision 108): within up to 14, lead up to 30, director beyond.';

create or replace view v_delivery_items with (security_invoker = on) as
  select 'workstream'::text as object_type, w.workstream_id as object_id, w.reform_id, w.name, w.owner_person_id, w.start_date, w.due_date, w.forecast_date,
         w.actual_date, w.status, w.progress_pct, w.next_action, w.blocker, w.updated_at, w.last_confirmed_at,
         coalesce(w.rag_override, computed_rag(w.status, w.start_date, w.due_date, w.forecast_date, w.progress_pct)) as rag,
         w.workstream_id as workstream_id, null::text as deliverable_id, w.is_sample, w.baseline_date
    from workstreams w where w.archived_at is null
  union all
  select 'deliverable', d.deliverable_id, w.reform_id, d.name, d.owner_person_id, d.start_date, d.due_date, d.forecast_date, d.actual_date, d.status,
         d.progress_pct, d.next_action, d.blocker, d.updated_at, d.last_confirmed_at,
         coalesce(d.rag_override, computed_rag(d.status, d.start_date, d.due_date, d.forecast_date, d.progress_pct)), w.workstream_id, d.deliverable_id, d.is_sample, d.baseline_date
    from deliverables d join workstreams w using (workstream_id) where d.archived_at is null
  union all
  select 'activity', a.activity_id, w.reform_id, a.name, a.owner_person_id, a.start_date, a.due_date, a.forecast_date, a.actual_date, a.status,
         a.progress_pct, a.next_action, a.blocker, a.updated_at, a.last_confirmed_at,
         computed_rag(a.status, a.start_date, a.due_date, a.forecast_date, a.progress_pct), w.workstream_id, d.deliverable_id, a.is_sample, a.baseline_date
    from activities a join deliverables d using (deliverable_id) join workstreams w using (workstream_id) where a.archived_at is null
  union all
  select 'milestone', m.milestone_id, m.reform_id, m.name, m.owner_person_id, null, m.planned_date, m.forecast_date, m.actual_date, m.status,
         case m.status when 'complete' then 100 when 'not_started' then 0 end, m.next_action, m.blocker, m.updated_at, m.last_confirmed_at,
         computed_rag(m.status, null, m.planned_date, m.forecast_date, null), null, m.deliverable_id, m.is_sample, m.baseline_date
    from milestones m where m.archived_at is null;

create or replace view v_delivery_flags with (security_invoker = on) as
  select i.object_type, i.object_id, i.reform_id, i.name, i.owner_person_id, i.start_date, i.due_date, i.forecast_date, i.actual_date,
         i.status, i.progress_pct, i.next_action, i.blocker, i.updated_at, i.last_confirmed_at, i.rag, i.workstream_id, i.deliverable_id,
         case when i.status not in ('complete','cancelled') and i.due_date < current_date then current_date - i.due_date else 0 end as days_overdue,
         case when i.status not in ('complete','cancelled') and i.due_date >= current_date then i.due_date - current_date end as days_to_due,
         current_date - coalesce(i.last_confirmed_at, i.updated_at)::date as days_since_update,
         (current_date - coalesce(i.last_confirmed_at, i.updated_at)::date) > 30 as is_stale,
         i.is_sample,
         i.baseline_date,
         x.slip_days,
         delivery_tolerance(x.slip_days) as tolerance
    from v_delivery_items i
    cross join lateral (
      select case
               when i.baseline_date is null or i.status = 'cancelled' then null
               when i.status = 'complete' then greatest(coalesce(i.actual_date, i.due_date) - i.baseline_date, 0)
               else greatest(greatest(coalesce(i.forecast_date, i.due_date), current_date) - i.baseline_date, 0)
             end as slip_days
    ) x;
