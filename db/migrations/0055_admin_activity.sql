-- 0055: admin activity page read functions and indexes (decision 217).
--
-- Supports /admin/activity (Changes, Sign-ins, Files and exports) and /admin/activity.csv with
-- keyset pagination on (at desc, id desc). Every read function is security definer with a fixed
-- search_path and checks is_admin() itself, returning zero rows or zero count to non-admins and
-- to administrators who have not completed multi-factor sign-in (aal2).

-- Composite indexes for keyset-paginated and filtered queries on audit_log.
create index if not exists audit_log_at_id_idx
  on audit_log (at desc, audit_id desc);

create index if not exists audit_log_actor_at_idx
  on audit_log (actor_user_id, at desc, audit_id desc)
  where actor_user_id is not null;

create index if not exists audit_log_table_at_idx
  on audit_log (table_name, at desc, audit_id desc);

create index if not exists audit_log_action_at_idx
  on audit_log (action, at desc, audit_id desc);

-- Works out which reform(s) an audit_log entry belongs to, when one can be determined.
create or replace function audit_row_reforms(
  p_table text,
  p_record_id text,
  p_before jsonb,
  p_after jsonb
) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_rec jsonb := coalesce(p_after, p_before, '{}'::jsonb);
  v_direct text := nullif(v_rec ->> 'reform_id', '');
  v_entity text;
  v_reforms text[];
begin
  if p_table = 'reforms' and nullif(p_record_id, '') is not null then
    return array[p_record_id];
  end if;
  if v_direct is not null then
    return array[v_direct];
  end if;
  if p_table = 'submissions' and jsonb_typeof(v_rec -> 'reform_ids') = 'array' then
    select coalesce(array_agg(distinct elem order by elem), '{}')
      into v_reforms
      from jsonb_array_elements_text(v_rec -> 'reform_ids') as elem
     where nullif(elem, '') is not null;
    return coalesce(v_reforms, '{}');
  end if;
  if p_table in ('risk_links', 'decision_links', 'adaptation_links', 'evidence_links', 'escalations') then
    return coalesce(parent_reforms(v_rec ->> 'object_type', v_rec ->> 'object_id'), '{}');
  end if;
  v_entity := case p_table
    when 'workstreams' then 'workstream'
    when 'deliverables' then 'deliverable'
    when 'activities' then 'activity'
    when 'milestones' then 'milestone'
    when 'reform_stages' then 'reform_stage'
    when 'risks' then 'risk'
    when 'decisions' then 'decision'
    when 'actions' then 'action'
    when 'adaptations' then 'adaptation'
    when 'evidence_items' then 'evidence_item'
    when 'indicators' then 'indicator'
    when 'indicator_values' then 'indicator_value'
    when 'readiness_assessments' then 'readiness_assessment'
    else null
  end;
  if v_entity is not null then
    v_reforms := parent_reforms(v_entity, p_record_id);
    if cardinality(v_reforms) > 0 then
      return v_reforms;
    end if;
    -- Fallback for deleted or unlinked child records that carry a parent ID in their JSON.
    if p_table = 'deliverables' and nullif(v_rec ->> 'workstream_id', '') is not null then
      return coalesce(parent_reforms('workstream', v_rec ->> 'workstream_id'), '{}');
    end if;
    if p_table in ('activities', 'milestones') and nullif(v_rec ->> 'deliverable_id', '') is not null then
      return coalesce(parent_reforms('deliverable', v_rec ->> 'deliverable_id'), '{}');
    end if;
    if p_table = 'actions' and nullif(v_rec ->> 'source_type', '') is not null and nullif(v_rec ->> 'source_id', '') is not null then
      return coalesce(parent_reforms(v_rec ->> 'source_type', v_rec ->> 'source_id'), '{}');
    end if;
  end if;
  return '{}';
end $$;

revoke execute on function audit_row_reforms(text, text, jsonb, jsonb) from public;
comment on function audit_row_reforms(text, text, jsonb, jsonb) is 'internal: resolves the reforms touched by an audit_log entry';

-- Works out which reform(s) an access_events entry relates to, when one can be determined.
create or replace function access_event_reforms(
  p_object_type text,
  p_object_id text
) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_reforms text[];
begin
  if p_object_type = 'evidence' and nullif(p_object_id, '') is not null then
    return coalesce(object_reforms('evidence_item', p_object_id), '{}');
  end if;
  if p_object_type in ('submission_file', 'upload_gaps_export')
     and p_object_id is not null
     and p_object_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    select coalesce(s.reform_ids, '{}') into v_reforms
      from submissions s
     where s.submission_id = p_object_id::uuid;
    return coalesce(v_reforms, '{}');
  end if;
  return '{}';
end $$;

revoke execute on function access_event_reforms(text, text) from public;
comment on function access_event_reforms(text, text) is 'internal: resolves the reforms touched by an access_events entry';

-- Changes tab (audit_log) with keyset pagination on (at desc, audit_id desc).
create or replace function admin_activity_changes(
  p_person uuid default null,
  p_table text default null,
  p_record_id text default null,
  p_action text default null,
  p_reform text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_cursor_at timestamptz default null,
  p_cursor_id bigint default null,
  p_limit int default 50
) returns table (
  audit_id bigint,
  at timestamptz,
  table_name text,
  record_id text,
  action text,
  before_data jsonb,
  after_data jsonb,
  actor_user_id uuid,
  actor_name text,
  on_behalf_of_person_id uuid,
  on_behalf_name text,
  submission_id uuid,
  reform_ids text[]
)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.audit_id,
         a.at,
         a.table_name,
         a.record_id,
         a.action,
         a.before as before_data,
         a.after as after_data,
         a.actor_user_id,
         coalesce(p.full_name, u.email) as actor_name,
         a.on_behalf_of_person_id,
         pb.full_name as on_behalf_name,
         a.submission_id,
         audit_row_reforms(a.table_name, a.record_id, a.before, a.after) as reform_ids
    from audit_log a
    left join app_users u on u.user_id = a.actor_user_id
    left join people p on p.person_id = u.person_id
    left join people pb on pb.person_id = a.on_behalf_of_person_id
   where (select coalesce(is_admin(), false))
     and (p_person is null or a.actor_user_id = p_person)
     and (p_table is null or a.table_name = p_table)
     and (p_record_id is null or position(lower(p_record_id) in lower(a.record_id)) > 0)
     and (p_action is null or a.action = p_action)
     and (p_from is null or a.at >= p_from)
     and (p_to is null or a.at < p_to)
     and (p_reform is null or p_reform = any(audit_row_reforms(a.table_name, a.record_id, a.before, a.after)))
     and (p_cursor_at is null or p_cursor_id is null or (a.at, a.audit_id) < (p_cursor_at, p_cursor_id))
   order by a.at desc, a.audit_id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 10000)
$$;

comment on function admin_activity_changes(uuid, text, text, text, text, timestamptz, timestamptz, timestamptz, bigint, int) is
  'Lists filtered audit_log rows for administrators with MFA (aal2), keyset-paginated (decision 217).';

create or replace function admin_activity_changes_count(
  p_person uuid default null,
  p_table text default null,
  p_record_id text default null,
  p_action text default null,
  p_reform text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when (select coalesce(is_admin(), false)) then (
      select count(*)::bigint
        from audit_log a
       where (p_person is null or a.actor_user_id = p_person)
         and (p_table is null or a.table_name = p_table)
         and (p_record_id is null or position(lower(p_record_id) in lower(a.record_id)) > 0)
         and (p_action is null or a.action = p_action)
         and (p_from is null or a.at >= p_from)
         and (p_to is null or a.at < p_to)
         and (p_reform is null or p_reform = any(audit_row_reforms(a.table_name, a.record_id, a.before, a.after)))
    )
    else 0::bigint
  end
$$;

comment on function admin_activity_changes_count(uuid, text, text, text, text, timestamptz, timestamptz) is
  'Counts filtered audit_log rows for administrators with MFA (aal2) (decision 217).';

-- Sign-ins and Files/exports tabs (access_events) with keyset pagination on (at desc, event_id desc).
create or replace function admin_activity_access(
  p_group text,
  p_person uuid default null,
  p_event_type text default null,
  p_record_id text default null,
  p_reform text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_cursor_at timestamptz default null,
  p_cursor_id bigint default null,
  p_limit int default 50
) returns table (
  event_id bigint,
  at timestamptz,
  event_type text,
  user_id uuid,
  actor_name text,
  email_hash text,
  hash_attempts int,
  object_type text,
  object_id text,
  detail jsonb,
  ip_prefix text,
  user_agent text,
  reform_ids text[]
)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.event_id,
         e.at,
         e.event_type,
         e.user_id,
         coalesce(p.full_name, u.email) as actor_name,
         e.email_hash,
         case
           when e.event_type = 'sign_in_refused' and e.email_hash is not null then (
             select count(*)::int
               from access_events x
              where x.event_type = 'sign_in_refused'
                and x.email_hash = e.email_hash
           )
           else null
         end as hash_attempts,
         e.object_type,
         e.object_id,
         e.detail,
         e.ip_prefix,
         e.user_agent,
         access_event_reforms(e.object_type, e.object_id) as reform_ids
    from access_events e
    left join app_users u on u.user_id = e.user_id
    left join people p on p.person_id = u.person_id
   where (select coalesce(is_admin(), false))
     and (
       (p_group = 'sign_ins' and e.event_type in ('sign_in', 'sign_in_refused', 'sign_in_link_invalid', 'mfa_passed', 'mfa_failed', 'sign_out'))
       or (p_group = 'files' and e.event_type in ('file_open', 'file_preview', 'export'))
     )
     and (p_person is null or e.user_id = p_person)
     and (p_event_type is null or e.event_type = p_event_type)
     and (p_record_id is null or (e.object_id is not null and position(lower(p_record_id) in lower(e.object_id)) > 0))
     and (p_from is null or e.at >= p_from)
     and (p_to is null or e.at < p_to)
     and (p_reform is null or p_reform = any(access_event_reforms(e.object_type, e.object_id)))
     and (p_cursor_at is null or p_cursor_id is null or (e.at, e.event_id) < (p_cursor_at, p_cursor_id))
   order by e.at desc, e.event_id desc
   limit least(greatest(coalesce(p_limit, 50), 1), 10000)
$$;

comment on function admin_activity_access(text, uuid, text, text, text, timestamptz, timestamptz, timestamptz, bigint, int) is
  'Lists filtered access_events rows for administrators with MFA (aal2), keyset-paginated (decision 217).';

create or replace function admin_activity_access_count(
  p_group text,
  p_person uuid default null,
  p_event_type text default null,
  p_record_id text default null,
  p_reform text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when (select coalesce(is_admin(), false)) then (
      select count(*)::bigint
        from access_events e
       where (
         (p_group = 'sign_ins' and e.event_type in ('sign_in', 'sign_in_refused', 'sign_in_link_invalid', 'mfa_passed', 'mfa_failed', 'sign_out'))
         or (p_group = 'files' and e.event_type in ('file_open', 'file_preview', 'export'))
       )
         and (p_person is null or e.user_id = p_person)
         and (p_event_type is null or e.event_type = p_event_type)
         and (p_record_id is null or (e.object_id is not null and position(lower(p_record_id) in lower(e.object_id)) > 0))
         and (p_from is null or e.at >= p_from)
         and (p_to is null or e.at < p_to)
         and (p_reform is null or p_reform = any(access_event_reforms(e.object_type, e.object_id)))
    )
    else 0::bigint
  end
$$;

comment on function admin_activity_access_count(text, uuid, text, text, text, timestamptz, timestamptz) is
  'Counts filtered access_events rows for administrators with MFA (aal2) (decision 217).';
