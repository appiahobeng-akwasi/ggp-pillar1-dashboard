// The one query behind the Connections graph (decision 212). It is run as the signed-in person
// (asUser), so row-level security decides what comes back: a government counterpart gets their own
// reforms, the risks, decisions and evidence shared with them, and nothing else. Kept in its own
// file, with no imports, so the database tests run the very same text (tests/db/link-graph.test.ts).
//
// $1: whether to read indicators (programme staff only; the database refuses anyone else anyway).
// $2: the lists whose labels the page needs.
export const GRAPH_LOOKUPS = ['delivery_status', 'risk_status', 'decision_status', 'validation_status'];

export const GRAPH_SQL = `
select
  coalesce((select json_agg(t order by t.reform_id) from (
      select reform_id, name_en, name_fr from reforms
  ) t), '[]'::json) as reforms,
  coalesce((select json_agg(t) from (
      select 'workstream' as object_type, w.workstream_id as object_id, w.name, w.status, w.reform_id,
             'reform' as parent_type, w.reform_id as parent_id,
             nullif(btrim(w.owner_institution), '') as owner_institution, w.is_sample
        from workstreams w
       where w.archived_at is null
      union all
      select 'deliverable', d.deliverable_id, d.name, d.status, w.reform_id,
             'workstream', d.workstream_id,
             nullif(btrim(d.owner_institution), ''), d.is_sample
        from deliverables d join workstreams w on w.workstream_id = d.workstream_id
       where d.archived_at is null
      union all
      select 'activity', a.activity_id, a.name, a.status, w.reform_id,
             'deliverable', a.deliverable_id,
             nullif(btrim(a.owner_institution), ''), a.is_sample
        from activities a
        join deliverables d on d.deliverable_id = a.deliverable_id
        join workstreams w on w.workstream_id = d.workstream_id
       where a.archived_at is null
      union all
      select 'milestone', m.milestone_id, m.name, m.status, m.reform_id,
             case when m.deliverable_id is not null then 'deliverable' when m.reform_id is not null then 'reform' end,
             coalesce(m.deliverable_id, m.reform_id),
             nullif(btrim(m.owner_institution), ''), m.is_sample
        from milestones m
       where m.archived_at is null
  ) t), '[]'::json) as items,
  coalesce((select json_agg(t) from (
      select e.evidence_id, e.title, e.validation_status,
             (select count(*)::int from evidence_links l where l.evidence_id = e.evidence_id) as link_count
        from v_evidence_register e
  ) t), '[]'::json) as evidence,
  coalesce((select json_agg(t) from (
      select r.risk_id, r.description, r.status,
             (select count(*)::int from risk_links l where l.risk_id = r.risk_id) as link_count,
             (select count(*)::int from risk_links l where l.risk_id = r.risk_id and l.object_type <> 'reform') as beyond_reform
        from v_risk_register r
  ) t), '[]'::json) as risks,
  coalesce((select json_agg(t) from (
      select d.decision_id, d.summary, d.status,
             (select count(*)::int from decision_links l where l.decision_id = d.decision_id) as link_count,
             (select count(*)::int from decision_links l where l.decision_id = d.decision_id and l.object_type <> 'reform') as beyond_reform
        from v_decision_log d
  ) t), '[]'::json) as decisions,
  coalesce((select json_agg(t) from (
      select indicator_code, name_en, name_fr from indicators where is_active and $1::boolean
  ) t), '[]'::json) as indicators,
  coalesce((select json_agg(t) from (
      select 'supports' as kind, 'evidence' as from_type, evidence_id as from_id, object_type as to_type, object_id as to_id from evidence_links
      union all
      select 'threatens', 'risk', risk_id, object_type, object_id from risk_links
      union all
      select 'decided', 'decision', decision_id, object_type, object_id from decision_links
      union all
      select 'measures', 'indicator', indicator_code, 'reform', reform_id from indicator_reform_links where $1::boolean
      union all
      select 'waits', from_type, from_id, to_type, to_id from dependencies
  ) t), '[]'::json) as links,
  coalesce((select json_agg(t) from (
      select s.stage_record_id, s.reform_id, p.label_en, p.label_fr
        from reform_stages s join pathway_stages p on p.code = s.stage
  ) t), '[]'::json) as stages,
  coalesce((select json_agg(t) from (
      select list_name, code, label_en, label_fr from lookup_values where list_name = any ($2::text[])
  ) t), '[]'::json) as lookups
`;
