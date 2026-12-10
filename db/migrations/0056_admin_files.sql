-- 0056: admin files page read functions, batch/publication download lookups and indexes (decision 218).
--
-- Unions every table that holds stored files (evidence_items including web links, unlinked
-- evidence_uploads, upload_batches, and publications with file_path). review_packs holds JSON
-- only and renders HTML on demand (decision 53), so it has no file_path column.
-- Every public-facing function is security definer with a fixed search_path and checks is_admin()
-- itself, returning zero rows to non-admins and to administrators without MFA (aal2).

create index if not exists evidence_items_created_at_idx
  on evidence_items (created_at desc, evidence_id desc)
  where file_path is not null or external_url is not null;

create index if not exists evidence_uploads_created_at_idx
  on evidence_uploads (created_at desc, upload_id desc);

create index if not exists evidence_uploads_file_path_idx
  on evidence_uploads (file_path);

create index if not exists upload_batches_uploaded_at_idx
  on upload_batches (uploaded_at desc, batch_id desc);

-- Maps a stored file's MIME type, path extension or external URL to one plain-language category.
create or replace function admin_file_type(
  p_mime text,
  p_path text,
  p_external_url text default null
) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
declare
  v_mime text := lower(coalesce(nullif(trim(p_mime), ''), ''));
  v_path text := lower(coalesce(nullif(trim(p_path), ''), ''));
begin
  if v_path = '' and nullif(trim(coalesce(p_external_url, '')), '') is not null then
    return 'web_link';
  end if;
  if v_mime = 'application/pdf' or v_path ~ '\.pdf$' then
    return 'pdf';
  end if;
  if v_mime like 'image/%' or v_path ~ '\.(png|jpe?g|webp|gif)$' then
    return 'image';
  end if;
  if v_mime in (
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword'
  ) or v_path ~ '\.docx?$' then
    return 'word';
  end if;
  if v_mime in (
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'text/csv'
  ) or v_path ~ '\.(xlsx?|csv)$' then
    return 'spreadsheet';
  end if;
  return 'other';
end $$;

revoke execute on function admin_file_type(text, text, text) from public;
comment on function admin_file_type(text, text, text) is 'internal: classifies a stored file into pdf, image, word, spreadsheet, web_link or other';

-- Internal union across every table that holds stored files or evidence web links.
create or replace function admin_files_source()
returns table (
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
  -- 1. Approved evidence items with a stored file or an external web link.
  select 'evidence'::text as kind,
         e.evidence_id as item_id,
         'evidence:' || e.evidence_id as sort_key,
         e.title,
         coalesce(
           (select u.file_name from evidence_uploads u where u.file_path = e.file_path order by u.created_at desc limit 1),
           nullif(regexp_replace(coalesce(e.file_path, ''), '^.*/', ''), ''),
           e.external_url
         ) as file_name,
         e.file_mime,
         admin_file_type(e.file_mime, e.file_path, e.external_url) as file_type,
         e.file_bytes,
         e.file_sha256,
         (e.file_path is not null) as has_file,
         (e.file_path is null and e.external_url is not null) as is_web_link,
         e.uploaded_by,
         coalesce(p.full_name, au.email, e.uploaded_by_text) as uploader_name,
         e.created_at as uploaded_at,
         e.access_level,
         e.validation_status,
         coalesce(
           (select jsonb_agg(
              jsonb_build_object('object_type', l.object_type, 'object_id', l.object_id)
              order by l.object_type, l.object_id
            )
              from evidence_links l
             where l.evidence_id = e.evidence_id),
           '[]'::jsonb
         ) as linked_records,
         coalesce(object_reforms('evidence_item', e.evidence_id), '{}') as reform_ids
    from evidence_items e
    left join app_users au on au.user_id = e.uploaded_by
    left join people p on p.person_id = au.person_id
   where e.file_path is not null or e.external_url is not null

  union all

  -- 2. Uploaded files not yet approved into evidence_items (includes on-behalf instruction files).
  select 'upload'::text as kind,
         u.upload_id::text as item_id,
         'upload:' || u.upload_id::text as sort_key,
         u.file_name as title,
         u.file_name,
         u.file_mime,
         admin_file_type(u.file_mime, u.file_path, null) as file_type,
         u.file_bytes,
         u.file_sha256,
         true as has_file,
         false as is_web_link,
         u.uploaded_by,
         coalesce(p.full_name, au.email) as uploader_name,
         u.created_at as uploaded_at,
         null::text as access_level,
         null::text as validation_status,
         coalesce(
           (select jsonb_agg(
              jsonb_build_object('object_type', 'submission', 'object_id', s.submission_id::text)
              order by s.created_at desc
            )
              from submissions s
             where s.instruction_upload_id = u.upload_id
                or (
                  s.submitted_by = u.uploaded_by
                  and jsonb_typeof(s.payload -> 'rows') = 'array'
                  and exists (
                    select 1
                      from jsonb_array_elements(s.payload -> 'rows') as row_el
                     where row_el -> 'fields' ->> 'file_path' = u.file_path
                  )
                )),
           '[]'::jsonb
         ) as linked_records,
         coalesce(
           (select array_agg(distinct r order by r)
              from submissions s,
                   unnest(coalesce(s.reform_ids, '{}')) as r
             where s.instruction_upload_id = u.upload_id
                or (
                  s.submitted_by = u.uploaded_by
                  and jsonb_typeof(s.payload -> 'rows') = 'array'
                  and exists (
                    select 1
                      from jsonb_array_elements(s.payload -> 'rows') as row_el
                     where row_el -> 'fields' ->> 'file_path' = u.file_path
                  )
                )),
           '{}'
         ) as reform_ids
    from evidence_uploads u
    left join app_users au on au.user_id = u.uploaded_by
    left join people p on p.person_id = au.person_id
   where not exists (
     select 1 from evidence_items e where e.file_path = u.file_path
   )

  union all

  -- 3. Original Excel/CSV bulk upload workbooks kept for audit.
  select 'batch'::text as kind,
         b.batch_id::text as item_id,
         'batch:' || b.batch_id::text as sort_key,
         b.file_name as title,
         b.file_name,
         case
           when lower(b.file_name) like '%.csv' then 'text/csv'
           when lower(b.file_name) like '%.xlsx' then 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
           when lower(b.file_name) like '%.xls' then 'application/vnd.ms-excel'
           else null
         end as file_mime,
         admin_file_type(null, coalesce(b.file_path, b.file_name), null) as file_type,
         b.file_bytes,
         b.file_sha256,
         true as has_file,
         false as is_web_link,
         b.uploaded_by,
         coalesce(p.full_name, au.email) as uploader_name,
         b.uploaded_at,
         null::text as access_level,
         null::text as validation_status,
         coalesce(
           (select jsonb_agg(
              jsonb_build_object('object_type', 'submission', 'object_id', s.submission_id::text)
              order by s.created_at desc
            )
              from submissions s
             where s.batch_id = b.batch_id),
           '[]'::jsonb
         ) as linked_records,
         coalesce(
           (select array_agg(distinct r order by r)
              from submissions s,
                   unnest(coalesce(s.reform_ids, '{}')) as r
             where s.batch_id = b.batch_id),
           '{}'
         ) as reform_ids
    from upload_batches b
    left join app_users au on au.user_id = b.uploaded_by
    left join people p on p.person_id = au.person_id

  union all

  -- 4. Publications that carry a stored file_path.
  select 'publication'::text as kind,
         pub.publication_id as item_id,
         'publication:' || pub.publication_id as sort_key,
         pub.report_name as title,
         nullif(regexp_replace(pub.file_path, '^.*/', ''), '') as file_name,
         null::text as file_mime,
         admin_file_type(null, pub.file_path, null) as file_type,
         null::bigint as file_bytes,
         null::text as file_sha256,
         true as has_file,
         false as is_web_link,
         null::uuid as uploaded_by,
         pub.published_by as uploader_name,
         coalesce(pub.approval_date::timestamptz, pub.publication_date::timestamptz, '1970-01-01T00:00:00Z'::timestamptz) as uploaded_at,
         pub.access_level,
         null::text as validation_status,
         '[]'::jsonb as linked_records,
         '{}'::text[] as reform_ids
    from publications pub
   where pub.file_path is not null
$$;

revoke execute on function admin_files_source() from public;
comment on function admin_files_source() is 'internal: union of all stored files and evidence web links for admin_files';

-- Paginated, filtered list of every stored file and evidence web link (admins with MFA aal2 only).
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
   where (select coalesce(is_admin(), false))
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
  'Lists stored files and evidence web links across the platform for administrators with MFA (aal2), keyset-paginated (decision 218).';

-- Per-kind file counts and total byte sizes matching the active filters (admins with MFA aal2 only).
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
   where (select coalesce(is_admin(), false))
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
  'Returns matching file counts and total byte sizes by kind for administrators with MFA (aal2) (decision 218).';

-- Admin-only file lookup for bulk upload original workbooks (never accepts a storage path from the caller).
create or replace function admin_batch_file(p_batch uuid)
returns table (
  file_path text,
  file_name text
)
language sql stable security definer set search_path = public, pg_temp as $$
  select b.file_path, b.file_name
    from upload_batches b
   where (select coalesce(is_admin(), false))
     and b.batch_id = p_batch
$$;

comment on function admin_batch_file(uuid) is
  'Returns the storage path and file name of an upload batch for administrators with MFA (aal2) only (decision 218).';

-- Admin-only file lookup for stored publication files (never accepts a storage path from the caller).
create or replace function admin_publication_file(p_publication text)
returns table (
  file_path text,
  label text
)
language sql stable security definer set search_path = public, pg_temp as $$
  select pub.file_path, pub.report_name as label
    from publications pub
   where (select coalesce(is_admin(), false))
     and pub.publication_id = p_publication
     and pub.file_path is not null
$$;

comment on function admin_publication_file(text) is
  'Returns the storage path and label of a stored publication for administrators with MFA (aal2) only (decision 218).';
