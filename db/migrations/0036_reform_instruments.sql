-- 0036: reform instruments and institutional owners (Revised Scope of Work, 18 Nov 2026; decisions
-- 142 to 144). Step 2 of the requirements reset.
--
-- A reform instrument (a law, decree, ministerial order, standard, framework) is a row of
-- deliverables. This migration lets the dashboard say, for each one, what kind of instrument it
-- is, which institution owns it, where it is on the eight pathway stages and what comes next.
--
-- 1. deliverables.instrument_type: the kind of instrument, from a controlled list. Nobody has
--    recorded one yet (the source gives none), so it stays empty until an update names it.
-- 2. v_delivery_items and v_delivery_flags gain the institution: the record's own
--    (owner_institution) and the effective one (institution), with where that one comes from.
-- 3. v_instruments: one row per instrument with its stage, worked out from its own milestones.
-- 4. owner_institution and instrument_type may be changed by a submission, through the gate and
--    approval like any other field. Nobody writes them directly.
--
-- No new table, so no new policy: the views run with the reader's rights (security_invoker), and
-- the tables underneath already decide who sees which row.

-- ---------------------------------------------------------------------------
-- 1. The kind of instrument
-- ---------------------------------------------------------------------------
alter table deliverables add column instrument_type text;
alter table deliverables add constraint deliverables_instrument_type_check check (instrument_type in (
  'law', 'decree', 'ministerial_order', 'regulation', 'standards_norms', 'policy_framework', 'roadmap',
  'regulatory_guideline', 'methodology', 'institutional_framework', 'mou', 'technical_instrument'
));
comment on column deliverables.instrument_type is 'The kind of reform instrument (list instrument_type). Empty until someone records it; never guessed.';

insert into lookup_values (list_name, code, label_en, label_fr, sort_order) values
  ('instrument_type', 'law',                     'Law',                                'Loi',                                        1),
  ('instrument_type', 'decree',                  'Decree',                             'Décret',                                     2),
  ('instrument_type', 'ministerial_order',       'Ministerial order',                  'Arrêté ministériel',                         3),
  ('instrument_type', 'regulation',              'Regulation',                         'Règlement',                                  4),
  ('instrument_type', 'standards_norms',         'Standards and norms',                'Normes et standards',                        5),
  ('instrument_type', 'policy_framework',        'Policy framework',                   'Cadre de politique',                         6),
  ('instrument_type', 'roadmap',                 'Roadmap',                            'Feuille de route',                           7),
  ('instrument_type', 'regulatory_guideline',    'Regulatory guideline',               'Directive réglementaire',                    8),
  ('instrument_type', 'methodology',             'Methodology',                        'Méthodologie',                               9),
  ('instrument_type', 'institutional_framework', 'Institutional framework',            'Cadre institutionnel',                      10),
  ('instrument_type', 'mou',                     'Memorandum of understanding',        'Protocole d''accord',                       11),
  ('instrument_type', 'technical_instrument',    'Technical or regulatory instrument', 'Instrument technique ou réglementaire',     12)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 2. The institution on every delivery item
--
-- The effective institution is the record's own; failing that its instrument's (deliverable);
-- failing that its workstream's. A milestone with no instrument has only its own: the reform
-- itself names no institution. institution_from says which of the three it is ('own',
-- 'deliverable', 'workstream'), so a page can say where an inherited one comes from.
-- A blank value counts as none. The three columns go at the end, so views built on these two
-- keep working.
-- ---------------------------------------------------------------------------
create or replace view v_delivery_items with (security_invoker = on) as
  select 'workstream'::text as object_type, w.workstream_id as object_id, w.reform_id, w.name, w.owner_person_id, w.start_date, w.due_date, w.forecast_date,
         w.actual_date, w.status, w.progress_pct, w.next_action, w.blocker, w.updated_at, w.last_confirmed_at,
         coalesce(w.rag_override, computed_rag(w.status, w.start_date, w.due_date, w.forecast_date, w.progress_pct)) as rag,
         w.workstream_id as workstream_id, null::text as deliverable_id, w.is_sample, w.baseline_date,
         nullif(btrim(w.owner_institution), '') as owner_institution,
         nullif(btrim(w.owner_institution), '') as institution,
         case when nullif(btrim(w.owner_institution), '') is not null then 'own' end as institution_from
    from workstreams w where w.archived_at is null
  union all
  select 'deliverable', d.deliverable_id, w.reform_id, d.name, d.owner_person_id, d.start_date, d.due_date, d.forecast_date, d.actual_date, d.status,
         d.progress_pct, d.next_action, d.blocker, d.updated_at, d.last_confirmed_at,
         coalesce(d.rag_override, computed_rag(d.status, d.start_date, d.due_date, d.forecast_date, d.progress_pct)), w.workstream_id, d.deliverable_id, d.is_sample, d.baseline_date,
         nullif(btrim(d.owner_institution), ''),
         coalesce(nullif(btrim(d.owner_institution), ''), nullif(btrim(w.owner_institution), '')),
         case when nullif(btrim(d.owner_institution), '') is not null then 'own'
              when nullif(btrim(w.owner_institution), '') is not null then 'workstream' end
    from deliverables d join workstreams w using (workstream_id) where d.archived_at is null
  union all
  select 'activity', a.activity_id, w.reform_id, a.name, a.owner_person_id, a.start_date, a.due_date, a.forecast_date, a.actual_date, a.status,
         a.progress_pct, a.next_action, a.blocker, a.updated_at, a.last_confirmed_at,
         computed_rag(a.status, a.start_date, a.due_date, a.forecast_date, a.progress_pct), w.workstream_id, d.deliverable_id, a.is_sample, a.baseline_date,
         nullif(btrim(a.owner_institution), ''),
         coalesce(nullif(btrim(a.owner_institution), ''), nullif(btrim(d.owner_institution), ''), nullif(btrim(w.owner_institution), '')),
         case when nullif(btrim(a.owner_institution), '') is not null then 'own'
              when nullif(btrim(d.owner_institution), '') is not null then 'deliverable'
              when nullif(btrim(w.owner_institution), '') is not null then 'workstream' end
    from activities a join deliverables d using (deliverable_id) join workstreams w using (workstream_id) where a.archived_at is null
  union all
  select 'milestone', m.milestone_id, m.reform_id, m.name, m.owner_person_id, null, m.planned_date, m.forecast_date, m.actual_date, m.status,
         case m.status when 'complete' then 100 when 'not_started' then 0 end, m.next_action, m.blocker, m.updated_at, m.last_confirmed_at,
         computed_rag(m.status, null, m.planned_date, m.forecast_date, null), null, m.deliverable_id, m.is_sample, m.baseline_date,
         nullif(btrim(m.owner_institution), ''),
         coalesce(nullif(btrim(m.owner_institution), ''), nullif(btrim(d.owner_institution), ''), nullif(btrim(w.owner_institution), '')),
         case when nullif(btrim(m.owner_institution), '') is not null then 'own'
              when nullif(btrim(d.owner_institution), '') is not null then 'deliverable'
              when nullif(btrim(w.owner_institution), '') is not null then 'workstream' end
    from milestones m
    left join deliverables d on d.deliverable_id = m.deliverable_id
    left join workstreams w on w.workstream_id = d.workstream_id
   where m.archived_at is null;

create or replace view v_delivery_flags with (security_invoker = on) as
  select i.object_type, i.object_id, i.reform_id, i.name, i.owner_person_id, i.start_date, i.due_date, i.forecast_date, i.actual_date,
         i.status, i.progress_pct, i.next_action, i.blocker, i.updated_at, i.last_confirmed_at, i.rag, i.workstream_id, i.deliverable_id,
         case when i.status not in ('complete','cancelled') and i.due_date < current_date then current_date - i.due_date else 0 end as days_overdue,
         case when i.status not in ('complete','cancelled') and i.due_date >= current_date then i.due_date - current_date end as days_to_due,
         current_date - coalesce(i.last_confirmed_at, i.updated_at)::date as days_since_update,
         (current_date - coalesce(i.last_confirmed_at, i.updated_at)::date) > 30 as is_stale,
         i.is_sample,
         i.baseline_date,
         x.slip_days,
         delivery_tolerance(x.slip_days) as tolerance,
         i.owner_institution,
         i.institution,
         i.institution_from
    from v_delivery_items i
    cross join lateral (
      select case
               when i.baseline_date is null or i.status = 'cancelled' then null
               when i.status = 'complete' then greatest(coalesce(i.actual_date, i.due_date) - i.baseline_date, 0)
               else greatest(greatest(coalesce(i.forecast_date, i.due_date), current_date) - i.baseline_date, 0)
             end as slip_days
    ) x;

-- ---------------------------------------------------------------------------
-- 3. Where each instrument is on the pathway (decision 142)
--
-- An instrument's stage is worked out from its own milestones: those that name a pathway stage
-- and are neither cancelled nor archived. Nothing is typed. For each of the eight stages:
--   none     no milestone at the stage;
--   done     at least one, and every one is complete;
--   current  not all complete, and at least one is complete or has a status other than
--            not started (on track, at risk, delayed or blocked);
--   planned  none complete and every one not started.
-- The rule lives in one function; the pages read its result and never work a stage out themselves.
-- ---------------------------------------------------------------------------
create or replace function instrument_stage_state(p_total int, p_complete int, p_started int) returns text
language sql immutable as $$
  select case
           when coalesce(p_total, 0) = 0 then 'none'
           when p_complete = p_total then 'done'
           when p_started > 0 then 'current'
           else 'planned'
         end
$$;
comment on function instrument_stage_state(int, int, int) is
  'State of one pathway stage for a reform instrument (decision 142), from its milestones at that stage: how many, how many complete, how many complete or under way.';

-- One row per instrument that is not archived.
--   stage_states   the eight states in pathway order;
--   stage          the headline stage: the furthest stage that is current; if none is, the
--                  furthest that is done; if none is, null (not started);
--   stage_state    'current' or 'reached', saying which of the two the headline is;
--   stage_number   its place on the pathway, 1 to 8;
--   next_milestone_*  the instrument's next open milestone (not complete, not cancelled) by
--                  planned date, undated last, then by ID.
-- Milestone counts leave cancelled and archived milestones out.
create view v_instruments with (security_invoker = on) as
  select d.deliverable_id, w.reform_id, d.workstream_id, w.name as workstream_name, d.name, d.description, d.instrument_type,
         nullif(btrim(d.owner_institution), '') as owner_institution,
         coalesce(nullif(btrim(d.owner_institution), ''), nullif(btrim(w.owner_institution), '')) as institution,
         case when nullif(btrim(d.owner_institution), '') is not null then 'own'
              when nullif(btrim(w.owner_institution), '') is not null then 'workstream' end as institution_from,
         d.owner_person_id, d.start_date, d.due_date, d.forecast_date, d.actual_date, d.status,
         coalesce(d.rag_override, computed_rag(d.status, d.start_date, d.due_date, d.forecast_date, d.progress_pct)) as rag,
         d.progress_pct, d.is_sample,
         mc.milestones_total, mc.milestones_complete,
         st.stage_states,
         coalesce(st.current_stage, st.done_stage) as stage,
         case when st.current_stage is not null then 'current' when st.done_stage is not null then 'reached' end as stage_state,
         coalesce(st.current_number, st.done_number) as stage_number,
         nx.milestone_id as next_milestone_id, nx.name as next_milestone_name, nx.planned_date as next_milestone_date, nx.pathway_stage as next_milestone_stage
    from deliverables d
    join workstreams w using (workstream_id)
    cross join lateral (
      select count(*)::int as milestones_total, (count(*) filter (where m.status = 'complete'))::int as milestones_complete
        from milestones m
       where m.deliverable_id = d.deliverable_id and m.status <> 'cancelled' and m.archived_at is null
    ) mc
    cross join lateral (
      select array_agg(s.state order by s.number) as stage_states,
             (array_agg(s.code order by s.number desc) filter (where s.state = 'current'))[1] as current_stage,
             max(s.number) filter (where s.state = 'current') as current_number,
             (array_agg(s.code order by s.number desc) filter (where s.state = 'done'))[1] as done_stage,
             max(s.number) filter (where s.state = 'done') as done_number
        from (
          select ps.code, (row_number() over (order by ps.sort_order))::int as number,
                 instrument_stage_state(count(m.milestone_id)::int,
                                        (count(m.milestone_id) filter (where m.status = 'complete'))::int,
                                        (count(m.milestone_id) filter (where m.status <> 'not_started'))::int) as state
            from pathway_stages ps
            left join milestones m on m.pathway_stage = ps.code and m.deliverable_id = d.deliverable_id
                                  and m.status <> 'cancelled' and m.archived_at is null
           group by ps.code, ps.sort_order
        ) s
    ) st
    left join lateral (
      select m.milestone_id, m.name, m.planned_date, m.pathway_stage
        from milestones m
       where m.deliverable_id = d.deliverable_id and m.status not in ('complete', 'cancelled') and m.archived_at is null
       order by m.planned_date nulls last, m.milestone_id
       limit 1
    ) nx on true
   where d.archived_at is null;
comment on view v_instruments is 'One row per reform instrument (deliverable) with its institution, its stage on the pathway worked out from its milestones, and its next milestone (decision 142).';

-- ---------------------------------------------------------------------------
-- 4. Changed only through a submission, the gate and approval
-- ---------------------------------------------------------------------------
update submission_entities set writable_columns = writable_columns || array['owner_institution']
 where entity in ('workstream', 'deliverable', 'activity', 'milestone')
   and not ('owner_institution' = any (writable_columns));
update submission_entities set writable_columns = writable_columns || array['instrument_type']
 where entity = 'deliverable'
   and not ('instrument_type' = any (writable_columns));
