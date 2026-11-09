-- 0033: fixes from the security review of 9 Nov 2026 (decision 127; docs/09 lists every finding).
-- Plain Postgres throughout. Each part names the finding it closes.

-- ---------------------------------------------------------------------------
-- A1. Only a session started the way the dashboard signs people in counts.
-- me() now also asks auth_method_allowed(). Here it says yes (plain Postgres, any sign-in
-- provider); db/platform replaces it for Supabase, where it requires the emailed-link step.
-- Without it, a password set on a listed email through the provider's own API would be a
-- working sign-in, in the app and through the Data API.
-- ---------------------------------------------------------------------------
create or replace function auth_method_allowed() returns boolean
language sql stable set search_path = public, pg_temp as $$ select true $$;
comment on function auth_method_allowed() is 'internal: whether the session was started by an accepted sign-in method (db/platform sets the rule)';
revoke execute on function auth_method_allowed() from public;

create or replace function me() returns app_users language sql stable security definer set search_path = public, pg_temp as $$
  select u.* from app_users u
   where u.auth_user_id = current_auth_uid() and u.is_active
     and (not u.mfa_required or current_auth_aal() = 'aal2')
     and auth_method_allowed()
$$;

-- ---------------------------------------------------------------------------
-- D1. A programme-wide item stays programme-wide for the scope checks (B11, W05), whatever the
-- update says. Before, a row's reforms were "where it sits now" plus "where it will sit": for an
-- item with no reform the first part was empty, so naming a reform in the same row let that
-- reform's team send and approve a change to a programme-wide milestone, risk, decision or
-- evidence item. Now only administrators can change or move one.
-- ---------------------------------------------------------------------------
create or replace function payload_row_reforms(p_row jsonb) returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_entity text := p_row ->> 'entity';
  v_id text := nullif(trim(p_row ->> 'id'), '');
  m jsonb;
  r text[] := '{}';
  l jsonb;
begin
  if v_id is not null then
    r := coalesce(object_reforms(v_entity, v_id), '{}');
    if cardinality(r) = 0 and object_exists(v_entity, v_id) then return '{}'; end if;
  end if;
  m := coalesce(object_record(v_entity, v_id), '{}')
       || case when jsonb_typeof(p_row -> 'fields') = 'object' then p_row -> 'fields' else '{}' end;
  case v_entity
    when 'workstream', 'reform_stage', 'readiness_assessment', 'indicator_value' then
      r := r || parent_reforms('reform', m ->> 'reform_id');
    when 'milestone' then
      r := r || parent_reforms('reform', m ->> 'reform_id') || parent_reforms('deliverable', m ->> 'deliverable_id');
    when 'deliverable' then r := r || parent_reforms('workstream', m ->> 'workstream_id');
    when 'activity' then r := r || parent_reforms('deliverable', m ->> 'deliverable_id');
    when 'action' then r := r || parent_reforms(m ->> 'source_type', m ->> 'source_id');
    else null;
  end case;
  if jsonb_typeof(p_row -> 'links') = 'array' then
    for l in select value from jsonb_array_elements(p_row -> 'links') loop
      r := r || parent_reforms(l ->> 'object_type', l ->> 'object_id');
    end loop;
  end if;
  return coalesce((select array_agg(distinct x order by x) from unnest(r) x where x is not null), '{}');
end $$;

-- ---------------------------------------------------------------------------
-- D3 / I7. A RAG override always has a reason (CLAUDE.md rule 10). The gate only scored it
-- (Q06, weight 2), so an override with no reason could still pass and be approved.
-- ---------------------------------------------------------------------------
alter table reforms      add constraint reforms_rag_reason      check (rag_override is null or btrim(coalesce(rag_override_reason, '')) <> '');
alter table workstreams  add constraint workstreams_rag_reason  check (rag_override is null or btrim(coalesce(rag_override_reason, '')) <> '');
alter table deliverables add constraint deliverables_rag_reason check (rag_override is null or btrim(coalesce(rag_override_reason, '')) <> '');

-- ---------------------------------------------------------------------------
-- D4. A value cannot be moved out of a closed reporting period. B12 checked only the period a
-- row would end up in, so changing period_end took the value out of a locked month.
-- ---------------------------------------------------------------------------
create or replace function indicator_values_locked_period() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.period_end is distinct from old.period_end
     and exists (select 1 from reporting_periods p where p.period_end = old.period_end and p.is_locked) then
    raise exception 'B12: the reporting period % is closed; its values cannot be moved to another period', old.period_end
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
comment on function indicator_values_locked_period() is 'internal: closed reporting periods keep their values';
create trigger indicator_values_locked_period before update on indicator_values
  for each row execute function indicator_values_locked_period();

-- ---------------------------------------------------------------------------
-- D5 / I3. ID numbers never wrap. lpad() cuts a number that is too long, so the 1000th
-- milestone became MS-100, an ID that already exists. Now the generators stop with a clear
-- message when a range is full. (Wider IDs need a new rule set; see the open questions.)
-- ---------------------------------------------------------------------------
create or replace function padded_id_number(p_prefix text, p_n bigint, p_width int) returns text
language plpgsql immutable set search_path = public, pg_temp as $$
begin
  if p_n < 0 or length(p_n::text) > p_width then
    raise exception 'B01: no % numbers are left (the next would be %). Ask the technical administrator to widen the range.', p_prefix, p_n
      using errcode = 'check_violation';
  end if;
  return p_prefix || lpad(p_n::text, p_width, '0');
end $$;
comment on function padded_id_number(text, bigint, int) is 'internal: an ID from its prefix and number, never cut short';

create or replace function next_child_id(p_entity text, p_reform text) returns text
language plpgsql set search_path = public, pg_temp as $$
declare n int;
begin
  if p_entity = 'workstream' then
    select coalesce(max(substring(workstream_id from '..$')::int), 0) + 1 into n from workstreams where reform_id = p_reform;
    return padded_id_number(format('WS-%s-', p_reform), n, 2);
  elsif p_entity = 'deliverable' then
    select coalesce(max(substring(deliverable_id from '...$')::int), 0) + 1 into n from deliverables where deliverable_id like 'DL-' || p_reform || '-%';
    return padded_id_number(format('DL-%s-', p_reform), n, 3);
  elsif p_entity = 'activity' then
    select coalesce(max(substring(activity_id from '....$')::int), 0) + 1 into n from activities where activity_id like 'AC-' || p_reform || '-%';
    return padded_id_number(format('AC-%s-', p_reform), n, 4);
  end if;
  raise exception 'next_child_id: unsupported entity %', p_entity;
end $$;

create or replace function next_object_id(p_entity text, m jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_reform text;
begin
  case p_entity
    when 'workstream' then v_reform := m ->> 'reform_id';
    when 'deliverable' then v_reform := (parent_reforms('workstream', m ->> 'workstream_id'))[1];
    when 'activity' then v_reform := (parent_reforms('deliverable', m ->> 'deliverable_id'))[1];
    when 'milestone' then return padded_id_number('MS-', nextval('milestone_seq'), 3);
    when 'risk' then return padded_id_number('RK-', nextval('risk_seq'), 3);
    when 'decision' then return padded_id_number('DC-', nextval('decision_seq'), 3);
    when 'evidence_item' then return padded_id_number('EV-', nextval('evidence_seq'), 3);
    when 'action' then return padded_id_number('AN-', nextval('action_seq'), 4);
    when 'indicator_value' then return gen_random_uuid()::text;
    else return null;
  end case;
  if v_reform is null then return null; end if;
  return next_child_id(p_entity, v_reform);
end $$;

-- ---------------------------------------------------------------------------
-- D6. Every table someone can write directly is in the audit log (CLAUDE.md rule 2: the bypass
-- is logged). These thirteen had a write policy and no audit trigger: twelve open to super
-- administrators, and review_packs, which administrators insert into.
-- ---------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in select * from (values
    ('submission_entities', 'entity'), ('reform_status_snapshots', 'reform_id'), ('escalations', 'escalation_id'),
    ('reviews', 'review_id'), ('indicator_reform_links', 'indicator_code'), ('institutions', 'institution_id'),
    ('lookup_values', 'code'), ('pathway_stages', 'code'), ('publications', 'publication_id'),
    ('governance_raci', 'raci_id'), ('learning_log', 'learning_id'), ('disaggregation_facts', 'fact_id'),
    ('review_packs', 'pack_id')) as t(tbl, pk)
  loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function audit_row(%L)', r.tbl || '_audit', r.tbl, r.pk);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- D7. Reform leads and MERL officers read a submission only once it is sent for approval.
-- Drafts and gate-rejected attempts are the sender's own (CLAUDE.md rule 5: per-user data
-- quality is visible only to that user and admins).
-- ---------------------------------------------------------------------------
alter policy sub_read on submissions using (
  submitted_by = (select me()).user_id
  or (select is_admin())
  or (status in ('proposed', 'approved', 'returned', 'applied') and (
        ((select my_role()) = 'reform_lead' and reform_ids && my_reform_ids())
     or ((select my_role()) = 'merl_officer' and 'indicator_value' = any (entities))))
);

-- ---------------------------------------------------------------------------
-- D8. One value per indicator, reform, period and snapshot, also for programme totals. The
-- existing unique rule treats a missing reform as never equal, so two approved totals for the
-- same month could both be stored.
-- ---------------------------------------------------------------------------
create unique index indicator_values_one_per_key
  on indicator_values (indicator_code, coalesce(reform_id, ''), period_end, coalesce(snapshot_type, ''));

-- ---------------------------------------------------------------------------
-- D9 / I2 / I9. What a sender may set on their own submission.
--   - created_at is always now: a draft cannot be back-dated through the Data API.
--   - "entered for" only on the on-behalf route.
--   - client_token: a random value the form sends, so a retry or double click of the same form
--     finds the first submission instead of making a second (unique per sender).
--   - a bulk upload's rows change only through the server, which re-reads them against the
--     checked file; the uploader cannot rewrite them directly.
-- ---------------------------------------------------------------------------
alter table submissions add column client_token text check (client_token is null or client_token ~ '^[A-Za-z0-9_-]{16,64}$');
create unique index submissions_one_per_form on submissions (submitted_by, client_token) where client_token is not null;
alter table submissions add constraint submissions_on_behalf_route check (route = 'on_behalf' or on_behalf_of_person_id is null);

create or replace function submissions_guard() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if not is_privileged_session() then
    if tg_op = 'INSERT' then
      if new.status <> 'draft' or new.dq_run_id is not null or new.reviewer is not null or new.reviewed_at is not null
         or new.review_note is not null or new.applied_at is not null or new.break_glass or new.break_glass_reason is not null then
        perform workflow_error('W09', null, 'status', new.status, 'a new submission must start as a draft');
      end if;
      new.created_at := now();
    elsif (new.submission_id, new.route, new.batch_id, new.submitted_by, new.on_behalf_of_person_id, new.reviewer, new.reviewed_at,
           new.review_note, new.applied_at, new.previous_submission_id, new.created_at, new.break_glass, new.break_glass_reason, new.client_token)
          is distinct from
          (old.submission_id, old.route, old.batch_id, old.submitted_by, old.on_behalf_of_person_id, old.reviewer, old.reviewed_at,
           old.review_note, old.applied_at, old.previous_submission_id, old.created_at, old.break_glass, old.break_glass_reason, old.client_token)
       or (new.dq_run_id is distinct from old.dq_run_id and new.dq_run_id is not null) then
      perform workflow_error('W09', null, null, null, 'only the payload and status of a submission can be changed by its submitter');
    elsif new.route = 'bulk_upload' and new.payload is distinct from old.payload then
      perform workflow_error('W09', null, 'payload', null, 'the rows of a bulk upload change only through the preview');
    end if;
  end if;
  if tg_op = 'UPDATE' and new.payload is distinct from old.payload then
    new.dq_run_id := null;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- I1 / D10. An approval or a return is tied to what the reviewer read. Both now take the gate
-- run shown on the page; if the update was sent again since (a new run), they refuse (W02) so
-- nobody approves values they never saw. A return also needs at least one row to review.
-- The old three- and two-argument forms are dropped so a call cannot be ambiguous.
-- ---------------------------------------------------------------------------
drop function approve_submission(uuid, text, boolean);
create function approve_submission(p_submission uuid, p_note text default null, p_break_glass boolean default false, p_run uuid default null)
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

  -- super_admin approves only through break-glass, always with a reason. Nobody else may use it.
  if v_me.app_role = 'super_admin' then
    if not p_break_glass or v_note is null then
      perform workflow_error('W06', null, 'break_glass', null, 'super_admin approval needs break-glass and a reason');
    end if;
  elsif p_break_glass then
    perform workflow_error('W05', null, 'break_glass', null, 'only super_admin may use break-glass');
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

drop function return_submission(uuid, text);
create function return_submission(p_submission uuid, p_note text, p_run uuid default null) returns submissions
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me app_users := me();
  s submissions;
  r jsonb;
  n int := 0;
  v_note text := nullif(trim(p_note), '');
begin
  if v_me.user_id is null then perform workflow_error('W05', null, null, null, 'only an active user can return a submission'); end if;
  if v_note is null then perform workflow_error('W06', null, 'review_note', null, 'say what needs fixing'); end if;
  select * into s from submissions where submission_id = p_submission for update;
  if not found then perform workflow_error('W01', null, 'submission_id', p_submission::text, 'submission not found'); end if;
  if s.status <> 'proposed' then perform workflow_error('W02', null, 'status', s.status, 'only a proposed submission can be returned'); end if;
  if p_run is not null and s.dq_run_id is distinct from p_run then
    perform workflow_error('W02', null, 'dq_run_id', s.dq_run_id::text, 'the update was sent again after you opened it; read it again');
  end if;
  if v_me.user_id = s.submitted_by then
    perform workflow_error('W04', null, 'submitted_by', s.submitted_by::text, 'withdraw your own submission instead of returning it');
  end if;
  if coalesce(jsonb_typeof(s.payload -> 'rows'), '') = 'array' then
    for r in select value from jsonb_array_elements(s.payload -> 'rows') loop
      n := n + 1;
      if not user_can_approve_row(v_me.user_id, r ->> 'entity', package_row_reforms(r, s.payload -> 'rows')) then
        perform workflow_error('W05', n, 'reform_id', null, 'you may not review this row');
      end if;
    end loop;
  end if;
  -- The right to return comes from the rows: a submission with none can be reviewed by nobody.
  if n = 0 then perform workflow_error('W05', null, null, null, 'you may not review this submission'); end if;

  perform set_config('app.actor_user_id', v_me.user_id::text, true);
  perform set_config('app.submission_id', s.submission_id::text, true);
  update submissions set status = 'returned', reviewer = v_me.user_id, reviewed_at = now(), review_note = v_note
   where submission_id = s.submission_id
  returning * into s;
  perform notify_submitter(s, 'submission_returned');
  perform set_config('app.actor_user_id', '', true);
  perform set_config('app.submission_id', '', true);
  return s;
end $$;

-- ---------------------------------------------------------------------------
-- D11. Evidence whose file or link is replaced must be validated again.
-- ---------------------------------------------------------------------------
create or replace function evidence_revalidate_on_change() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if (new.file_sha256, new.file_path, new.external_url) is distinct from (old.file_sha256, old.file_path, old.external_url) then
    new.validation_status := 'pending';
    new.validated_by := null;
    new.validated_at := null;
  end if;
  return new;
end $$;
comment on function evidence_revalidate_on_change() is 'internal: a replaced file loses its validation';
create trigger evidence_revalidate_on_change before update on evidence_items
  for each row execute function evidence_revalidate_on_change();

-- ---------------------------------------------------------------------------
-- D12. Activity on an item (who sent, who approved, their notes) names staff: internal only,
-- even for a counterpart who is recorded as the item's owner.
-- ---------------------------------------------------------------------------
create or replace function item_activity(p_type text, p_id text)
returns table(at timestamptz, event text, actor text, for_person text, note text, route text, submission_id uuid)
language sql stable security definer set search_path = public, pg_temp as $$
  with item as (
    select f.owner_person_id, f.reform_id
      from v_delivery_flags f
     where f.object_type = p_type and f.object_id = p_id
  ), allowed as (
    select 1 from item i
     where (select is_internal())
       and ((select is_admin())
        or i.owner_person_id = (select (me()).person_id)
        or ((select my_role()) = 'reform_lead' and i.reform_id = any (my_reform_ids())))
  ), subs as (
    select s.*
      from submissions s
     where exists (select 1 from allowed)
       and s.status in ('proposed', 'approved', 'returned', 'applied')
       and s.payload -> 'rows' @> jsonb_build_array(jsonb_build_object('entity', p_type, 'id', p_id))
  )
  select e.at, e.event, e.actor, e.for_person, e.note, e.route, e.submission_id from (
    select s.created_at as at, 'sent'::text as event, ps.full_name as actor, pf.full_name as for_person,
           null::text as note, s.route, s.submission_id
      from subs s
      join app_users us on us.user_id = s.submitted_by
      left join people ps on ps.person_id = us.person_id
      left join people pf on pf.person_id = s.on_behalf_of_person_id
    union all
    select s.reviewed_at, case when s.status = 'returned' then 'returned' else 'approved' end, pr.full_name, null,
           s.review_note, s.route, s.submission_id
      from subs s
      join app_users ur on ur.user_id = s.reviewer
      left join people pr on pr.person_id = ur.person_id
     where s.reviewed_at is not null and s.status in ('approved', 'applied', 'returned')
  ) e
  -- At the same moment, a decision comes before the sending it answers.
  order by e.at desc, (e.event = 'sent')
  limit 50
$$;

-- ---------------------------------------------------------------------------
-- I8. A date change keeps its reason even when the words repeat the last one. The log took the
-- reason only when it differed from the one stored on the item, so a second slip "for the same
-- reason" was logged with none, although the gate had required it (B17). Every change to the
-- planned date arrives with its own reason, so the log now takes whatever the item holds.
-- ---------------------------------------------------------------------------
create or replace function record_schedule_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_field text := tg_argv[0];
  v_type text := tg_argv[1];
  v_reform text;
begin
  if (v_old ->> v_field) is not distinct from (v_new ->> v_field) then
    return new;
  end if;
  select i.reform_id into v_reform from v_delivery_items i where i.object_type = v_type and i.object_id = v_new ->> (v_type || '_id');
  insert into schedule_changes (object_type, object_id, reform_id, from_date, to_date, reason, impact, submission_id, changed_by)
  values (
    v_type,
    v_new ->> (v_type || '_id'),
    v_reform,
    (v_old ->> v_field)::date,
    (v_new ->> v_field)::date,
    coalesce(
      nullif(v_new ->> 'date_change_reason', ''),
      case when (v_new ->> 'comments') is distinct from (v_old ->> 'comments') then nullif(v_new ->> 'comments', '') end
    ),
    nullif(v_new ->> 'date_change_impact', ''),
    nullif(current_setting('app.submission_id', true), '')::uuid,
    nullif(current_setting('app.actor_user_id', true), '')::uuid
  );
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- D13. Every function that names a table or another function has a fixed search path that puts
-- temporary objects last, so nothing a caller creates can stand in for app_users or me().
-- Pure expression helpers (computed_rag, overdue_level and the like) name nothing and are left
-- alone so the views can still inline them.
-- ---------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
       and (p.prosecdef or p.proname in ('my_role', 'is_admin', 'is_internal', 'is_privileged_session', 'submissions_file_provenance',
                                         'risks_owner_internal', 'notification_no_risk_for_counterparts', 'touch_updated_at',
                                         'force_admin_mfa', 'workflow_error', 'table_has_column', 'sync_pathway_stage_labels',
                                         'current_auth_aal', 'current_auth_uid', 'review_pack_frozen'))
  loop
    execute format('alter function %s set search_path = public, pg_temp', f);
  end loop;
end $$;
