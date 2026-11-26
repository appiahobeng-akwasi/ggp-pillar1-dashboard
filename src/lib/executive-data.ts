// The Executive view's records (decisions 130 and 145), read through row-level security as the
// viewer. One loader for the Executive page and the executive report (decision 182), so the two
// always count the same records. Pure figures and filters are in ./executive.ts.
import type pg from 'pg';
import { OPEN_DECISION_SQL } from './decisions';
import type { EscalationRow, Milestone, Workstream } from './executive';

export type ExecReform = {
  reform_id: string;
  name_en: string;
  name_fr: string | null;
  stage_en: string | null;
  stage_fr: string | null;
  rag: string;
  has_sample: boolean;
};
export type ExecAction = {
  action_id: string;
  source_type: string;
  source_id: string | null;
  description: string;
  institution: string | null;
  /** The named person, for programme staff; counterparts get no person's name (migration 0038). */
  owner: string | null;
  due_date: string | null;
  days_overdue: number;
  reforms: string[];
};
export type ExecMilestone = Milestone & { name: string; rag: string };
export type Label = { code: string; label_en: string; label_fr: string | null };
export type ExecRisk = { risk_id: string; description: string; mitigation: string | null; owner: string | null; reforms: string[] };
export type ExecDecision = { decision_id: string; summary: string; owner: string | null; follow_up_due: string | null; overdue: boolean; reforms: string[] };
export type ExecStage = { reform_id: string; stage: string; label_en: string; label_fr: string | null; status: string; entry_date: string | null };

export async function loadExecutiveData(db: pg.ClientBase) {
  const reforms = await db.query<ExecReform>(
    `select s.reform_id, s.name_en, (select x.name_fr from reforms x where x.reform_id = s.reform_id) as name_fr, (select string_agg(ps.label_en, ' + ' order by ps.sort_order) from unnest(s.current_stages) c join pathway_stages ps on ps.code = c) as stage_en,
            (select string_agg(coalesce(ps.label_fr, ps.label_en), ' + ' order by ps.sort_order) from unnest(s.current_stages) c join pathway_stages ps on ps.code = c) as stage_fr,
            s.rag,
            exists (select 1 from v_delivery_items i where i.reform_id = s.reform_id and i.is_sample) as has_sample
       from v_reform_summary s
      order by s.reform_id`,
  );
  const asOf = await db.query<{ as_of: string | null }>(
    `select max(last_confirmed_at)::text as as_of from v_delivery_flags`,
  );
  // The eight stages in pathway order: the stage filter's choices, and the final stage for the reform status rule.
  const pathway = await db.query<{ code: string; label_en: string; label_fr: string | null }>('select code, label_en, label_fr from pathway_stages order by sort_order');
  const stages = await db.query<ExecStage>(
    `select s.reform_id, s.stage, ps.label_en, ps.label_fr, s.status, s.entry_date::text
       from reform_stages s join pathway_stages ps on ps.code = s.stage order by s.reform_id, ps.sort_order`,
  );
  const trend = await db.query<{ month: string; average_score: string; runs: number }>("select to_char(month, 'YYYY-MM-DD') as month, average_score, runs from quality_trend()");
  const labels = await db.query<{ code: string; label_en: string; label_fr: string | null }>("select code, label_en, label_fr from lookup_values where list_name = 'rag'");
  const statuses = await db.query<{ code: string; label_en: string; label_fr: string | null }>(
    "select code, label_en, label_fr from lookup_values where list_name = 'delivery_status' and code <> 'cancelled' order by sort_order",
  );
  // Every milestone the viewer may see; the figures, lists and filters are worked out from these
  // rows. A milestone belongs to a workstream through its instrument (deliverable).
  const milestones = await db.query<ExecMilestone>(
    `select f.object_id, f.name, f.reform_id, f.status, f.due_date::text, f.days_overdue::int, f.days_to_due::int, f.is_stale, f.is_sample, f.rag,
            f.institution, d.workstream_id
       from v_delivery_flags f left join deliverables d on d.deliverable_id = f.deliverable_id
      where f.object_type = 'milestone'`,
  );
  const workstreams = await db.query<Workstream>(
    `select object_id, reform_id, name, institution, is_sample from v_delivery_flags where object_type = 'workstream' and reform_id is not null order by object_id`,
  );
  // Open high risks and decisions pending, from the views that give each reader what they may
  // read (migration 0038): programme staff every risk and decision, an institutional viewer those
  // of their own reforms with no named person.
  const risks = await db.query<ExecRisk>(
    `select k.risk_id, k.description, k.mitigation, coalesce(p.full_name, k.owner_text) as owner,
            coalesce((select array_agg(l.object_id order by l.object_id) from risk_links l where l.risk_id = k.risk_id and l.object_type = 'reform'), '{}') as reforms
       from v_risk_register k left join people p on p.person_id = k.owner_person_id
      where k.status <> 'closed' and k.inherent_score >= 15
      order by k.inherent_score desc, k.risk_id`,
  );
  const decisions = await db.query<ExecDecision>(
    `select x.decision_id, x.summary, coalesce(p.full_name, x.follow_up_owner_text) as owner,
            x.follow_up_due::text, coalesce(x.follow_up_due < current_date, false) as overdue,
            coalesce((select array_agg(l.object_id order by l.object_id) from decision_links l where l.decision_id = x.decision_id and l.object_type = 'reform'), '{}') as reforms
       from v_decision_log x left join people p on p.person_id = x.follow_up_owner_person_id
      where x.status in ${OPEN_DECISION_SQL}
      order by x.follow_up_due nulls last, x.decision_id`,
  );
  // Open actions (decision 145), from the view of what the reader may read (migration 0038). An
  // action's reforms are those of the record it came from: a decision's or a risk's links, or the
  // reform of the delivery item its source names.
  const actions = await db.query<ExecAction>(
    `select a.action_id, a.source_type, a.source_id, a.description, nullif(btrim(a.owner_institution), '') as institution, ap.full_name as owner, a.due_date::text,
            (case when a.due_date < current_date then current_date - a.due_date else 0 end)::int as days_overdue,
            coalesce(
              (select array_agg(l.object_id order by l.object_id) from decision_links l where a.source_type = 'decision' and l.decision_id = a.source_id and l.object_type = 'reform'),
              (select array_agg(l.object_id order by l.object_id) from risk_links l where a.source_type = 'risk' and l.risk_id = a.source_id and l.object_type = 'reform'),
              (select array_agg(distinct f.reform_id) from v_delivery_flags f where f.object_id = a.source_id and f.reform_id is not null),
              '{}') as reforms
       from v_action_list a left join people ap on ap.person_id = a.owner_person_id
      where a.status = 'open'`,
  );
  // The Programme Director's list (spec 01 section 10): shown only while one is open (decision 115),
  // each row with its name, reform, owner and days late (decision 136). The owner is the
  // institution: the item's own, else its instrument's, else its workstream's (decision 143). A
  // pathway stage has no delivery row and no institution, so its name, reform and owner come from
  // the stage. Where there is neither an institution nor a named person, the owner as the source
  // recorded it is shown under "No owner" (decision 137).
  const escalations = await db.query<EscalationRow>(
    `select e.level, e.object_type, e.object_id, e.reason,
            coalesce(f.name, ps.label_en) as name, ps.label_fr as name_fr, coalesce(f.reform_id, s.reform_id) as reform_id,
            coalesce(po.full_name, pr.full_name) as owner, coalesce(f.owner_person_id, s.responsible_person_id)::text as owner_person_id,
            coalesce(m.owner_text, s.responsible_text) as owner_text, f.institution,
            coalesce(f.days_overdue, 0)::int as days_overdue, coalesce(f.is_sample, false) as is_sample
       from escalations e
       left join v_delivery_flags f on f.object_type = e.object_type and f.object_id = e.object_id
       left join people po on po.person_id = f.owner_person_id
       left join milestones m on e.object_type = 'milestone' and m.milestone_id = e.object_id
       left join reform_stages s on e.object_type = 'reform_stage' and s.stage_record_id = e.object_id
       left join pathway_stages ps on ps.code = s.stage
       left join people pr on pr.person_id = s.responsible_person_id
      where e.level >= 3 and e.resolved_at is null`,
  );
  return {
    reforms: reforms.rows,
    asOf: asOf.rows[0],
    trend: trend.rows,
    labels: labels.rows,
    pathway: pathway.rows,
    stages: stages.rows,
    escalations: escalations.rows,
    statuses: statuses.rows,
    milestones: milestones.rows,
    workstreams: workstreams.rows,
    risks: risks.rows,
    decisions: decisions.rows,
    actions: actions.rows,
  };
}

export type ExecutiveData = Awaited<ReturnType<typeof loadExecutiveData>>;
