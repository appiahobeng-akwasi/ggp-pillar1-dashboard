-- 0058: industry-standard hardening resolving open questions 86 and 87 (decisions 222 and 223).
--
-- 1. Least-privilege evidence-only access to /admin/files for MERL officers (NIST SP 800-53 AC-6,
--    ISO 27001:2022 A.5.15, decision 222):
--    - admin_files() and admin_files_summary() now allow is_admin() (all four kinds) OR
--      my_role() = 'merl_officer' (hard-scoped inside Postgres to kind = 'evidence' only).
--    - admin_files_uploaders() returns uploader filter options scoped by role (all accounts for
--      admins; distinct evidence uploaders' names only for merl_officer, exposing no app_users
--      emails or roles).
--    - admin_batch_file() and admin_publication_file() remain strictly is_admin() only.
--
-- 2. Bounded 24-month default retention for access_events (UK GDPR Art. 5(1)(e), NCSC/ICO logging
--    guidance, PCI-DSS 4.0 Req. 10.5.1, two FCDO Annual Review cycles, decision 223):
--    - Sets log_retention.access_events_keep_months default to 24 and updates the default row from
--      null to 24 (preserving any explicit value already configured by a super administrator).
--    - audit_log remains permanent for the life of the system.

-- ---------------------------------------------------------------------------
-- 1. Scoped Files functions: admins (all kinds) + merl_officer (evidence only)
-- ---------------------------------------------------------------------------

create or replace function admin_files(
  p_q text default null,
  p_kind text default null,
  p_reform text default null,
  p_file_type text default null,
  p_uploaded_by uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_validation text default null,
  p_access text default null,
  p_cursor_at timestamptz default null,
  p_cursor_key text default null,
  p_limit int default 50
) returns table (
  kind text,
  item_id text,
  sort_key text,
  title text,
  file_name text,
  file_mime text,
  file_type text,
  file_bytes bigint,
  file_sha256 text,
  has_file boolean,
  is_web_link boolean,
  uploaded_by uuid,
  uploader_name text,
  uploaded_at timestamptz,
  access_level text,
  validation_status text,
  linked_records jsonb,
  reform_ids text[]
)
language sql stable security definer set search_path = public, pg_temp as $$
  select f.*
    from admin_files_source() f
   where (
           (select coalesce(is_admin(), false))
           or ((select my_role()) = 'merl_officer' and f.kind = 'evidence')
         )
     and (
       p_q is null
       or position(lower(p_q) in lower(coalesce(f.title, '') || ' ' || coalesce(f.file_name, '') || ' ' || f.item_id)) > 0
     )
     and (p_kind is null or f.kind = p_kind)
     and (p_reform is null or p_reform = any(f.reform_ids))
     and (p_file_type is null or f.file_type = p_file_type)
     and (p_uploaded_by is null or f.uploaded_by = p_uploaded_by)
     and (p_from is null or f.uploaded_at >= p_from)
     and (p_to is null or f.uploaded_at < p_to)
     and (p_validation is null or f.validation_status = p_validation)
     and (p_access is null or f.access_level = p_access)
     and (p_cursor_at is null or p_cursor_key is null or (f.uploaded_at, f.sort_key) < (p_cursor_at, p_cursor_key))
   order by f.uploaded_at desc, f.sort_key desc
   limit least(greatest(coalesce(p_limit, 50), 1), 10000)
$$;

comment on function admin_files(text, text, text, text, uuid, timestamptz, timestamptz, text, text, timestamptz, text, int) is
  'Lists stored files and evidence web links for aal2 admins (all kinds) and MERL officers (evidence only), keyset-paginated (decisions 218 and 222).';

create or replace function admin_files_summary(
  p_q text default null,
  p_kind text default null,
  p_reform text default null,
  p_file_type text default null,
  p_uploaded_by uuid default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_validation text default null,
  p_access text default null
) returns table (
  kind text,
  file_count bigint,
  total_bytes bigint
)
language sql stable security definer set search_path = public, pg_temp as $$
  select f.kind,
         count(*)::bigint as file_count,
         coalesce(sum(f.file_bytes), 0)::bigint as total_bytes
    from admin_files_source() f
   where (
           (select coalesce(is_admin(), false))
           or ((select my_role()) = 'merl_officer' and f.kind = 'evidence')
         )
     and (
       p_q is null
       or position(lower(p_q) in lower(coalesce(f.title, '') || ' ' || coalesce(f.file_name, '') || ' ' || f.item_id)) > 0
     )
     and (p_kind is null or f.kind = p_kind)
     and (p_reform is null or p_reform = any(f.reform_ids))
     and (p_file_type is null or f.file_type = p_file_type)
     and (p_uploaded_by is null or f.uploaded_by = p_uploaded_by)
     and (p_from is null or f.uploaded_at >= p_from)
     and (p_to is null or f.uploaded_at < p_to)
     and (p_validation is null or f.validation_status = p_validation)
     and (p_access is null or f.access_level = p_access)
   group by f.kind
   order by f.kind
$$;

comment on function admin_files_summary(text, text, text, text, uuid, timestamptz, timestamptz, text, text) is
  'Returns matching file counts and byte totals by kind for aal2 admins (all kinds) and MERL officers (evidence only) (decisions 218 and 222).';

create or replace function admin_files_uploaders()
returns table (
  user_id uuid,
  full_name text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if (select coalesce(is_admin(), false)) then
    return query
    select u.user_id, p.full_name
      from app_users u
      join people p on p.person_id = u.person_id
     order by lower(p.full_name), lower(u.email);
  elsif (select my_role()) = 'merl_officer' then
    return query
    select distinct u.user_id, p.full_name
      from evidence_items e
      join app_users u on u.user_id = e.uploaded_by
      join people p on p.person_id = u.person_id
     where e.file_path is not null or e.external_url is not null
     order by p.full_name;
  end if;
end $$;

comment on function admin_files_uploaders() is
  'Returns uploader filter options for /admin/files: all accounts for aal2 admins, distinct evidence uploaders (name only) for MERL officers, zero rows for others (decision 222).';

-- ---------------------------------------------------------------------------
-- 2. Bounded 24-month default retention for access_events (UK GDPR / FCDO)
-- ---------------------------------------------------------------------------

alter table log_retention
  alter column access_events_keep_months set default 24;

update log_retention
   set access_events_keep_months = 24
 where setting_key = 'default'
   and access_events_keep_months is null;
