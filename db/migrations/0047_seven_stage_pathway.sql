-- 0047: the reform pathway has seven stages (decision 184).
--
-- The Project Lead asked on 30 Nov 2026 to reduce the pathway to seven stages, the seventh being
-- "Mise en œuvre et institutionnalisation". Stage 7 (implementation) and stage 8
-- (institutionalised) become one stage. It keeps the code `implementation`, so every link, form
-- and stored value that already says implementation keeps working, and takes the new names:
-- "Implementation and institutionalisation" and "Mise en œuvre et institutionnalisation".
--
-- merge_institutionalised_stage() does the merge and can run again with nothing left to do:
--   1. Stage 7 takes its new names (the 0006 trigger copies them to lookup_values).
--   2. Each reform's stage 8 record is folded into its stage 7 record:
--        - a stage 8 record nobody has touched (not started, no dates, no note, no escalation,
--          nothing linked) is removed and stage 7 stays as it is;
--        - if stage 7 is the untouched one, it takes stage 8's content;
--        - if both hold something: the earliest start, the latest completion, notes kept one
--          after the other, blocked if either is blocked, complete only if both are (or stage 7
--          is complete and stage 8 never started), otherwise in progress;
--        - a reform with a stage 8 record and no stage 7 record keeps the record, renamed to
--          stage 7.
--      Evidence, decisions, risks, adaptations, dependencies, escalations and notices linked to
--      the stage 8 record move to the stage 7 record. Every merge is recorded in stage_merges,
--      with both records as they were, and in audit_log like any other change.
--   3. Milestones, decisions and evidence that name stage 8, the old reforms.current_stage and the
--      monthly snapshots move to stage 7.
--   4. Stage 8 leaves the stage list and lookup_values.
--
-- Updates waiting for approval are not rewritten: what a person sent stays what they sent. One
-- that still names stage 8 or a removed stage record fails the reference check (B03), which runs
-- again at approval, and goes back to the sender with the reason.
--
-- On a new database the seed loads after the migrations, so seed 0130 runs the same function once
-- the seed has loaded the eight stages of the source workbooks.

create table stage_merges (
  merge_id          bigserial primary key,
  merged_at         timestamptz not null default now(),
  reform_id         text not null,
  kept_record_id    text not null,   -- the stage 7 record that remains
  merged_record_id  text not null,   -- the stage 8 record folded into it (the same ID when it was only renamed)
  how               text not null check (how in ('removed_untouched', 'took_content', 'combined', 'renamed')),
  kept_before       jsonb,           -- the stage 7 record before the merge; null when there was none
  merged_before     jsonb not null,  -- the stage 8 record as it was
  kept_after        jsonb not null,  -- the stage 7 record after the merge
  links_moved       int not null default 0
);
comment on table stage_merges is 'Each stage 8 (institutionalised) record folded into stage 7 when the pathway went to seven stages (decision 184, migration 0047).';
alter table stage_merges enable row level security;
create policy stage_merges_read on stage_merges for select using ((select is_admin()));

create or replace function merge_institutionalised_stage() returns int
language plpgsql set search_path = public, pg_temp as $$
declare
  s reform_stages;
  k reform_stages;
  after reform_stages;
  n int := 0;
  moved int;
  total int;
  merge_how text;
  s_touched boolean;
  k_touched boolean;
  merge_note text;
begin
  update pathway_stages
     set label_en = 'Implementation and institutionalisation', label_fr = 'Mise en œuvre et institutionnalisation'
   where code = 'implementation'
     and (label_en, label_fr) is distinct from ('Implementation and institutionalisation', 'Mise en œuvre et institutionnalisation');

  for s in select * from reform_stages where stage = 'institutionalised' order by stage_record_id loop
    select * into k from reform_stages where reform_id = s.reform_id and stage = 'implementation';

    if not found then
      update reform_stages set stage = 'implementation' where stage_record_id = s.stage_record_id returning * into after;
      insert into stage_merges (reform_id, kept_record_id, merged_record_id, how, kept_before, merged_before, kept_after)
        values (s.reform_id, s.stage_record_id, s.stage_record_id, 'renamed', null, to_jsonb(s), to_jsonb(after));
      n := n + 1;
      continue;
    end if;

    s_touched := stage_record_touched(s);
    k_touched := stage_record_touched(k);

    if not s_touched then
      merge_how := 'removed_untouched';
    elsif not k_touched then
      merge_how := 'took_content';
      update reform_stages
         set entry_date = s.entry_date, exit_date = s.exit_date, status = s.status,
             evidence_required = coalesce(nullif(btrim(s.evidence_required), ''), k.evidence_required),
             validation_status = s.validation_status,
             responsible_person_id = coalesce(s.responsible_person_id, k.responsible_person_id),
             responsible_text = coalesce(nullif(btrim(s.responsible_text), ''), k.responsible_text),
             escalation_needed = s.escalation_needed, escalation_to = s.escalation_to,
             comments = s.comments, last_confirmed_at = coalesce(s.last_confirmed_at, k.last_confirmed_at)
       where stage_record_id = k.stage_record_id;
    else
      merge_how := 'combined';
      merge_note := format('Institutionalised (%s, merged into this stage on %s): %s, %s to %s.',
                     s.stage_record_id, to_char(current_date, 'DD Mon YYYY'), replace(s.status, '_', ' '),
                     coalesce(s.entry_date::text, 'no start date'), coalesce(s.exit_date::text, 'no end date'))
              || coalesce(' ' || nullif(btrim(s.comments), ''), '');
      update reform_stages
         set entry_date = least(k.entry_date, s.entry_date),
             status = case
               when 'blocked' in (k.status, s.status) then 'blocked'
               when k.status = 'complete' and s.status in ('complete', 'not_started') then 'complete'
               when k.status = 'not_started' and s.status = 'not_started' then 'not_started'
               else 'in_progress' end,
             validation_status = case
               when 'rejected' in (k.validation_status, s.validation_status) then 'rejected'
               when k.validation_status = 'validated' and s.validation_status = 'validated' then 'validated'
               else 'pending' end,
             evidence_required = case
               when nullif(btrim(s.evidence_required), '') is null or s.evidence_required = k.evidence_required then k.evidence_required
               when nullif(btrim(k.evidence_required), '') is null then s.evidence_required
               else k.evidence_required || '; ' || s.evidence_required end,
             responsible_person_id = coalesce(k.responsible_person_id, s.responsible_person_id),
             responsible_text = coalesce(nullif(btrim(k.responsible_text), ''), s.responsible_text),
             escalation_needed = k.escalation_needed or s.escalation_needed,
             escalation_to = case
               when nullif(btrim(s.escalation_to), '') is null or s.escalation_to = k.escalation_to then k.escalation_to
               when nullif(btrim(k.escalation_to), '') is null then s.escalation_to
               else k.escalation_to || '; ' || s.escalation_to end,
             comments = concat_ws(E'\n\n', nullif(btrim(k.comments), ''), merge_note),
             last_confirmed_at = least(k.last_confirmed_at, s.last_confirmed_at)
       where stage_record_id = k.stage_record_id;
      -- The latest completion, once the combined stage is complete; until then the stage has no end.
      update reform_stages
         set exit_date = case when status = 'complete' then greatest(k.exit_date, s.exit_date) end
       where stage_record_id = k.stage_record_id;
    end if;

    total := 0;
    insert into evidence_links (evidence_id, object_type, object_id, relevance_note)
      select evidence_id, object_type, k.stage_record_id, relevance_note from evidence_links
       where object_type = 'reform_stage' and object_id = s.stage_record_id
      on conflict do nothing;
    delete from evidence_links where object_type = 'reform_stage' and object_id = s.stage_record_id;
    get diagnostics moved = row_count; total := total + moved;

    insert into decision_links (decision_id, object_type, object_id)
      select decision_id, object_type, k.stage_record_id from decision_links
       where object_type = 'reform_stage' and object_id = s.stage_record_id
      on conflict do nothing;
    delete from decision_links where object_type = 'reform_stage' and object_id = s.stage_record_id;
    get diagnostics moved = row_count; total := total + moved;

    insert into risk_links (risk_id, object_type, object_id)
      select risk_id, object_type, k.stage_record_id from risk_links
       where object_type = 'reform_stage' and object_id = s.stage_record_id
      on conflict do nothing;
    delete from risk_links where object_type = 'reform_stage' and object_id = s.stage_record_id;
    get diagnostics moved = row_count; total := total + moved;

    insert into adaptation_links (adaptation_id, object_type, object_id)
      select adaptation_id, object_type, k.stage_record_id from adaptation_links
       where object_type = 'reform_stage' and object_id = s.stage_record_id
      on conflict do nothing;
    delete from adaptation_links where object_type = 'reform_stage' and object_id = s.stage_record_id;
    get diagnostics moved = row_count; total := total + moved;

    -- A dependency between the two stages that become one has nothing left to say.
    delete from dependencies
     where from_type = 'reform_stage' and to_type = 'reform_stage'
       and ((from_id = s.stage_record_id and to_id = k.stage_record_id) or (from_id = k.stage_record_id and to_id = s.stage_record_id));
    insert into dependencies (from_type, from_id, to_type, to_id, dependency_type, note, created_at)
      select from_type, case when from_type = 'reform_stage' and from_id = s.stage_record_id then k.stage_record_id else from_id end,
             to_type, case when to_type = 'reform_stage' and to_id = s.stage_record_id then k.stage_record_id else to_id end,
             dependency_type, note, created_at
        from dependencies
       where (from_type = 'reform_stage' and from_id = s.stage_record_id) or (to_type = 'reform_stage' and to_id = s.stage_record_id)
      on conflict do nothing;
    delete from dependencies
     where (from_type = 'reform_stage' and from_id = s.stage_record_id) or (to_type = 'reform_stage' and to_id = s.stage_record_id);
    get diagnostics moved = row_count; total := total + moved;

    update escalations set object_id = k.stage_record_id where object_type = 'reform_stage' and object_id = s.stage_record_id;
    get diagnostics moved = row_count; total := total + moved;
    update notification_log set object_id = k.stage_record_id where object_type = 'reform_stage' and object_id = s.stage_record_id;
    get diagnostics moved = row_count; total := total + moved;

    delete from reform_stages where stage_record_id = s.stage_record_id;
    select * into after from reform_stages where stage_record_id = k.stage_record_id;
    insert into stage_merges (reform_id, kept_record_id, merged_record_id, how, kept_before, merged_before, kept_after, links_moved)
      values (s.reform_id, k.stage_record_id, s.stage_record_id, merge_how, to_jsonb(k), to_jsonb(s), to_jsonb(after), total);
    n := n + 1;
  end loop;

  update milestones set pathway_stage = 'implementation' where pathway_stage = 'institutionalised';
  update decisions set pathway_stage = 'implementation' where pathway_stage = 'institutionalised';
  update evidence_items set pathway_stage = 'implementation' where pathway_stage = 'institutionalised';
  update reforms set current_stage = 'implementation' where current_stage = 'institutionalised';
  update reform_status_snapshots set current_stage = 'implementation' where current_stage = 'institutionalised';

  delete from lookup_values where list_name = 'pathway_stage' and code = 'institutionalised';
  delete from pathway_stages where code = 'institutionalised';
  return n;
end $$;
comment on function merge_institutionalised_stage() is 'internal: folds stage 8 (institutionalised) into stage 7 (decision 184); safe to run again';

-- A stage record that holds nothing a person entered: not started, no dates, no note, no
-- escalation, not validated or rejected, and nothing linked to it. Its planned evidence and
-- responsible person are planning text and do not count.
create or replace function stage_record_touched(r reform_stages) returns boolean
language sql stable set search_path = public, pg_temp as $$
  select r.status <> 'not_started' or r.entry_date is not null or r.exit_date is not null
      or nullif(btrim(r.comments), '') is not null or r.escalation_needed or r.validation_status <> 'pending'
      or exists (select 1 from evidence_links where object_type = 'reform_stage' and object_id = r.stage_record_id)
      or exists (select 1 from decision_links where object_type = 'reform_stage' and object_id = r.stage_record_id)
      or exists (select 1 from risk_links where object_type = 'reform_stage' and object_id = r.stage_record_id)
      or exists (select 1 from adaptation_links where object_type = 'reform_stage' and object_id = r.stage_record_id)
      or exists (select 1 from dependencies where (from_type = 'reform_stage' and from_id = r.stage_record_id) or (to_type = 'reform_stage' and to_id = r.stage_record_id))
      or exists (select 1 from escalations where object_type = 'reform_stage' and object_id = r.stage_record_id);
$$;
comment on function stage_record_touched(reform_stages) is 'internal: true when a stage record holds anything a person entered (decision 184)';

revoke execute on function merge_institutionalised_stage() from public;
revoke execute on function stage_record_touched(reform_stages) from public;

select merge_institutionalised_stage();
