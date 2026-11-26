-- Migration 0045: Evidence validation workflow and external URL support
-- (1) Extends v_evidence_register with external_url and rejection_reason so link-based evidence
--     can be opened and rejected items show why. Restricted evidence entries returned to
--     counterparts via counterpart_evidence() keep both fields NULL (decision 149).
-- (2) Adds validate_evidence() so MERL officers and administrators can validate or reject
--     evidence items with a full audit trail (spec 01 section 7.6).

create or replace view v_evidence_register with (security_invoker = on) as
  select evidence_id, title, evidence_type, evidence_date, source_institution, validation_status, access_level,
         pathway_stage, updated_at, file_path is not null as has_file,
         case when (select is_internal()) then external_url else null end as external_url,
         case when (select is_internal()) then rejection_reason else null end as rejection_reason
    from evidence_items
  union all
  select evidence_id, title, evidence_type, evidence_date, source_institution, validation_status, access_level,
         pathway_stage, updated_at, false,
         null::text, null::text
    from counterpart_evidence();

comment on view v_evidence_register is
  'The evidence entries the reader may read. Counterparts get restricted entries with no file, link or rejection reason (decision 149).';

-- MERL officers, programme admins and super admins may validate or reject evidence items.
-- Rejecting requires a plain-language reason. Every change is written to audit_log with the actor.
create or replace function validate_evidence(p_evidence_id text, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me app_users;
  v_reason text;
begin
  v_me := me();
  if v_me.user_id is null or v_me.app_role not in ('super_admin', 'programme_admin', 'merl_officer') then
    raise exception 'E10: not allowed to validate evidence';
  end if;
  if p_status not in ('validated', 'rejected', 'pending') then
    raise exception 'E11: invalid validation status';
  end if;
  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if p_status = 'rejected' and v_reason is null then
    raise exception 'E12: rejection reason is required';
  end if;

  perform set_config('app.actor_user_id', v_me.user_id::text, true);
  perform set_config('app.submission_id', '', true);
  perform set_config('app.on_behalf_of', '', true);

  update evidence_items
     set validation_status = p_status,
         validated_by = case when p_status = 'pending' then null else v_me.user_id end,
         validated_at = case when p_status = 'pending' then null else now() end,
         rejection_reason = case when p_status = 'rejected' then v_reason else null end,
         updated_at = now()
   where evidence_id = p_evidence_id;

  if not found then
    perform set_config('app.actor_user_id', '', true);
    raise exception 'E13: evidence item not found';
  end if;

  perform set_config('app.actor_user_id', '', true);
end $$;

comment on function validate_evidence(text, text, text) is
  'Mark an evidence item validated, rejected (with reason) or pending; MERL officers and administrators only, audited.';

revoke execute on function validate_evidence(text, text, text) from public;
