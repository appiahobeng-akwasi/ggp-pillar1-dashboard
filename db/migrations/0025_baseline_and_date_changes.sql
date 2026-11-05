-- 0025: planned dates under control (decision 107).
--
-- 1. Every delivery item keeps its baseline date: the planned date (milestones) or due date
--    (workstreams, deliverables, activities) on the day this migration runs, or the first date
--    an item is created with. It never changes afterwards, so a slip can always be measured.
-- 2. A new planned date is requested through the normal update: the submission carries the new
--    date with date_change_reason and date_change_impact, rule B17 refuses it without a reason,
--    and someone else approves it. When it is applied, a trigger records the change in
--    schedule_changes (from, to, reason, impact, the submission and who sent it); the approver is
--    the submission's reviewer. Nobody writes schedule_changes directly.

alter table workstreams  add column baseline_date date, add column date_change_reason text, add column date_change_impact text;
alter table deliverables add column baseline_date date, add column date_change_reason text, add column date_change_impact text;
alter table activities   add column baseline_date date, add column date_change_reason text, add column date_change_impact text;
alter table milestones   add column baseline_date date, add column date_change_reason text, add column date_change_impact text;

set local app.actor_user_id = '';
update workstreams  set baseline_date = due_date     where baseline_date is null;
update deliverables set baseline_date = due_date     where baseline_date is null;
update activities   set baseline_date = due_date     where baseline_date is null;
update milestones   set baseline_date = planned_date where baseline_date is null;

-- internal: a new item's baseline is its first date; the baseline itself never changes.
create or replace function keep_baseline_date() returns trigger
language plpgsql set search_path = public as $$
declare v_date date := (to_jsonb(new) ->> tg_argv[0])::date;
begin
  if tg_op = 'INSERT' then
    new.baseline_date := coalesce(new.baseline_date, v_date);
  else
    new.baseline_date := coalesce(old.baseline_date, v_date);
  end if;
  return new;
end $$;
comment on function keep_baseline_date() is 'internal: sets the baseline date once (decision 107).';

create trigger workstreams_baseline  before insert or update on workstreams  for each row execute function keep_baseline_date('due_date');
create trigger deliverables_baseline before insert or update on deliverables for each row execute function keep_baseline_date('due_date');
create trigger activities_baseline   before insert or update on activities   for each row execute function keep_baseline_date('due_date');
create trigger milestones_baseline   before insert or update on milestones   for each row execute function keep_baseline_date('planned_date');

create table schedule_changes (
  change_id      bigint generated always as identity primary key,
  object_type    text not null check (object_type in ('workstream','deliverable','activity','milestone')),
  object_id      text not null,
  reform_id      text references reforms,
  from_date      date,
  to_date        date,
  reason         text,
  impact         text,
  submission_id  uuid references submissions,
  changed_by     uuid references app_users,
  changed_at     timestamptz not null default now()
);
create index schedule_changes_object on schedule_changes (object_type, object_id, changed_at desc);
alter table schedule_changes enable row level security;
-- Programme staff read every change; counterparts read changes to items in their own reforms.
create policy sc_read on schedule_changes for select using (
  (select is_internal()) or (reform_id is not null and reform_id = any (coalesce((select my_reform_ids()), '{}'::text[])))
);
comment on table schedule_changes is 'Every approved change to a planned or due date (decision 107). Written only by the record_schedule_change trigger.';

-- internal: records a date change as it is applied. Security definer so it can write the log.
create or replace function record_schedule_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_field text := tg_argv[0];
  v_type text := tg_argv[1];
  v_reform text;
begin
  if (v_old ->> v_field) is not distinct from (v_new ->> v_field) then
    return new;
  end if;
  select i.reform_id into v_reform from v_delivery_items i where i.object_type = v_type and i.object_id = v_new ->> (v_type || '_id');
  insert into schedule_changes (object_type, object_id, reform_id, from_date, to_date, reason, impact, submission_id, changed_by)
  values (
    v_type,
    v_new ->> (v_type || '_id'),
    v_reform,
    (v_old ->> v_field)::date,
    (v_new ->> v_field)::date,
    coalesce(
      case when (v_new ->> 'date_change_reason') is distinct from (v_old ->> 'date_change_reason') then nullif(v_new ->> 'date_change_reason', '') end,
      case when (v_new ->> 'comments') is distinct from (v_old ->> 'comments') then nullif(v_new ->> 'comments', '') end
    ),
    case when (v_new ->> 'date_change_impact') is distinct from (v_old ->> 'date_change_impact') then nullif(v_new ->> 'date_change_impact', '') end,
    nullif(current_setting('app.submission_id', true), '')::uuid,
    nullif(current_setting('app.actor_user_id', true), '')::uuid
  );
  return new;
end $$;
comment on function record_schedule_change() is 'internal: logs an applied planned or due date change (decision 107).';

create trigger workstreams_date_change  after update on workstreams  for each row execute function record_schedule_change('due_date', 'workstream');
create trigger deliverables_date_change after update on deliverables for each row execute function record_schedule_change('due_date', 'deliverable');
create trigger activities_date_change   after update on activities   for each row execute function record_schedule_change('due_date', 'activity');
create trigger milestones_date_change   after update on milestones   for each row execute function record_schedule_change('planned_date', 'milestone');

-- Who approved each change: the submission's reviewer.
create or replace view v_schedule_changes with (security_invoker = on) as
  select c.change_id, c.object_type, c.object_id, c.reform_id, c.from_date, c.to_date, c.reason, c.impact, c.submission_id, c.changed_at,
         c.changed_by, (select p.full_name from app_users u join people p using (person_id) where u.user_id = c.changed_by) as changed_by_name,
         s.reviewer as approved_by, (select p.full_name from app_users u join people p using (person_id) where u.user_id = s.reviewer) as approved_by_name
    from schedule_changes c left join submissions s on s.submission_id = c.submission_id;

-- The update card and bulk upload may send the reason and impact with the new date.
update submission_entities set writable_columns = writable_columns || array['date_change_reason', 'date_change_impact']
 where entity in ('workstream', 'deliverable', 'activity', 'milestone')
   and not ('date_change_reason' = any (writable_columns));
