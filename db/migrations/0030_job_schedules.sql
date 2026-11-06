-- 0030: schedules for the four jobs, set by admins on the Jobs page (decision 119).
--
-- Until now the run times were fixed in the scheduler's own settings (decision 88). Now each job's
-- frequency, hour (Kinshasa time) and state live here, and the scheduler only calls the app once
-- an hour (POST /api/jobs/tick, or `npm run jobs -- tick`); the app decides what is due. Any
-- scheduler that can call a URL or a command every hour works, so hosting stays portable.
--
-- An admin can pause a job for 24 hours, 3 days or 7 days (it resumes on its own), stop it (off
-- until someone starts it again), resume it, or change its frequency and hour. Pausing and
-- stopping need a reason. Every change goes through set_job_schedule() and is in the audit log;
-- nobody writes the table directly.

create table job_schedules (
  job          text primary key check (job in ('nightly', 'daily', 'weekly', 'month_end')),
  frequency    text not null check (frequency in ('every_6h', 'every_12h', 'daily', 'weekdays', 'weekly', 'fortnightly', 'monthly')),
  hour         smallint not null check (hour between 0 and 23),
  -- ISO weekday (1 Monday to 7 Sunday), for weekly and fortnightly only.
  weekday      smallint check (weekday between 1 and 7),
  state        text not null default 'active' check (state in ('active', 'paused', 'stopped')),
  paused_until timestamptz,
  reason       text,
  updated_by   uuid references app_users,
  updated_at   timestamptz not null default now(),
  check ((state = 'paused') = (paused_until is not null)),
  check (state = 'active' or length(trim(coalesce(reason, ''))) >= 3),
  check ((frequency in ('weekly', 'fortnightly')) = (weekday is not null)),
  -- What each job may do: the snapshot is monthly by nature; reminders at most daily.
  check (job <> 'nightly' or frequency in ('every_6h', 'every_12h', 'daily')),
  check (job <> 'daily' or frequency in ('daily', 'weekdays')),
  check (job <> 'weekly' or frequency in ('weekly', 'fortnightly')),
  check (job <> 'month_end' or frequency = 'monthly')
);
comment on table job_schedules is 'When each scheduled job runs, and whether it is paused or stopped (decision 119). Changed only through set_job_schedule().';

-- The times the jobs ran at before (Kinshasa): nightly 02:00, daily 07:00, Monday 07:00, the 1st 01:00.
insert into job_schedules (job, frequency, hour, weekday) values
  ('nightly', 'daily', 2, null),
  ('daily', 'daily', 7, null),
  ('weekly', 'weekly', 7, 1),
  ('month_end', 'monthly', 1, null);

alter table job_schedules enable row level security;
create policy job_schedules_read on job_schedules for select using ((select is_admin()));
create trigger job_schedules_audit after insert or update or delete on job_schedules for each row execute function audit_row('job');

-- One way to change a schedule. Actions: 'schedule' (frequency, hour, weekday), 'pause'
-- (24, 72 or 168 hours, with a reason), 'stop' (with a reason) and 'resume'.
create or replace function set_job_schedule(
  p_job text, p_action text, p_frequency text default null, p_hour int default null, p_weekday int default null,
  p_pause_hours int default null, p_reason text default null
) returns job_schedules
language plpgsql security definer set search_path = public as $$
declare
  v_row job_schedules;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not coalesce(is_admin(), false) then
    raise exception 'Only administrators can change when jobs run.' using errcode = '42501';
  end if;
  select * into v_row from job_schedules where job = p_job for update;
  if not found then
    raise exception 'Unknown job: %', p_job using errcode = '22023';
  end if;

  if p_action = 'schedule' then
    update job_schedules
       set frequency = p_frequency,
           hour = p_hour,
           weekday = case when p_frequency in ('weekly', 'fortnightly') then coalesce(p_weekday, 1) end,
           updated_by = (me()).user_id, updated_at = now()
     where job = p_job returning * into v_row;
  elsif p_action = 'pause' then
    if p_pause_hours is null or p_pause_hours not in (24, 72, 168) then
      raise exception 'A job can be paused for 24 hours, 3 days or 7 days.' using errcode = '22023';
    end if;
    if v_reason is null or length(v_reason) < 3 then
      raise exception 'Say why the job is paused.' using errcode = '22023';
    end if;
    update job_schedules
       set state = 'paused', paused_until = now() + make_interval(hours => p_pause_hours), reason = v_reason,
           updated_by = (me()).user_id, updated_at = now()
     where job = p_job returning * into v_row;
  elsif p_action = 'stop' then
    if v_reason is null or length(v_reason) < 3 then
      raise exception 'Say why the job is stopped.' using errcode = '22023';
    end if;
    update job_schedules
       set state = 'stopped', paused_until = null, reason = v_reason, updated_by = (me()).user_id, updated_at = now()
     where job = p_job returning * into v_row;
  elsif p_action = 'resume' then
    update job_schedules
       set state = 'active', paused_until = null, reason = null, updated_by = (me()).user_id, updated_at = now()
     where job = p_job returning * into v_row;
  else
    raise exception 'Unknown action: %', p_action using errcode = '22023';
  end if;
  return v_row;
end $$;
comment on function set_job_schedule(text, text, text, int, int, int, text) is 'Admins change a job''s schedule, pause, stop or resume it (decision 119). Audited.';
revoke execute on function set_job_schedule(text, text, text, int, int, int, text) from public, anon;
grant execute on function set_job_schedule(text, text, text, int, int, int, text) to authenticated;
