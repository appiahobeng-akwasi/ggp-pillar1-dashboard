-- 0024: one source for where a reform is on its pathway (decision 103).
--
-- reforms.current_stage and the stage records (reform_stages) disagreed: RA1 was "technical design"
-- on one and "technical design + consultation in progress" on the other, so Portfolio and Pathway
-- showed different answers. From now on the stage records decide. reform_current_stages() gives the
-- stages in progress (or blocked), in pathway order; if none is, the furthest stage completed.
-- v_reform_summary.current_stage becomes the furthest of those, and a new current_stages column
-- carries them all, so pages can say "Technical design + Consultation". reforms.current_stage is
-- no longer read.
--
-- Also: some French stage names were stored as codes (label_fr = 'problem_identified'). They get
-- their French names here; only rows still holding their code are changed.

create or replace function reform_current_stages(p_reform text) returns text[]
language sql stable set search_path = public as $$
  select coalesce(
    (select array_agg(s.stage order by ps.sort_order)
       from reform_stages s join pathway_stages ps on ps.code = s.stage
      where s.reform_id = p_reform and s.status in ('in_progress', 'blocked')),
    (select array[s.stage]
       from reform_stages s join pathway_stages ps on ps.code = s.stage
      where s.reform_id = p_reform and s.status = 'complete'
      order by ps.sort_order desc limit 1)
  );
$$;
comment on function reform_current_stages(text) is 'Stages a reform is at now, from its stage records (decision 103). Runs as the caller, so row-level security applies.';

create or replace view v_reform_summary with (security_invoker = on) as
  select r.reform_id, r.name_en,
         (reform_current_stages(r.reform_id))[cardinality(reform_current_stages(r.reform_id))] as current_stage,
         count(*) filter (where f.object_type = 'milestone' and f.status not in ('complete','cancelled') and f.due_date <= current_date + 30) as milestones_due_30d,
         count(*) filter (where f.days_overdue > 0) as items_overdue,
         count(*) filter (where f.is_stale and f.status not in ('complete','cancelled')) as items_stale,
         count(*) filter (where f.rag = 'red') as items_red,
         count(*) filter (where f.rag = 'amber') as items_amber,
         case when is_internal() or is_privileged_session() then (select count(*) from risk_links rl join risks k using (risk_id) where rl.object_type = 'reform' and rl.object_id = r.reform_id and k.status <> 'closed') end as risks_open,
         case when is_internal() or is_privileged_session() then (select count(*) from risk_links rl join risks k using (risk_id) where rl.object_type = 'reform' and rl.object_id = r.reform_id and k.status <> 'closed' and k.inherent_score >= 15) end as risks_high,
         case when is_internal() or is_privileged_session() then (select count(*) from decision_links dl join decisions d using (decision_id) where dl.object_type = 'reform' and dl.object_id = r.reform_id and d.status = 'open') end as decisions_open,
         coalesce(r.rag_override,
           case when count(*) filter (where f.rag = 'red') > 0 then 'red'
                when count(*) filter (where f.rag = 'amber') > 0 then 'amber'
                when count(f.object_id) = 0 then 'grey' else 'green' end) as rag,
         reform_current_stages(r.reform_id) as current_stages
    from reforms r left join v_delivery_flags f on f.reform_id = r.reform_id
   group by r.reform_id;

update pathway_stages set label_fr = v.label_fr
  from (values
    ('problem_identified', 'Problème identifié'),
    ('reform_agreed', 'Réforme convenue'),
    ('technical_design', 'Conception technique'),
    ('consultation', 'Consultation'),
    ('validation', 'Validation'),
    ('approval', 'Approbation'),
    ('implementation', 'Mise en œuvre'),
    ('institutionalised', 'Institutionnalisée')
  ) as v(code, label_fr)
 where pathway_stages.code = v.code and (pathway_stages.label_fr is null or pathway_stages.label_fr = pathway_stages.code);

update lookup_values l set label_fr = p.label_fr
  from pathway_stages p
 where l.list_name = 'pathway_stage' and l.code = p.code and (l.label_fr is null or l.label_fr = l.code);
