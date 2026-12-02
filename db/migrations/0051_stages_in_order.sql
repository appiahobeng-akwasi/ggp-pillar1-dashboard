-- 0051: the stages of a reform are taken in order (decision 191, rule set 1.5.0, rules B18 and B19).
--
-- Until now the pathway only showed a stage that was skipped (decision 162) and the stage gate
-- checklist only advised (decision 109): the decision makers could go ahead with gaps. The
-- Project Lead's team asked for a hard rule, like the stages of a sales path, so that nobody can
-- move a reform on before the stages behind it are finished:
--   B18  a stage may start (in progress) or finish (complete) only when every stage before it in
--        the same reform is complete;
--   B19  a stage may be marked complete only when its gate checklist is met: its evidence is linked
--        and validated, the reform's open risks have a current review date, every open delivery
--        item has an owner, the next stage has a named responsible person, and the gate decision
--        recorded for the stage is "go".
--
-- The gate checks both when an update is sent (src/lib/gate/checks/blocking.ts, from
-- stage_order_state() below), and the database checks them again while an approved update is
-- applied (the trigger below), because the records may have changed in between. Both read the same
-- function, so they cannot disagree. Within one update the rows are applied in order: a row that
-- completes stage 3 lets a later row start stage 4, and the next stage's responsible person may be
-- named by a row of the same update.
--
-- The rule binds changes sent through the gate and approval (app.submission_id is set while an
-- update is applied). Records already stored are not rewritten: a reform that skipped a stage
-- before this rule keeps its records and the pathway keeps showing the gap (decision 162). The
-- seed and administrators' maintenance scripts, which do not set app.submission_id, are not bound.

-- Each stage record of the given reforms (all reforms when null), in pathway order, with the facts
-- B18 and B19 need. position is 1 for the first stage of the pathway.
create or replace function stage_order_state(p_reforms text[] default null)
returns table (
  stage_record_id text,
  reform_id text,
  stage text,
  stage_position int,
  status text,
  check_evidence boolean,
  check_risks boolean,
  check_owners boolean,
  check_go boolean,
  next_stage_record_id text,
  next_named boolean
)
language sql stable set search_path = public, pg_temp as $$
  with ordered as (
    select ps.code, (row_number() over (order by ps.sort_order))::int as stage_position from pathway_stages ps
  )
  select g.stage_record_id, g.reform_id, g.stage, o.stage_position, g.status,
         g.check_evidence, g.check_risks, g.check_owners,
         coalesce(g.gate_decision_type = 'continue', false) as check_go,
         g.next_stage_record_id, g.check_next as next_named
    from v_stage_gates g
    join ordered o on o.code = g.stage
   where p_reforms is null or g.reform_id = any (p_reforms)
$$;
comment on function stage_order_state(text[]) is 'Each stage record with its place in the pathway and the facts the stage order rules need (decision 191, rules B18 and B19).';

-- While an approved update is applied: refuse a stage that starts or finishes out of order (B18),
-- or finishes with its gate checklist open (B19). The message starts with the rule's code, so the
-- approval goes back to the sender with the reason (decision 190).
create or replace function reform_stages_in_order() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  v_submission uuid := nullif(current_setting('app.submission_id', true), '')::uuid;
  me record;
  v_pos int;
  v_open int[];
  v_next_named boolean;
begin
  if v_submission is null or new.status not in ('in_progress', 'complete') then return new; end if;
  if tg_op = 'UPDATE' and old.status = new.status then return new; end if;

  -- The stage's place comes from the pathway, not from the stored records: a record being inserted
  -- is not visible to this BEFORE trigger. A stage before it with no record at all is not complete.
  select o.n into v_pos from (select ps.code, (row_number() over (order by ps.sort_order))::int as n from pathway_stages ps) o where o.code = new.stage;
  select coalesce(array_agg(o.n order by o.n), '{}') into v_open
    from (select ps.code, (row_number() over (order by ps.sort_order))::int as n from pathway_stages ps) o
    left join reform_stages s on s.reform_id = new.reform_id and s.stage = o.code
   where o.n < v_pos and coalesce(s.status, 'not_started') <> 'complete';
  if cardinality(v_open) > 0 then
    perform workflow_error('B18', null, 'status', new.stage_record_id,
      format('stage %s cannot start until the stages before it are complete (still open: %s)', v_pos, array_to_string(v_open, ', ')));
  end if;

  if new.status = 'complete' then
    select * into me from stage_order_state(array[new.reform_id]) o where o.stage_record_id = new.stage_record_id;
    -- A stage record inserted already complete has nothing linked to it yet, so its checklist is
    -- open. The next stage's responsible person may be named by a row of the same update.
    v_next_named := coalesce(me.next_named, false) or exists (
      select 1 from submissions s, jsonb_array_elements(s.payload -> 'rows') r
       where s.submission_id = v_submission and r ->> 'entity' = 'reform_stage'
         and btrim(r ->> 'id') = me.next_stage_record_id
         and coalesce(btrim(r -> 'fields' ->> 'responsible_person_id'), '') <> '');
    if not coalesce(me.check_evidence and me.check_risks and me.check_owners and me.check_go and v_next_named, false) then
      perform workflow_error('B19', null, 'status', new.stage_record_id,
        format('stage %s cannot be marked complete until its gate checklist is met', v_pos));
    end if;
  end if;
  return new;
end $$;
comment on function reform_stages_in_order() is 'Refuses a stage that starts or finishes out of order, or finishes with its gate checklist open, while an approved update is applied (decision 191).';

create trigger reform_stages_in_order before insert or update of status on reform_stages
  for each row execute function reform_stages_in_order();
