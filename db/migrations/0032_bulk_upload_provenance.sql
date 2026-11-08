-- Only the application server records a bulk workbook and its inspection result.
-- Historical rows have no trustworthy way to establish who supplied their storage key.
alter table upload_batches add column workbook_info jsonb;
drop policy ub_insert_own on upload_batches;

alter policy sub_insert_own on submissions with check (
  submitted_by = (select me()).user_id
  and (select my_role()) in ('super_admin', 'programme_admin', 'reform_lead', 'contributor', 'merl_officer')
  and (route = 'web_form' or (route = 'on_behalf' and (select my_role()) in ('super_admin', 'programme_admin')))
  and batch_id is null
);

create or replace function review_files(p_submission uuid)
returns table (kind text, label text, file_path text)
language sql stable security definer set search_path = public as $$
  select x.kind, x.label, x.file_path from (
    select 'evidence'::text as kind, r -> 'fields' ->> 'title' as label, r -> 'fields' ->> 'file_path' as file_path
      from submissions s, jsonb_array_elements(s.payload -> 'rows') r
     where s.submission_id = p_submission and r ->> 'entity' = 'evidence_item' and r -> 'fields' ->> 'file_path' is not null
       and payload_file_allowed(r -> 'fields' ->> 'file_path', s.submitted_by, nullif(trim(r ->> 'id'), ''))
    union all
    select 'instruction', u.file_name, u.file_path
      from submissions s join evidence_uploads u on u.upload_id = s.instruction_upload_id and u.uploaded_by = s.submitted_by
     where s.submission_id = p_submission
    union all
    select 'original', b.file_name, b.file_path
      from submissions s join upload_batches b on b.batch_id = s.batch_id and b.uploaded_by = s.submitted_by
     where s.submission_id = p_submission and s.route = 'bulk_upload' and b.workbook_info is not null
  ) x
  where may_see_submission_detail(p_submission)
$$;
