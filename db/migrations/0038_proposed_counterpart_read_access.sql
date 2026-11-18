-- 0038: PROPOSED, not yet decided (open question 51; decision 149 records the proposal).
--
-- The Revised Scope of Work of 18 Nov 2026 makes institutional counterparts the main audience.
-- Its "External / Institutional Viewer" reads approved content and must be able to answer: what
-- risks or decisions need attention, and what evidence shows progress? Until now a counterpart
-- (app role viewer_counterpart) read the reforms in their scope with their workstreams,
-- instruments, activities, milestones and stages, and nothing of risks, decisions or actions.
--
-- This migration lets a counterpart read, for the reforms in their scope only:
--   * the risks and decisions linked to those reforms or to an item in them,
--   * the actions that came from those risks and decisions, or from an item in those reforms,
--   * the evidence register entries linked to any of those records.
-- They still change nothing, and nothing about any other reform reaches them.
--
-- How, and why it is not four more row policies. Row-level security works on rows, not
-- columns, and every signed-in person shares one database role, so a row policy on risks would
-- hand a counterpart the whole row: the owner as the source wrote it (often a person's name),
-- who decided, internal comments, and the storage path of a restricted file. So:
--   1. The three link tables hold IDs only. They get an ordinary read policy for counterparts.
--   2. risks, decisions, actions and restricted evidence get NO new policy. A counterpart reads
--      them through four functions that return only the columns named below.
--   3. Four views (security_invoker, so nothing bypasses row-level security) put the two
--      together: programme staff get every row through the table's own policy, a counterpart
--      gets the shared columns from the function. Pages read the views and show what comes back.
--
-- To withdraw the proposal before it is merged: delete this file and the page changes that came
-- with it. After it is merged: a new migration that drops the three policies and makes the four
-- counterpart_*() functions return no rows. No other migration depends on this one.
--
-- Not widened: adaptations, readiness, who-does-what (RACI), reviews and review packs,
-- escalations, indicators, dependencies, people, institutions, submissions, data quality runs,
-- the audit log and notices. Risks, decisions and actions that belong to no reform stay with
-- programme staff, as does evidence marked internal and evidence that was rejected.

-- 1. Is this record in one of the signed-in person's reforms? --------------------------------
-- Uses the one scope rule, in_reform_scope(). Called from the policies below, so signed-in
-- people may call it; it answers yes or no about their own scope only.
create or replace function object_in_my_reforms(p_type text, p_id text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from unnest(object_reforms(p_type, p_id)) x where in_reform_scope(x))
$$;
comment on function object_in_my_reforms(text, text) is
  'True when the record belongs to a reform in the signed-in person''s scope (proposed, decision 149).';

-- The reforms an action belongs to: those of the decision or risk it came from, or of the
-- delivery item its source names (the rule the Executive view uses, decision 145).
create or replace function action_in_my_reforms(p_source_type text, p_source_id text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when p_source_id is null then false
    when p_source_type in ('decision', 'risk') then object_in_my_reforms(p_source_type, p_source_id)
    else object_in_my_reforms('workstream', p_source_id) or object_in_my_reforms('deliverable', p_source_id)
      or object_in_my_reforms('activity', p_source_id) or object_in_my_reforms('milestone', p_source_id)
  end
$$;
comment on function action_in_my_reforms(text, text) is
  'True when an action''s source is in a reform in the signed-in person''s scope (proposed, decision 149).';

-- 2. Links: a counterpart reads a link when what it points at is in their reforms -------------
-- A risk linked to RA1 and RA2 shows an RA1 counterpart its RA1 link only.
create policy rl_read_cp on risk_links for select using (
  (select my_role()) = 'viewer_counterpart' and object_in_my_reforms(object_type, object_id));
create policy dcl_read_cp on decision_links for select using (
  (select my_role()) = 'viewer_counterpart' and object_in_my_reforms(object_type, object_id));
-- An evidence link is read only when the entry it points at may be shared: not evidence marked
-- internal, and not restricted evidence that was rejected. So a counterpart never learns that
-- such a document exists, and a count of links is a count of what they can read.
--
-- One function answers for the whole link, because anyone signed in can call it: it says yes
-- only for a link that exists, on a record in the caller's own reforms, to an entry that may be
-- shared. Asked about another reform's link, an entry that is not linked to that record, or an
-- ID that does not exist, it gives the same "no", so it cannot be used to find out what exists
-- elsewhere. (A helper that took the evidence ID alone would have told any signed-in person
-- whether a given entry exists and may be shared.)
create or replace function evidence_shared_in_my_reforms(p_type text, p_id text, p_evidence text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select object_in_my_reforms(p_type, p_id)
     and exists (select 1 from evidence_links l join evidence_items e using (evidence_id)
                  where l.evidence_id = p_evidence and l.object_type = p_type and l.object_id = p_id
                    and (e.access_level in ('public', 'external') or (e.access_level = 'restricted' and e.validation_status <> 'rejected')))
$$;
comment on function evidence_shared_in_my_reforms(text, text, text) is
  'True when this evidence link exists, belongs to a record in the signed-in person''s reforms, and points at an entry that may be shown to a counterpart (proposed, decision 149).';

-- The three link policies call their scope function for each row, on purpose: the answer depends
-- on the row's own record, so it cannot be worked out once for the query the way (select my_role())
-- is. Do not move these calls into a subquery to "fix" the per-row cost; that would test one row
-- and apply the answer to all.
create policy evl_read_cp on evidence_links for select using (
  (select my_role()) = 'viewer_counterpart' and evidence_shared_in_my_reforms(object_type, object_id, evidence_id));

-- 3. The shared columns, for counterparts only ------------------------------------------------
-- Left out of risks: owner_person_id, owner_text, source, updated_by.
create or replace function counterpart_risks()
returns table (risk_id text, category text, description text, likelihood int, impact int, inherent_score int,
               mitigation text, "trigger" text, residual_likelihood int, residual_impact int, residual_score int,
               treatment text, review_date date, status text, updated_at timestamptz, last_confirmed_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select k.risk_id, k.category, k.description, k.likelihood, k.impact, k.inherent_score, k.mitigation, k.trigger,
         k.residual_likelihood, k.residual_impact, k.residual_score, k.treatment, k.review_date, k.status,
         k.updated_at, k.last_confirmed_at
    from risks k
   where (select my_role()) = 'viewer_counterpart' and object_in_my_reforms('risk', k.risk_id)
$$;
comment on function counterpart_risks() is
  'Risks of the signed-in counterpart''s reforms, without owner, source or who changed them (proposed, decision 149).';

-- Left out of decisions: decision_maker, follow_up_owner_person_id, follow_up_owner_text,
-- review_id, updated_by.
create or replace function counterpart_decisions()
returns table (decision_id text, decision_date date, decision_type text, decision_body text, governance_tier int,
               summary text, reason text, follow_up_action text, follow_up_due date, status text, pathway_stage text,
               updated_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.decision_id, d.decision_date, d.decision_type, d.decision_body, d.governance_tier, d.summary, d.reason,
         d.follow_up_action, d.follow_up_due, d.status, d.pathway_stage, d.updated_at
    from decisions d
   where (select my_role()) = 'viewer_counterpart' and object_in_my_reforms('decision', d.decision_id)
$$;
comment on function counterpart_decisions() is
  'Decisions of the signed-in counterpart''s reforms, without who decided or who follows up (proposed, decision 149).';

-- Left out of actions: owner_person_id, comments, updated_by.
create or replace function counterpart_actions()
returns table (action_id text, source_type text, source_id text, description text, owner_institution text,
               due_date date, status text, completed_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select a.action_id, a.source_type, a.source_id, a.description, a.owner_institution, a.due_date, a.status,
         a.completed_at, a.updated_at
    from actions a
   where (select my_role()) = 'viewer_counterpart' and action_in_my_reforms(a.source_type, a.source_id)
$$;
comment on function counterpart_actions() is
  'Actions arising in the signed-in counterpart''s reforms, without the named person or comments (proposed, decision 149).';

-- The register entry of restricted evidence: what it is, never the file. Left out: file_path,
-- file_sha256, file_mime, file_bytes, external_url, reference_text, source_type, uploaded_by,
-- uploaded_by_text, validated_by, validated_at, rejection_reason. Evidence marked external or
-- public is already read from the table itself (ev_read_cp, migration 0021), with its file.
create or replace function counterpart_evidence()
returns table (evidence_id text, title text, evidence_type text, evidence_date date, source_institution text,
               validation_status text, access_level text, pathway_stage text, updated_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select e.evidence_id, e.title, e.evidence_type, e.evidence_date, e.source_institution, e.validation_status,
         e.access_level, e.pathway_stage, e.updated_at
    from evidence_items e
   where (select my_role()) = 'viewer_counterpart'
     and e.access_level = 'restricted' and e.validation_status <> 'rejected'
     and object_in_my_reforms('evidence_item', e.evidence_id)
$$;
comment on function counterpart_evidence() is
  'Register entries of restricted evidence in the signed-in counterpart''s reforms: no file, link or uploader (proposed, decision 149).';

-- 4. What each reader may read, in one place ---------------------------------------------------
-- First branch: the table, through its own policy (programme staff; nothing for a counterpart).
-- Second branch: the shared columns (a counterpart; nothing for anyone else).
create view v_risk_register with (security_invoker = on) as
  select risk_id, category, description, likelihood, impact, inherent_score, mitigation, trigger, residual_likelihood,
         residual_impact, residual_score, treatment, review_date, status, updated_at, last_confirmed_at,
         owner_person_id, owner_text
    from risks
  union all
  select risk_id, category, description, likelihood, impact, inherent_score, mitigation, trigger, residual_likelihood,
         residual_impact, residual_score, treatment, review_date, status, updated_at, last_confirmed_at,
         null::uuid, null::text
    from counterpart_risks();
comment on view v_risk_register is
  'The risks the reader may read. Counterparts get their reforms'' risks with no owner (proposed, decision 149).';

create view v_decision_log with (security_invoker = on) as
  select decision_id, decision_date, decision_type, decision_body, governance_tier, summary, reason, follow_up_action,
         follow_up_due, status, pathway_stage, updated_at, decision_maker, follow_up_owner_person_id, follow_up_owner_text
    from decisions
  union all
  select decision_id, decision_date, decision_type, decision_body, governance_tier, summary, reason, follow_up_action,
         follow_up_due, status, pathway_stage, updated_at, null::text, null::uuid, null::text
    from counterpart_decisions();
comment on view v_decision_log is
  'The decisions the reader may read. Counterparts get their reforms'' decisions with no named person (proposed, decision 149).';

create view v_action_list with (security_invoker = on) as
  select action_id, source_type, source_id, description, owner_institution, due_date, status, completed_at, updated_at,
         owner_person_id
    from actions
  union all
  select action_id, source_type, source_id, description, owner_institution, due_date, status, completed_at, updated_at,
         null::uuid
    from counterpart_actions();
comment on view v_action_list is
  'The actions the reader may read. Counterparts get those arising in their reforms, with the institution only (proposed, decision 149).';

-- has_file is true only where the reader may open the file: the row came from the table itself.
create view v_evidence_register with (security_invoker = on) as
  select evidence_id, title, evidence_type, evidence_date, source_institution, validation_status, access_level,
         pathway_stage, updated_at, file_path is not null as has_file
    from evidence_items
  union all
  select evidence_id, title, evidence_type, evidence_date, source_institution, validation_status, access_level,
         pathway_stage, updated_at, false
    from counterpart_evidence();
comment on view v_evidence_register is
  'The evidence entries the reader may read. A counterpart gets the entry of restricted evidence in their reforms, never its file (proposed, decision 149).';

-- 5. The reform summary counts what the reader may read ----------------------------------------
-- The three counts were empty for anyone but programme staff. They now count the risks and
-- decisions the reader can read, which for programme staff is the same figure as before.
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
         (select count(*) from decision_links dl join v_decision_log d using (decision_id) where dl.object_type = 'reform' and dl.object_id = r.reform_id and d.status = 'open') as decisions_open,
         coalesce(r.rag_override,
           case when count(*) filter (where f.rag = 'red') > 0 then 'red'
                when count(*) filter (where f.rag = 'amber') > 0 then 'amber'
                when count(f.object_id) = 0 then 'grey' else 'green' end) as rag,
         reform_current_stages(r.reform_id) as current_stages
    from reforms r left join v_delivery_flags f on f.reform_id = r.reform_id
   group by r.reform_id;
