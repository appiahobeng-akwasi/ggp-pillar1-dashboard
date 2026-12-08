-- Migration 0053: tell the person who attached evidence when it is rejected.
-- Until now validate_evidence() changed the status and told nobody: the reason showed only to
-- someone who opened the item again. A rejection now queues an in-app notice to the person who
-- attached the file (it is emailed with the other notices that name someone, decision 171).
-- Nothing is sent when the person rejects their own evidence, or when the entry has no known
-- uploader (seeded entries).

alter table notification_log drop constraint notification_log_kind_check;
alter table notification_log add constraint notification_log_kind_check check (kind in (
  'due_soon','overdue','escalation','weekly_digest','approval_needed','submission_approved','submission_returned',
  'gate_rejected','stale_item','training_suggested','entered_on_behalf',
  'risk_review','pathway_stalled','follow_up_list','email_sent','error_alert','assigned','evidence_rejected'));

create or replace function validate_evidence(p_evidence_id text, p_status text, p_reason text default null)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me app_users;
  v_reason text;
  v_title text;
  v_uploader uuid;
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
   where evidence_id = p_evidence_id
   returning title, uploaded_by into v_title, v_uploader;

  if not found then
    perform set_config('app.actor_user_id', '', true);
    raise exception 'E13: evidence item not found';
  end if;

  perform set_config('app.actor_user_id', '', true);

  -- One notice per entry and day: a second rejection the same day replaces the reason and shows
  -- as unread again.
  if p_status = 'rejected' and v_uploader is not null and v_uploader <> v_me.user_id then
    insert into notification_log (kind, person_id, channel, object_type, object_id, status, detail)
    select 'evidence_rejected', u.person_id, 'in_app', 'evidence', p_evidence_id, 'queued',
           jsonb_build_object('title', v_title, 'reason', v_reason)
      from app_users u
     where u.user_id = v_uploader and u.is_active and u.person_id is not null
    on conflict (kind, person_id, object_type, object_id, coalesce(for_date, (sent_at at time zone 'UTC')::date))
    do update set detail = excluded.detail, read_at = null, sent_at = now();
  end if;
end $$;

comment on function validate_evidence(text, text, text) is
  'Mark an evidence item validated, rejected (with reason) or pending; MERL officers and administrators only, audited. A rejection tells the person who attached it.';
