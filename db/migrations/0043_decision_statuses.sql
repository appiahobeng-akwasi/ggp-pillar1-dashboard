-- 0043: plainer decision statuses (decision 175, alignment meeting of 24 Nov 2026).
--
-- The minutes ask for statuses such as Open, In progress and Closed, with On hold where needed.
-- Two are added: in_progress (work on the decision has started) and on_hold (paused). The four
-- that exist stay: implemented is what the review pack's "decisions implemented since the last
-- review" reads, and closed and cancelled are already in use. A decision that is open, in progress
-- or on hold still needs following up, so all three count as open decisions (the reform summary
-- here; the pages and the review pack in the app). Plain Postgres.

alter table decisions drop constraint decisions_status_check;
alter table decisions add constraint decisions_status_check
  check (status in ('open', 'in_progress', 'on_hold', 'implemented', 'closed', 'cancelled'));

insert into lookup_values (list_name, code, label_en, label_fr, sort_order) values
  ('decision_status', 'in_progress', 'In progress', 'En cours', 2),
  ('decision_status', 'on_hold', 'On hold', 'En attente', 3)
on conflict (list_name, code) do update set label_en = excluded.label_en, label_fr = excluded.label_fr, sort_order = excluded.sort_order, is_active = true;
update lookup_values set sort_order = case code when 'open' then 1 when 'implemented' then 4 when 'closed' then 5 when 'cancelled' then 6 else sort_order end
 where list_name = 'decision_status';

-- As 0038, with open decisions counted as open, in progress or on hold.
create or replace view v_reform_summary with (security_invoker = on) as
  select r.reform_id, r.name_en,
         (reform_current_stages(r.reform_id))[cardinality(reform_current_stages(r.reform_id))] as current_stage,
         count(*) filter (where f.object_type = 'milestone' and f.status not in ('complete','cancelled') and f.due_date <= current_date + 30) as milestones_due_30d,
         count(*) filter (where f.days_overdue > 0) as items_overdue,
         count(*) filter (where f.is_stale and f.status not in ('complete','cancelled')) as items_stale,
         count(*) filter (where f.rag = 'red') as items_red,
         count(*) filter (where f.rag = 'amber') as items_amber,
         (select count(*) from risk_links rl join v_risk_register k using (risk_id) where rl.object_type = 'reform' and rl.object_id = r.reform_id and k.status <> 'closed') as risks_open,
         (select count(*) from risk_links rl join v_risk_register k using (risk_id) where rl.object_type = 'reform' and rl.object_id = r.reform_id and k.status <> 'closed' and k.inherent_score >= 15) as risks_high,
         (select count(*) from decision_links dl join v_decision_log d using (decision_id) where dl.object_type = 'reform' and dl.object_id = r.reform_id and d.status in ('open', 'in_progress', 'on_hold')) as decisions_open,
         coalesce(r.rag_override,
           case when count(*) filter (where f.rag = 'red') > 0 then 'red'
                when count(*) filter (where f.rag = 'amber') > 0 then 'amber'
                when count(f.object_id) = 0 then 'grey' else 'green' end) as rag,
         reform_current_stages(r.reform_id) as current_stages
    from reforms r left join v_delivery_flags f on f.reform_id = r.reform_id
   group by r.reform_id;
