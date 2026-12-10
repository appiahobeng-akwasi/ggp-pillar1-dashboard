-- 0054: append-only access event log and tamper protection (decisions 215 and 216).
--
-- Records sign-ins (successful and refused), multi-factor checks, sign-outs, file opens,
-- previews and exports. Writes go only through log_access_event() on the server connection.
-- Only administrators with multi-factor sign-in (aal2) can read access_events through RLS.
-- Both audit_log and access_events reject updates, deletes and truncates; only the scheduled
-- retention purge (which sets app.retention_purge = 'on' inside its own transaction) may delete
-- old rows from access_events. audit_log rows are never deleted.

create table access_events (
  event_id    bigserial primary key,
  at          timestamptz not null default now(),
  event_type  text not null check (event_type in (
    'sign_in',
    'sign_in_refused',
    'sign_in_link_invalid',
    'mfa_passed',
    'mfa_failed',
    'sign_out',
    'file_open',
    'file_preview',
    'export'
  )),
  user_id     uuid references app_users,
  -- For refused sign-ins only: SHA-256 hex of the lower-cased email. Never store raw unlisted emails.
  email_hash  text check (email_hash is null or email_hash ~ '^[0-9a-f]{64}$'),
  object_type text,
  object_id   text,
  detail      jsonb not null default '{}',
  -- Shortened network prefix: IPv4 /24 or IPv6 /48, for pattern spotting without household tracking.
  ip_prefix   text,
  -- Browser and operating system family only, at most 60 characters.
  user_agent  text check (user_agent is null or char_length(user_agent) <= 60)
);

comment on table access_events is 'Append-only log of sign-ins, MFA checks, sign-outs, file opens, previews and exports (decision 215).';

create index access_events_at_idx on access_events (at desc, event_id desc);
create index access_events_user_at_idx on access_events (user_id, at desc, event_id desc) where user_id is not null;
create index access_events_type_at_idx on access_events (event_type, at desc, event_id desc);
create index access_events_object_idx on access_events (object_type, object_id) where object_type is not null and object_id is not null;
create index access_events_email_hash_at_idx on access_events (email_hash, at desc) where email_hash is not null;

-- Row-level security: administrators read it; nobody inserts, updates or deletes directly.
alter table access_events enable row level security;
create policy access_events_read on access_events for select using ((select is_admin()));

-- Server-only writer. Revoked from public and marked internal so Supabase grants revoke it from
-- anon and authenticated too.
create or replace function log_access_event(
  p_type text,
  p_user uuid default null,
  p_email_hash text default null,
  p_object_type text default null,
  p_object_id text default null,
  p_detail jsonb default '{}'::jsonb,
  p_ip_prefix text default null,
  p_user_agent text default null
) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_id bigint;
begin
  insert into access_events (
    event_type, user_id, email_hash, object_type, object_id, detail, ip_prefix, user_agent
  )
  values (
    p_type,
    p_user,
    nullif(p_email_hash, ''),
    nullif(p_object_type, ''),
    nullif(p_object_id, ''),
    coalesce(p_detail, '{}'::jsonb),
    nullif(p_ip_prefix, ''),
    left(nullif(p_user_agent, ''), 60)
  )
  returning event_id into v_id;
  return v_id;
end $$;

revoke execute on function log_access_event(text, uuid, text, text, text, jsonb, text, text) from public;
comment on function log_access_event(text, uuid, text, text, text, jsonb, text, text) is 'internal: called by the server to record an access event';

-- Tamper protection (decision 216): neither audit_log nor access_events may be updated, deleted
-- or truncated. The sole exception is deleting old rows from access_events inside a transaction
-- that has set app.retention_purge = 'on' (used only by the scheduled retention purge function).
-- audit_log rows are kept for the life of the system and are never deleted.
create or replace function log_immutable() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_table_name = 'access_events'
     and tg_op = 'DELETE'
     and current_setting('app.retention_purge', true) = 'on' then
    return null;
  end if;
  raise exception 'L01: % entries cannot be changed or deleted', tg_table_name
    using errcode = '42501';
end $$;

revoke execute on function log_immutable() from public;
comment on function log_immutable() is 'internal: tamper protection for audit_log and access_events';

create trigger audit_log_immutable
  before update or delete on audit_log
  for each statement execute function log_immutable();

create trigger audit_log_no_truncate
  before truncate on audit_log
  for each statement execute function log_immutable();

create trigger access_events_immutable
  before update or delete on access_events
  for each statement execute function log_immutable();

create trigger access_events_no_truncate
  before truncate on access_events
  for each statement execute function log_immutable();
