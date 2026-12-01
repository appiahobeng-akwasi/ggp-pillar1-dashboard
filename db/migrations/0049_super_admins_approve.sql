-- 0049: super administrators approve like programme administrators (decision 188).
--
-- Until now a super administrator could approve only through break-glass, with a reason, and saw
-- nothing in Approvals: the account was kept out of everyday approvals as the system's technical
-- owner. The programme's super administrators (the Project Lead among them) are programme people
-- who will be asked to approve every week, so they now:
--   - see in Approvals every update they may approve, and are told when one is waiting;
--   - are offered in the Send to list, and are the backup for an update sent to someone else, as a
--     programme administrator is;
--   - approve without break-glass. Four-eyes still holds: never their own update, nor one entered
--     for them.
-- Break-glass stays theirs alone, for what the usual rules refuse, always with a reason, and is
-- logged as before. Each function below is the current one with only these rules changed; the
-- chosen-approver guard (0041) lets a super administrator act as the backup too.

create or replace function user_may_approve(p_user uuid, p_submission uuid, p_break_glass boolean default false) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u app_users;
  s submissions;
  r jsonb;
begin
  select * into u from app_users where user_id = p_user and is_active;
  select * into s from submissions where submission_id = p_submission;
  if u.user_id is null or s.submission_id is null or s.status <> 'proposed' then return false; end if;
  -- Break-glass: a super administrator may approve anything, their own included, with a reason.
  if u.app_role = 'super_admin' and p_break_glass then return true; end if;
  if s.submitted_by = u.user_id or s.on_behalf_of_person_id is not distinct from u.person_id then return false; end if;
  -- Sent to someone in particular: that person, or an administrator (programme or super) as the backup.
  if s.assigned_approver is not null and s.assigned_approver <> u.user_id and u.app_role not in ('programme_admin', 'super_admin') then return false; end if;
  if coalesce(jsonb_typeof(s.payload -> 'rows'), '') <> 'array' then return false; end if;
  for r in select value from jsonb_array_elements(s.payload -> 'rows') loop
    if row_on_behalf(r, s) is not distinct from u.person_id then return false; end if;
    if not user_can_approve_row(u.user_id, r ->> 'entity', package_row_reforms(r, s.payload -> 'rows')) then return false; end if;
  end loop;
  return true;
end $$;

create or replace function approve_submission(p_submission uuid, p_note text default null, p_break_glass boolean default false, p_run uuid default null)
returns submissions language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me app_users := me();
  s submissions;
  run dq_runs;
  v_note text := nullif(trim(p_note), '');
begin
  if v_me.user_id is null then perform workflow_error('W05', null, null, null, 'only an active user can approve'); end if;
  select * into s from submissions where submission_id = p_submission for update;
  if not found then perform workflow_error('W01', null, 'submission_id', p_submission::text, 'submission not found'); end if;
  if s.status <> 'proposed' then perform workflow_error('W02', null, 'status', s.status, 'only a proposed submission can be approved'); end if;
  if p_run is not null and s.dq_run_id is distinct from p_run then
    perform workflow_error('W02', null, 'dq_run_id', s.dq_run_id::text, 'the update was sent again after you opened it; read it again');
  end if;

  select * into run from dq_runs where dq_run_id = s.dq_run_id;
  if run.dq_run_id is null or run.submission_id <> s.submission_id or run.outcome <> 'pass'
     or run.ruleset_version is distinct from (select ruleset_version from dq_rulesets where is_current) then
    perform workflow_error('W03', null, 'dq_run_id', s.dq_run_id::text, 'the submission has no passing gate run on the current rule set');
  end if;

  -- A super administrator approves like a programme administrator (decision 188). Break-glass is
  -- theirs alone, for what the usual rules would refuse (their own update), and always needs a reason.
  if p_break_glass then
    if v_me.app_role <> 'super_admin' then
      perform workflow_error('W05', null, 'break_glass', null, 'only super_admin may use break-glass');
    end if;
    if v_note is null then
      perform workflow_error('W06', null, 'break_glass', null, 'break-glass needs a reason');
    end if;
  end if;

  -- Four-eyes: not the submitter, and not the person the submission was entered for.
  if not p_break_glass and (v_me.user_id = s.submitted_by or v_me.person_id is not distinct from s.on_behalf_of_person_id) then
    perform workflow_error('W04', null, 'submitted_by', s.submitted_by::text, 'you cannot approve your own submission');
  end if;

  perform apply_submission(s.submission_id, v_me.user_id);

  -- The approval itself is the approver's action.
  perform set_config('app.actor_user_id', v_me.user_id::text, true);
  perform set_config('app.on_behalf_of', '', true);
  update submissions
     set status = 'applied', reviewer = v_me.user_id, reviewed_at = now(), review_note = v_note, applied_at = now(),
         break_glass = p_break_glass, break_glass_reason = case when p_break_glass then v_note end
   where submission_id = s.submission_id
  returning * into s;
  perform notify_submitter(s, 'submission_approved');

  perform set_config('app.actor_user_id', '', true);
  perform set_config('app.submission_id', '', true);
  return s;
end $$;

create or replace function approver_candidates(p_rows jsonb, p_on_behalf uuid default null)
returns table (user_id uuid, full_name text, app_role text, institution text)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.user_id, p.full_name, u.app_role, coalesce(i.acronym, i.name)
    from app_users u
    join people p on p.person_id = u.person_id
    left join institutions i on i.institution_id = p.institution_id
   where is_internal()
     and u.is_active
     and u.app_role in ('super_admin', 'programme_admin', 'reform_lead', 'merl_officer')
     and u.user_id is distinct from (select (me()).user_id)
     and u.person_id is distinct from p_on_behalf
     and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0
     and not exists (
       select 1 from jsonb_array_elements(p_rows) r
        where not user_can_approve_row(u.user_id, r.value ->> 'entity', package_row_reforms(r.value, p_rows)))
   order by lower(p.full_name)
$$;

create or replace function notify_approvers(p_submission uuid) returns int
language sql security definer set search_path = public, pg_temp as $$
  with s as (select assigned_approver from submissions where submission_id = p_submission),
  chosen as (select (select assigned_approver from s) as user_id
              where (select assigned_approver from s) is not null
                and user_may_approve((select assigned_approver from s), p_submission)),
  sent as (
    insert into notification_log (kind, person_id, channel, object_type, object_id, status)
    select 'approval_needed', u.person_id, 'in_app', 'submission', p_submission::text, 'queued'
      from app_users u
     where u.is_active and u.app_role in ('super_admin', 'programme_admin', 'reform_lead', 'merl_officer')
       and case when exists (select 1 from chosen) then u.user_id = (select user_id from chosen)
                else user_may_approve(u.user_id, p_submission) end
    on conflict do nothing
    returning 1)
  select count(*)::int from sent
$$;

create or replace function submissions_chosen_approver_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.assigned_approver is not null and new.assigned_approver = new.submitted_by then
    perform workflow_error('W11', null, 'assigned_approver', null, 'you cannot send an update to yourself for approval');
  end if;
  if tg_op = 'UPDATE' and new.assigned_approver is distinct from old.assigned_approver
     and new.status <> 'draft' and not is_privileged_session() then
    perform workflow_error('W11', null, 'assigned_approver', null, 'who approves an update can be chosen only while it is a draft');
  end if;
  if tg_op = 'UPDATE' and old.status = 'proposed' and new.status in ('applied', 'approved', 'returned')
     and old.assigned_approver is not null and new.reviewer is distinct from old.assigned_approver
     and not coalesce(new.break_glass, false)
     and not exists (select 1 from app_users u where u.user_id = new.reviewer and u.app_role in ('programme_admin', 'super_admin')) then
    perform workflow_error('W11', null, 'assigned_approver', old.assigned_approver::text,
                           'this update was sent to someone else for approval; only they or an administrator may act on it');
  end if;
  return new;
end $$;
