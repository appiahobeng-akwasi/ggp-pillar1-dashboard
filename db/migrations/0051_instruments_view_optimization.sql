-- Migration 0051: replace per-deliverable lateral milestone scans in v_instruments with
-- pre-aggregated CTEs so Pathway scales flatly as milestones grow (1 scan instead of 3*N).
-- Exact column list, types, and security_invoker = on preserved from migration 0036.

create or replace view v_instruments with (security_invoker = on) as
  with active_ms as (
    select m.deliverable_id, m.milestone_id, m.name, m.planned_date, m.pathway_stage, m.status
      from milestones m
     where m.deliverable_id is not null and m.status <> 'cancelled' and m.archived_at is null
  ),
  mc as (
    select deliverable_id,
           count(*)::int as milestones_total,
           (count(*) filter (where status = 'complete'))::int as milestones_complete
      from active_ms
     group by deliverable_id
  ),
  stage_counts as (
    select deliverable_id, pathway_stage,
           count(*)::int as total,
           (count(*) filter (where status = 'complete'))::int as done,
           (count(*) filter (where status <> 'not_started'))::int as started
      from active_ms
     where pathway_stage is not null
     group by deliverable_id, pathway_stage
  ),
  ordered_stages as (
    select code, (row_number() over (order by sort_order))::int as number
      from pathway_stages
  ),
  st as (
    select d.deliverable_id,
           array_agg(s.state order by s.number) as stage_states,
           (array_agg(s.code order by s.number desc) filter (where s.state = 'current'))[1] as current_stage,
           max(s.number) filter (where s.state = 'current') as current_number,
           (array_agg(s.code order by s.number desc) filter (where s.state = 'done'))[1] as done_stage,
           max(s.number) filter (where s.state = 'done') as done_number
      from deliverables d
      cross join ordered_stages os
      left join stage_counts sc on sc.deliverable_id = d.deliverable_id and sc.pathway_stage = os.code
      cross join lateral (
        select os.code, os.number,
               instrument_stage_state(coalesce(sc.total, 0), coalesce(sc.done, 0), coalesce(sc.started, 0)) as state
      ) s
     where d.archived_at is null
     group by d.deliverable_id
  ),
  nx as (
    select distinct on (deliverable_id) deliverable_id, milestone_id, name, planned_date, pathway_stage
      from active_ms
     where status <> 'complete'
     order by deliverable_id, planned_date nulls last, milestone_id
  )
  select d.deliverable_id, w.reform_id, d.workstream_id, w.name as workstream_name, d.name, d.description, d.instrument_type,
         nullif(btrim(d.owner_institution), '') as owner_institution,
         coalesce(nullif(btrim(d.owner_institution), ''), nullif(btrim(w.owner_institution), '')) as institution,
         case when nullif(btrim(d.owner_institution), '') is not null then 'own'
              when nullif(btrim(w.owner_institution), '') is not null then 'workstream' end as institution_from,
         d.owner_person_id, d.start_date, d.due_date, d.forecast_date, d.actual_date, d.status,
         coalesce(d.rag_override, computed_rag(d.status, d.start_date, d.due_date, d.forecast_date, d.progress_pct)) as rag,
         d.progress_pct, d.is_sample,
         coalesce(mc.milestones_total, 0) as milestones_total,
         coalesce(mc.milestones_complete, 0) as milestones_complete,
         st.stage_states,
         coalesce(st.current_stage, st.done_stage) as stage,
         case when st.current_stage is not null then 'current' when st.done_stage is not null then 'reached' end as stage_state,
         coalesce(st.current_number, st.done_number) as stage_number,
         nx.milestone_id as next_milestone_id, nx.name as next_milestone_name, nx.planned_date as next_milestone_date, nx.pathway_stage as next_milestone_stage
    from deliverables d
    join workstreams w using (workstream_id)
    left join mc on mc.deliverable_id = d.deliverable_id
    left join st on st.deliverable_id = d.deliverable_id
    left join nx on nx.deliverable_id = d.deliverable_id
   where d.archived_at is null;
