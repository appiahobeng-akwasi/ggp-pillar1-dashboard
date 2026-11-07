-- 0031: a new decision and its follow-up actions in one update (decision 123).
--
-- The on-screen form "Record a decision" sends the decision and any further follow-up actions
-- together, so they are checked and approved as one package. Each action points at the
-- decision (source_type 'decision', source_id DC-...), but until the package is approved the
-- decision does not exist, so the action's reforms could not be worked out. It then looked
-- programme-wide, and a reform lead's package was refused (B11) and hidden from reform-lead
-- approvers.
--
-- Now an action row may carry source_reforms: the reforms its new source is linked to in the
-- same package. They count only while the source does not exist yet. On approval the decision
-- row is applied first, so the action's real reforms are known and checked again (B11, W05):
-- a wrong source_reforms can never let anyone write outside their reforms.

create or replace function payload_row_reforms(p_row jsonb) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare
  v_entity text := p_row ->> 'entity';
  v_id text := nullif(trim(p_row ->> 'id'), '');
  m jsonb;
  r text[] := '{}';
  l jsonb;
begin
  if v_id is not null then r := object_reforms(v_entity, v_id); end if;
  m := coalesce(object_record(v_entity, v_id), '{}')
       || case when jsonb_typeof(p_row -> 'fields') = 'object' then p_row -> 'fields' else '{}' end;
  case v_entity
    when 'workstream', 'reform_stage', 'readiness_assessment', 'indicator_value' then
      r := r || parent_reforms('reform', m ->> 'reform_id');
    when 'milestone' then
      r := r || parent_reforms('reform', m ->> 'reform_id') || parent_reforms('deliverable', m ->> 'deliverable_id');
    when 'deliverable' then r := r || parent_reforms('workstream', m ->> 'workstream_id');
    when 'activity' then r := r || parent_reforms('deliverable', m ->> 'deliverable_id');
    when 'action' then
      r := r || parent_reforms(m ->> 'source_type', m ->> 'source_id');
      -- A source created in the same package: the reforms it will be linked to.
      if m ->> 'source_type' in ('decision', 'risk', 'adaptation')
         and m ->> 'source_id' is not null
         and not object_exists(m ->> 'source_type', m ->> 'source_id')
         and jsonb_typeof(p_row -> 'source_reforms') = 'array' then
        r := r || array(select x from jsonb_array_elements_text(p_row -> 'source_reforms') x where x ~ '^RA[0-9]$');
      end if;
    else null;
  end case;
  if jsonb_typeof(p_row -> 'links') = 'array' then
    for l in select value from jsonb_array_elements(p_row -> 'links') loop
      r := r || parent_reforms(l ->> 'object_type', l ->> 'object_id');
    end loop;
  end if;
  return coalesce((select array_agg(distinct x order by x) from unnest(r) x where x is not null), '{}');
end $$;
