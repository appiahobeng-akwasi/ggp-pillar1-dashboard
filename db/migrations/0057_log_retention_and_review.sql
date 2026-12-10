-- 0057: log retention setting, nightly access-event purge, 30-day review summary and self-service
-- sign-in history (decisions 219 and 220).
--
-- 1. log_retention: one-row configuration table storing access_events_keep_months (null by default,
--    meaning keep everything). Admins read it; only super_admin may update it (RLS enforced), and
--    every change is audited in audit_log via audit_row().
-- 2. purge_expired_access_events(): server-only function called by the nightly job. Deletes only
--    access_events older than access_events_keep_months in batches by setting
--    app.retention_purge = 'on' for the delete statement only. audit_log rows are never deleted.
-- 3. admin_activity_review_summary(): admin-only (aal2) 30-day summary and anomaly flags for the
--    monthly log review on /admin/activity.
-- 4. my_sign_in_history(): returns the signed-in user's own last 10 sign-in, MFA and sign-out
--    events for /account.

-- ---------------------------------------------------------------------------
-- 1. Log retention setting (one-row config table)
-- ---------------------------------------------------------------------------

create table log_retention (
  setting_key               text primary key default 'default' check (setting_key = 'default'),
  access_events_keep_months int check (
    access_events_keep_months is null
    or access_events_keep_months between 1 and 120
  ),
  updated_by                uuid references app_users,
  updated_at                timestamptz not null default now()
);

comment on table log_retention is 'Single-row retention setting for access_events (null = keep everything; audit_log is never purged; decision 219).';

-- Seed the single default row before attaching the audit trigger so fresh databases start clean.
insert into log_retention (setting_key, access_events_keep_months)
values ('default', null);

alter table log_retention enable row level security;

create policy log_retention_read on log_retention
  for select using ((select is_admin()));

create policy log_retention_super_update on log_retention
  for update using ((select my_role()) = 'super_admin')
  with check ((select my_role()) = 'super_admin');

create or replace function log_retention_stamp() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce((select (me()).user_id), new.updated_by);
  return new;
end $$;

revoke execute on function log_retention_stamp() from public;
comment on function log_retention_stamp() is 'internal: stamps updated_at and updated_by on log_retention changes';

create trigger log_retention_stamp
  before update on log_retention
  for each row execute function log_retention_stamp();

create trigger log_retention_audit
  after insert or update or delete on log_retention
  for each row execute function audit_row('setting_key');

-- ---------------------------------------------------------------------------
-- 2. Server-only nightly retention purge (access_events only; never audit_log)
-- ---------------------------------------------------------------------------

create or replace function purge_expired_access_events(p_batch int default 5000)
returns int
language plpgsql
security definer
set search_path = public, pg_temp as $$
declare
  v_keep_months int;
  v_limit int := least(greatest(coalesce(p_batch, 5000), 1), 50000);
  v_cutoff timestamptz;
  v_deleted int := 0;
begin
  select access_events_keep_months into v_keep_months
    from log_retention
   where setting_key = 'default';

  if v_keep_months is null then
    return 0;
  end if;

  v_cutoff := now() - make_interval(months => v_keep_months);

  -- Local to this transaction only; immediately turned back off after the delete.
  perform set_config('app.retention_purge', 'on', true);
  begin
    with doomed as (
      select event_id
        from access_events
       where at < v_cutoff
       order by at asc, event_id asc
       limit v_limit
    )
    delete from access_events a
     using doomed d
     where a.event_id = d.event_id;

    get diagnostics v_deleted = row_count;
  exception when others then
    perform set_config('app.retention_purge', 'off', true);
    raise;
  end;
  perform set_config('app.retention_purge', 'off', true);

  return v_deleted;
end $$;

revoke execute on function purge_expired_access_events(int) from public;
comment on function purge_expired_access_events(int) is 'internal: nightly retention purge of old access_events rows';

-- ---------------------------------------------------------------------------
-- 3. Monthly review summary and anomaly flags (admins with aal2 only)
-- ---------------------------------------------------------------------------

create or replace function admin_activity_review_summary(
  p_days int default 30,
  p_file_opens_per_hour int default 50,
  p_refused_per_day int default 10,
  p_large_export_rows int default 1000
) returns table (
  window_from date,
  window_to date,
  sign_ins bigint,
  distinct_people bigint,
  refused_sign_ins bigint,
  mfa_failures bigint,
  file_opens bigint,
  file_downloads bigint,
  file_previews bigint,
  exports bigint,
  flag_file_bursts jsonb,
  flag_refused_bursts jsonb,
  flag_large_exports jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_temp as $$
declare
  v_days int := least(greatest(coalesce(p_days, 30), 1), 365);
  v_file_limit int := greatest(coalesce(p_file_opens_per_hour, 50), 1);
  v_refused_limit int := greatest(coalesce(p_refused_per_day, 10), 1);
  v_export_limit int := greatest(coalesce(p_large_export_rows, 1000), 1);
  v_to date := kinshasa_today();
  v_from date := v_to - (v_days - 1);
  v_since timestamptz := (v_from::timestamp) at time zone 'Africa/Kinshasa';
  v_until timestamptz := ((v_to + 1)::timestamp) at time zone 'Africa/Kinshasa';
begin
  if not (select coalesce(is_admin(), false)) then
    return;
  end if;

  return query
  with recent as (
    select e.event_id, e.at, e.event_type, e.user_id, e.email_hash, e.object_type, e.detail
      from access_events e
     where e.at >= v_since
       and e.at < v_until
  ),
  totals as (
    select
      count(*) filter (where event_type = 'sign_in') as sign_ins,
      count(distinct user_id) filter (where event_type = 'sign_in' and user_id is not null) as distinct_people,
      count(*) filter (where event_type = 'sign_in_refused') as refused_sign_ins,
      count(*) filter (where event_type = 'mfa_failed') as mfa_failures,
      count(*) filter (where event_type in ('file_open', 'file_preview')) as file_opens,
      count(*) filter (where event_type = 'file_open') as file_downloads,
      count(*) filter (where event_type = 'file_preview') as file_previews,
      count(*) filter (where event_type = 'export') as exports
    from recent
  ),
  file_bursts as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'user_id', b.user_id,
        'actor_name', b.actor_name,
        'hour_utc', to_char(b.hour_bucket at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'day_kinshasa', to_char((b.hour_bucket at time zone 'Africa/Kinshasa')::date, 'YYYY-MM-DD'),
        'count', b.cnt
      )
      order by b.cnt desc, b.hour_bucket desc
    ), '[]'::jsonb) as items
    from (
      select
        r.user_id,
        coalesce(p.full_name, u.email) as actor_name,
        date_trunc('hour', r.at at time zone 'UTC') at time zone 'UTC' as hour_bucket,
        count(*)::int as cnt
      from recent r
      left join app_users u on u.user_id = r.user_id
      left join people p on p.person_id = u.person_id
      where r.event_type in ('file_open', 'file_preview')
        and r.user_id is not null
      group by r.user_id, coalesce(p.full_name, u.email), date_trunc('hour', r.at at time zone 'UTC')
      having count(*) > v_file_limit
      order by count(*) desc, date_trunc('hour', r.at at time zone 'UTC') desc
      limit 20
    ) b
  ),
  refused_bursts as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'hash_prefix', left(b.email_hash, 8),
        'day_kinshasa', to_char(b.day_kinshasa, 'YYYY-MM-DD'),
        'count', b.cnt
      )
      order by b.cnt desc, b.day_kinshasa desc
    ), '[]'::jsonb) as items
    from (
      select
        r.email_hash,
        (r.at at time zone 'Africa/Kinshasa')::date as day_kinshasa,
        count(*)::int as cnt
      from recent r
      where r.event_type = 'sign_in_refused'
        and r.email_hash is not null
      group by r.email_hash, (r.at at time zone 'Africa/Kinshasa')::date
      having count(*) > v_refused_limit
      order by count(*) desc, (r.at at time zone 'Africa/Kinshasa')::date desc
      limit 20
    ) b
  ),
  large_exports as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'event_id', b.event_id,
        'at', to_char(b.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'day_kinshasa', to_char((b.at at time zone 'Africa/Kinshasa')::date, 'YYYY-MM-DD'),
        'user_id', b.user_id,
        'actor_name', b.actor_name,
        'object_type', b.object_type,
        'rows', b.export_rows
      )
      order by b.export_rows desc, b.at desc
    ), '[]'::jsonb) as items
    from (
      select
        r.event_id,
        r.at,
        r.user_id,
        coalesce(p.full_name, u.email) as actor_name,
        r.object_type,
        (r.detail ->> 'rows')::bigint as export_rows
      from recent r
      left join app_users u on u.user_id = r.user_id
      left join people p on p.person_id = u.person_id
      where r.event_type = 'export'
        and (r.detail ->> 'rows') ~ '^\d+$'
        and (r.detail ->> 'rows')::bigint > v_export_limit
      order by (r.detail ->> 'rows')::bigint desc, r.at desc
      limit 20
    ) b
  )
  select
    v_from,
    v_to,
    t.sign_ins,
    t.distinct_people,
    t.refused_sign_ins,
    t.mfa_failures,
    t.file_opens,
    t.file_downloads,
    t.file_previews,
    t.exports,
    fb.items,
    rb.items,
    le.items
  from totals t
  cross join file_bursts fb
  cross join refused_bursts rb
  cross join large_exports le;
end $$;

comment on function admin_activity_review_summary(int, int, int, int) is 'Admin-only 30-day access summary and anomaly flags for monthly log review (decision 219).';

-- ---------------------------------------------------------------------------
-- 4. Self-service sign-in history (signed-in user's own events only)
-- ---------------------------------------------------------------------------

create or replace function my_sign_in_history(p_limit int default 10)
returns table (
  at timestamptz,
  event_type text,
  ip_prefix text,
  user_agent text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp as $$
declare
  v_me uuid := (select (me()).user_id);
  v_limit int := least(greatest(coalesce(p_limit, 10), 1), 20);
begin
  if v_me is null then
    return;
  end if;

  return query
  select e.at, e.event_type, e.ip_prefix, e.user_agent
    from access_events e
   where e.user_id = v_me
     and e.event_type in ('sign_in', 'mfa_passed', 'mfa_failed', 'sign_out')
   order by e.at desc, e.event_id desc
   limit v_limit;
end $$;

comment on function my_sign_in_history(int) is 'Returns the signed-in user''s own recent sign-in, MFA and sign-out events (decision 220).';
