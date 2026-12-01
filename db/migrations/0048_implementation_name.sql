-- 0048: the seventh stage is called Implementation again (decision 186).
--
-- Decision 184 (migration 0047) merged stage 8 into stage 7 and named it "Implementation and
-- institutionalisation" ("Mise en œuvre et institutionnalisation"). On 1 Dec 2026 the programme
-- asked to keep the seven stages but call the seventh just "Implementation" ("Mise en œuvre"), its
-- name before 0047. Only the names change: the code stays `implementation`, and no stage record,
-- date or link moves.
--
-- merge_institutionalised_stage() is redefined with the short names, because seed 0130 runs it on
-- a new database after the migrations and would otherwise put the long names back. It is the
-- function of 0047 with only the names changed.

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
     set label_en = 'Implementation', label_fr = 'Mise en œuvre'
   where code = 'implementation'
     and (label_en, label_fr) is distinct from ('Implementation', 'Mise en œuvre');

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

update pathway_stages
   set label_en = 'Implementation', label_fr = 'Mise en œuvre'
 where code = 'implementation'
   and (label_en, label_fr) is distinct from ('Implementation', 'Mise en œuvre');
