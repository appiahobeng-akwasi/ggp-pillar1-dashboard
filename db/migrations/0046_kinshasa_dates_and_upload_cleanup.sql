-- Migration 0046: Kinshasa (UTC+1) calendar day for delivery flags (open Q41)
-- Replaces UTC current_date in v_delivery_flags with Africa/Kinshasa local date so overdue,
-- due-soon, staleness and schedule-slip counts align with Kinshasa between 23:00 and 00:00 UTC.

create or replace function kinshasa_today() returns date
language sql stable
set search_path = public, pg_temp
as $$
  select (now() at time zone 'Africa/Kinshasa')::date
$$;

comment on function kinshasa_today() is
  'Today''s calendar date in Kinshasa (Africa/Kinshasa, UTC+1), used by delivery flags and views (CLAUDE.md: Kinshasa is UTC+1).';

create or replace view v_delivery_flags with (security_invoker = on) as
  select i.object_type, i.object_id, i.reform_id, i.name, i.owner_person_id, i.start_date, i.due_date, i.forecast_date, i.actual_date,
         i.status, i.progress_pct, i.next_action, i.blocker, i.updated_at, i.last_confirmed_at, i.rag, i.workstream_id, i.deliverable_id,
         case when i.status not in ('complete','cancelled') and i.due_date < kinshasa_today() then kinshasa_today() - i.due_date else 0 end as days_overdue,
         case when i.status not in ('complete','cancelled') and i.due_date >= kinshasa_today() then i.due_date - kinshasa_today() end as days_to_due,
         kinshasa_today() - (coalesce(i.last_confirmed_at, i.updated_at) at time zone 'Africa/Kinshasa')::date as days_since_update,
         (kinshasa_today() - (coalesce(i.last_confirmed_at, i.updated_at) at time zone 'Africa/Kinshasa')::date) > 30 as is_stale,
         i.is_sample,
         i.baseline_date,
         x.slip_days,
         delivery_tolerance(x.slip_days) as tolerance,
         i.owner_institution,
         i.institution,
         i.institution_from
    from v_delivery_items i
    cross join lateral (
      select case
               when i.baseline_date is null or i.status = 'cancelled' then null
               when i.status = 'complete' then greatest(coalesce(i.actual_date, i.due_date) - i.baseline_date, 0)
               else greatest(greatest(coalesce(i.forecast_date, i.due_date), kinshasa_today()) - i.baseline_date, 0)
             end as slip_days
    ) x;
