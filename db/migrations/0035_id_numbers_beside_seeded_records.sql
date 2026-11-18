-- ID numbers that are safe beside seeded and sample records (decision 139).
--
-- 1. A new ID is never one already in use. The numbers for milestones, risks, decisions, evidence
--    and actions come from sequences that know nothing of the records a seed or an upload brought
--    with their own IDs. The revised seed of 18 Nov 2026 holds AN-0001 to AN-0007 while the action
--    sequence still stood at 1, so the first action approved on screen failed on a duplicate key
--    and took its decision with it. The generators now pass over any number that is taken.
-- 2. The top of each delivery range is kept for sample data (scripts/lib/sample.ts): workstreams
--    90 to 99, deliverables and milestones 900 to 999, activities 9000 to 9999, in each reform.
--    Generated IDs stop below it, so loading the sample for a demo can never collide with an ID
--    the system gave a real record, and a loaded sample never pushes real numbering up.
--
-- No table, column or policy changes: only the three ID functions and one helper. The functions
-- stay for the server and the workflow only (the convention in 0004).

create or replace function sample_range_start(p_entity text) returns int
language sql immutable set search_path = public, pg_temp as $$
  select case p_entity when 'workstream' then 90 when 'deliverable' then 900 when 'activity' then 9000 when 'milestone' then 900 end;
$$;
comment on function sample_range_start(text) is 'internal: the first ID number kept for sample data, for the kinds of record a sample holds';
revoke execute on function sample_range_start(text) from public;

-- The next free number from a sequence, as an ID. Numbers already in use are passed over.
create or replace function next_sequence_id(p_entity text, p_prefix text, p_sequence regclass, p_width int) returns text
language plpgsql set search_path = public, pg_temp as $$
declare
  n bigint;
  v_id text;
  v_stop int := sample_range_start(p_entity);
begin
  loop
    n := nextval(p_sequence);
    if v_stop is not null and n >= v_stop then
      raise exception 'B01: no % numbers are left (the next would be %, and % upwards are kept for sample data). Ask the technical administrator to widen the range.', p_prefix, n, v_stop
        using errcode = 'check_violation';
    end if;
    v_id := padded_id_number(p_prefix, n, p_width);
    exit when not object_exists(p_entity, v_id);
  end loop;
  return v_id;
end $$;
comment on function next_sequence_id(text, text, regclass, int) is 'internal: the next unused ID from a sequence, below the sample range';
revoke execute on function next_sequence_id(text, text, regclass, int) from public;

-- Workstreams, deliverables and activities are numbered within their reform: one more than the
-- highest number in use below the sample range. (Workstreams were matched on reform_id before;
-- all three now go by the ID itself, which is what must not repeat.)
create or replace function next_child_id(p_entity text, p_reform text) returns text
language plpgsql set search_path = public, pg_temp as $$
declare
  n int;
  v_prefix text;
  v_width int;
  v_stop int := sample_range_start(p_entity);
begin
  if p_entity = 'workstream' then
    v_prefix := format('WS-%s-', p_reform);
    v_width := 2;
    select coalesce(max(right(workstream_id, 2)::int), 0) + 1 into n from workstreams
     where workstream_id like v_prefix || '%' and right(workstream_id, 2)::int < v_stop;
  elsif p_entity = 'deliverable' then
    v_prefix := format('DL-%s-', p_reform);
    v_width := 3;
    select coalesce(max(right(deliverable_id, 3)::int), 0) + 1 into n from deliverables
     where deliverable_id like v_prefix || '%' and right(deliverable_id, 3)::int < v_stop;
  elsif p_entity = 'activity' then
    v_prefix := format('AC-%s-', p_reform);
    v_width := 4;
    select coalesce(max(right(activity_id, 4)::int), 0) + 1 into n from activities
     where activity_id like v_prefix || '%' and right(activity_id, 4)::int < v_stop;
  else
    raise exception 'next_child_id: unsupported entity %', p_entity;
  end if;
  if n >= v_stop then
    raise exception 'B01: no % numbers are left (the next would be %, and % upwards are kept for sample data). Ask the technical administrator to widen the range.', v_prefix, n, v_stop
      using errcode = 'check_violation';
  end if;
  return padded_id_number(v_prefix, n, v_width);
end $$;

create or replace function next_object_id(p_entity text, m jsonb) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_reform text;
begin
  case p_entity
    when 'workstream' then v_reform := m ->> 'reform_id';
    when 'deliverable' then v_reform := (parent_reforms('workstream', m ->> 'workstream_id'))[1];
    when 'activity' then v_reform := (parent_reforms('deliverable', m ->> 'deliverable_id'))[1];
    when 'milestone' then return next_sequence_id('milestone', 'MS-', 'milestone_seq', 3);
    when 'risk' then return next_sequence_id('risk', 'RK-', 'risk_seq', 3);
    when 'decision' then return next_sequence_id('decision', 'DC-', 'decision_seq', 3);
    when 'evidence_item' then return next_sequence_id('evidence_item', 'EV-', 'evidence_seq', 3);
    when 'action' then return next_sequence_id('action', 'AN-', 'action_seq', 4);
    when 'indicator_value' then return gen_random_uuid()::text;
    else return null;
  end case;
  if v_reform is null then return null; end if;
  return next_child_id(p_entity, v_reform);
end $$;
