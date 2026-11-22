-- 0041: the sender chooses who approves an update (decision 168).
--
-- When someone sends an update they pick, from a list, the person who should approve it. The
-- list offers only people who may approve every row of it, never the sender and never the person
-- it was entered for (approver_candidates()). Then:
--   * only that person is told an update is waiting (notify_approvers());
--   * only that person sees it in Approvals, and only they, or a programme administrator as the
--     backup when they are away, may approve or return it (user_may_approve() and the trigger
--     submissions_chosen_approver_guard). A super administrator's break-glass approval is unchanged;
--   * the choice can be made or changed only while the update is a draft, so it cannot be moved
--     to someone else once it is waiting.
-- An update sent with no choice (a bulk upload, or one sent before this) works as before: every
-- eligible approver is told and any of them may act. Plain Postgres.

alter table submissions add column assigned_approver uuid references app_users;
comment on column submissions.assigned_approver is
  'The approver the sender chose (decision 168). Only they, or a programme administrator, may approve or return it. Null: anyone eligible.';

-- Who may approve rows like these, for the list on the send form. The rows need not be saved yet:
-- the update card asks with the item it is about. Internal staff only (they already read people).
create or replace function approver_candidates(p_rows jsonb, p_on_behalf uuid default null)
returns table (user_id uuid, full_name text, app_role text, institution text)
language sql stable security definer set search_path = public, pg_temp as $$
  select u.user_id, p.full_name, u.app_role, coalesce(i.acronym, i.name)
    from app_users u
    join people p on p.person_id = u.person_id
    left join institutions i on i.institution_id = p.institution_id
   where is_internal()
     and u.is_active
     and u.app_role in ('programme_admin', 'reform_lead', 'merl_officer')
     and u.user_id is distinct from (select (me()).user_id)
     and u.person_id is distinct from p_on_behalf
     and jsonb_typeof(p_rows) = 'array' and jsonb_array_length(p_rows) > 0
     and not exists (
       select 1 from jsonb_array_elements(p_rows) r
        where not user_can_approve_row(u.user_id, r.value ->> 'entity', package_row_reforms(r.value, p_rows)))
   order by lower(p.full_name)
$$;
revoke execute on function approver_candidates(jsonb, uuid) from public;
comment on function approver_candidates(jsonb, uuid) is 'Who may approve these rows: the list on the send form (decision 168)';

-- Who may approve a submission (as 0031), now honouring the sender's choice.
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
  if u.app_role = 'super_admin' then return p_break_glass; end if;
  if s.submitted_by = u.user_id or s.on_behalf_of_person_id is not distinct from u.person_id then return false; end if;
  -- Sent to someone in particular: that person, or a programme administrator as the backup.
  if s.assigned_approver is not null and s.assigned_approver <> u.user_id and u.app_role <> 'programme_admin' then return false; end if;
  if coalesce(jsonb_typeof(s.payload -> 'rows'), '') <> 'array' then return false; end if;
  for r in select value from jsonb_array_elements(s.payload -> 'rows') loop
    if row_on_behalf(r, s) is not distinct from u.person_id then return false; end if;
    if not user_can_approve_row(u.user_id, r ->> 'entity', package_row_reforms(r, s.payload -> 'rows')) then return false; end if;
  end loop;
  return true;
end $$;

-- When a submission passes the gate (as 0012): tell the chosen approver only, if there is one and
-- they may still approve it; otherwise everyone who may.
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
     where u.is_active and u.app_role in ('programme_admin', 'reform_lead', 'merl_officer')
       and case when exists (select 1 from chosen) then u.user_id = (select user_id from chosen)
                else user_may_approve(u.user_id, p_submission) end
    on conflict do nothing
    returning 1)
  select count(*)::int from sent
$$;

do $$
declare f text;
begin
  foreach f in array array['user_may_approve(uuid, uuid, boolean)', 'notify_approvers(uuid)'] loop
    execute format('revoke execute on function %s from public', f);
    execute format('comment on function %s is %L', f, 'internal: approvals');
  end loop;
end $$;

-- The choice is the sender's, made while the update is a draft, and never the sender. Once it is
-- waiting, only the chosen person or a programme administrator may approve or return it (W11).
-- A trigger, so the rule holds for approve_submission(), return_submission() and anything else.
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
     and not exists (select 1 from app_users u where u.user_id = new.reviewer and u.app_role = 'programme_admin') then
    perform workflow_error('W11', null, 'assigned_approver', old.assigned_approver::text,
                           'this update was sent to someone else for approval; only they or a programme administrator may act on it');
  end if;
  return new;
end $$;
revoke execute on function submissions_chosen_approver_guard() from public;
comment on function submissions_chosen_approver_guard() is 'internal: approvals (decision 168)';
create trigger submissions_chosen_approver_guard before insert or update on submissions
  for each row execute function submissions_chosen_approver_guard();
