-- 0042: tell a person when they are named owner (decision 171).
--
-- When an approved update makes someone the owner of a workstream, deliverable, activity,
-- milestone, risk or action, or the owner of a decision's follow-up, they get a notice
-- ("assigned"). The app emails it to them soon after, with the other notices that name a person
-- (an update waiting for their approval, their update approved or returned, an update entered for
-- them, training suggested to them).
--
-- No notice when:
--   * the owner did not change;
--   * the change has no actor (seed files, migrations, scripts): only updates through the
--     workflow tell anyone, so loading data never floods inboxes;
--   * the person named is the one who sent the update: they know already.
-- At most one notice per person, record and day (the existing unique index).
-- Plain Postgres.

alter table notification_log drop constraint notification_log_kind_check;
alter table notification_log add constraint notification_log_kind_check check (kind in (
  'due_soon','overdue','escalation','weekly_digest','approval_needed','submission_approved','submission_returned',
  'gate_rejected','stale_item','training_suggested','entered_on_behalf',
  'risk_review','pathway_stalled','follow_up_list','email_sent','error_alert','assigned'));

-- Arguments: the entity name the app uses, the ID column, the owner column.
create or replace function notify_owner_named() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_entity text := tg_argv[0];
  v_id text := to_jsonb(new) ->> tg_argv[1];
  v_new uuid := (to_jsonb(new) ->> tg_argv[2])::uuid;
  v_old uuid := case when tg_op = 'UPDATE' then (to_jsonb(old) ->> tg_argv[2])::uuid end;
  v_actor uuid := nullif(current_setting('app.actor_user_id', true), '')::uuid;
begin
  if v_new is null or v_new is not distinct from v_old or v_actor is null then return null; end if;
  if exists (select 1 from app_users where user_id = v_actor and person_id = v_new) then return null; end if;
  insert into notification_log (kind, person_id, channel, object_type, object_id, status)
  values ('assigned', v_new, 'in_app', v_entity, v_id, 'queued')
  on conflict do nothing;
  return null;
end $$;
revoke execute on function notify_owner_named() from public;
comment on function notify_owner_named() is 'internal: notice to a person named owner (decision 171)';

create trigger workstreams_owner_named after insert or update of owner_person_id on workstreams
  for each row execute function notify_owner_named('workstream', 'workstream_id', 'owner_person_id');
create trigger deliverables_owner_named after insert or update of owner_person_id on deliverables
  for each row execute function notify_owner_named('deliverable', 'deliverable_id', 'owner_person_id');
create trigger activities_owner_named after insert or update of owner_person_id on activities
  for each row execute function notify_owner_named('activity', 'activity_id', 'owner_person_id');
create trigger milestones_owner_named after insert or update of owner_person_id on milestones
  for each row execute function notify_owner_named('milestone', 'milestone_id', 'owner_person_id');
create trigger risks_owner_named after insert or update of owner_person_id on risks
  for each row execute function notify_owner_named('risk', 'risk_id', 'owner_person_id');
create trigger actions_owner_named after insert or update of owner_person_id on actions
  for each row execute function notify_owner_named('action', 'action_id', 'owner_person_id');
create trigger decisions_follow_up_owner_named after insert or update of follow_up_owner_person_id on decisions
  for each row execute function notify_owner_named('decision', 'decision_id', 'follow_up_owner_person_id');
