-- 0027: stage gates (decision 109, PRINCE2 "managing by stages").
--
-- Before a reform leaves a stage, five things are checked. Four are computed from the records;
-- the fifth is the gate decision itself, recorded as an ordinary decision (decisions table,
-- through the gate and approval) linked to the stage record:
--   1. evidence    at least one evidence item is linked to the stage, and all of them are validated;
--   2. risks       every open risk on the reform has a review date that has not passed;
--   3. owners      every open delivery item in the reform has a named owner (a person);
--   4. next        the next stage has a named responsible person (the last stage has none to name);
--   5. decision    a go, hold or stop decision is recorded for the stage
--                  (decision_type continue = go, pause = hold, stop = stop).
-- The view does not block anything: the decision makers may go ahead with gaps, and the panel
-- shows which checks were open when they did.

create or replace view v_stage_gates with (security_invoker = on) as
  with ordered as (
    select s.stage_record_id, s.reform_id, s.stage, s.status,
           lead(s.stage_record_id) over w as next_stage_record_id,
           lead(s.responsible_person_id) over w as next_responsible_person_id
      from reform_stages s join pathway_stages ps on ps.code = s.stage
    window w as (partition by s.reform_id order by ps.sort_order)
  )
  select o.stage_record_id, o.reform_id, o.stage, o.status,
         ev.linked as evidence_linked,
         ev.validated as evidence_validated,
         rk.open as risks_open,
         rk.review_due as risks_review_due,
         it.open as items_open,
         it.no_owner as items_no_owner,
         o.next_stage_record_id,
         (o.next_stage_record_id is null or o.next_responsible_person_id is not null) as next_responsible_named,
         gd.decision_id as gate_decision_id,
         gd.decision_type as gate_decision_type,
         gd.decision_date as gate_decision_date,
         gd.decision_maker as gate_decision_maker,
         (ev.linked > 0 and ev.validated = ev.linked) as check_evidence,
         (rk.review_due = 0) as check_risks,
         (it.no_owner = 0) as check_owners,
         (o.next_stage_record_id is null or o.next_responsible_person_id is not null) as check_next,
         (gd.decision_id is not null) as check_decision
    from ordered o
    cross join lateral (
      select count(*)::int as linked, count(*) filter (where e.validation_status = 'validated')::int as validated
        from evidence_links l join evidence_items e using (evidence_id)
       where l.object_type = 'reform_stage' and l.object_id = o.stage_record_id
    ) ev
    cross join lateral (
      select count(*)::int as open, count(*) filter (where k.review_date is null or k.review_date < current_date)::int as review_due
        from risk_links l join risks k using (risk_id)
       where l.object_type = 'reform' and l.object_id = o.reform_id and k.status <> 'closed'
    ) rk
    cross join lateral (
      select count(*)::int as open, count(*) filter (where i.owner_person_id is null)::int as no_owner
        from v_delivery_items i
       where i.reform_id = o.reform_id and i.status not in ('complete', 'cancelled')
    ) it
    left join lateral (
      select d.decision_id, d.decision_type, d.decision_date, d.decision_maker
        from decision_links l join decisions d using (decision_id)
       where l.object_type = 'reform_stage' and l.object_id = o.stage_record_id
         and d.decision_type in ('continue', 'pause', 'stop') and d.status <> 'cancelled'
       order by d.decision_date desc, d.decision_id desc
       limit 1
    ) gd on true;

comment on view v_stage_gates is 'The stage gate checklist for each stage record (decision 109): four computed checks and the latest go, hold or stop decision.';
