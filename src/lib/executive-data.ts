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

type DeliveryFlagRow = {
  object_type: string;
  object_id: string;
  name: string;
  reform_id: string | null;
  status: string;
  due_date: string | null;
  days_overdue: number;
  days_to_due: number | null;
  is_stale: boolean;
  is_sample: boolean;
  rag: string;
  institution: string | null;
  owner_person_id: string | null;
  owner_name: string | null;
  last_confirmed_at: string | null;
  milestone_workstream_id: string | null;
};

type RawEscalation = {
  level: number;
  object_type: string;
  object_id: string;
  reason: string;
  stage_label_en: string | null;
  stage_label_fr: string | null;
  stage_reform_id: string | null;
  stage_owner: string | null;
  stage_owner_person_id: string | null;
  owner_text: string | null;
};

type RawAction = {
  action_id: string;
  source_type: string;
  source_id: string | null;
  description: string;
  institution: string | null;
  owner: string | null;
  due_date: string | null;
  days_overdue: number;
  linked_reforms: string[] | null;
};

type ExecutivePayload = {
  reforms_base: { reform_id: string; name_en: string; name_fr: string | null; rag_override: string | null }[];
  flags: DeliveryFlagRow[];
  pathway: { code: string; label_en: string; label_fr: string | null }[];
  stages: ExecStage[];
  trend: { month: string; average_score: string; runs: number }[];
  lookups: { list_name: string; code: string; label_en: string; label_fr: string | null }[];
  risks: ExecRisk[];
  decisions: ExecDecision[];
  actions: RawAction[];
  escalations: RawEscalation[];
};

const EXECUTIVE_QUERY = `
with flags as materialized (
  select f.object_type, f.object_id, f.name, f.reform_id, f.status, f.due_date::text as due_date,
         f.days_overdue::int as days_overdue, f.days_to_due::int as days_to_due, f.is_stale, f.is_sample, f.rag,
         f.institution, f.owner_person_id::text as owner_person_id, po.full_name as owner_name,
         f.last_confirmed_at::text as last_confirmed_at, d.workstream_id as milestone_workstream_id
    from v_delivery_flags f
    left join people po on po.person_id = f.owner_person_id
    left join deliverables d on f.object_type = 'milestone' and d.deliverable_id = f.deliverable_id
)
select
  coalesce((select json_agg(t) from (select reform_id, name_en, name_fr, rag_override from reforms order by reform_id) t), '[]'::json) as reforms_base,
  coalesce((select json_agg(f) from flags f), '[]'::json) as flags,
  coalesce((select json_agg(t) from (select code, label_en, label_fr from pathway_stages order by sort_order) t), '[]'::json) as pathway,
  coalesce((select json_agg(t) from (
    select s.reform_id, s.stage, ps.label_en, ps.label_fr, s.status, s.entry_date::text as entry_date
      from reform_stages s join pathway_stages ps on ps.code = s.stage order by s.reform_id, ps.sort_order
  ) t), '[]'::json) as stages,
  coalesce((select json_agg(t) from (
    select to_char(month, 'YYYY-MM-DD') as month, average_score::text as average_score, runs from quality_trend()
  ) t), '[]'::json) as trend,
  coalesce((select json_agg(t) from (
    select list_name, code, label_en, label_fr from lookup_values where list_name in ('rag', 'delivery_status') order by sort_order
  ) t), '[]'::json) as lookups,
  coalesce((select json_agg(t) from (
    select k.risk_id, k.description, k.mitigation, coalesce(p.full_name, k.owner_text) as owner,
           coalesce((select array_agg(l.object_id order by l.object_id) from risk_links l where l.risk_id = k.risk_id and l.object_type = 'reform'), '{}') as reforms
      from v_risk_register k left join people p on p.person_id = k.owner_person_id
     where k.status <> 'closed' and k.inherent_score >= 15
     order by k.inherent_score desc, k.risk_id
  ) t), '[]'::json) as risks,
  coalesce((select json_agg(t) from (
    select x.decision_id, x.summary, coalesce(p.full_name, x.follow_up_owner_text) as owner,
           x.follow_up_due::text as follow_up_due, coalesce(x.follow_up_due < kinshasa_today(), false) as overdue,
           coalesce((select array_agg(l.object_id order by l.object_id) from decision_links l where l.decision_id = x.decision_id and l.object_type = 'reform'), '{}') as reforms
      from v_decision_log x left join people p on p.person_id = x.follow_up_owner_person_id
     where x.status in ${OPEN_DECISION_SQL}
     order by x.follow_up_due nulls last, x.decision_id
  ) t), '[]'::json) as decisions,
  coalesce((select json_agg(t) from (
    select a.action_id, a.source_type, a.source_id, a.description, nullif(btrim(a.owner_institution), '') as institution, ap.full_name as owner, a.due_date::text as due_date,
           (case when a.due_date < kinshasa_today() then kinshasa_today() - a.due_date else 0 end)::int as days_overdue,
           coalesce(
             (select array_agg(l.object_id order by l.object_id) from decision_links l where a.source_type = 'decision' and l.decision_id = a.source_id and l.object_type = 'reform'),
             (select array_agg(l.object_id order by l.object_id) from risk_links l where a.source_type = 'risk' and l.risk_id = a.source_id and l.object_type = 'reform')) as linked_reforms
      from v_action_list a left join people ap on ap.person_id = a.owner_person_id
     where a.status = 'open'
  ) t), '[]'::json) as actions,
  coalesce((select json_agg(t) from (
    select e.level, e.object_type, e.object_id, e.reason,
           ps.label_en as stage_label_en, ps.label_fr as stage_label_fr, s.reform_id as stage_reform_id,
           pr.full_name as stage_owner, s.responsible_person_id::text as stage_owner_person_id,
           coalesce(m.owner_text, s.responsible_text) as owner_text
      from escalations e
      left join milestones m on e.object_type = 'milestone' and m.milestone_id = e.object_id
      left join reform_stages s on e.object_type = 'reform_stage' and s.stage_record_id = e.object_id
      left join pathway_stages ps on ps.code = s.stage
      left join people pr on pr.person_id = s.responsible_person_id
     where e.level >= 3 and e.resolved_at is null
  ) t), '[]'::json) as escalations
`;

export async function loadExecutiveData(db: pg.ClientBase) {
  // One single database round trip for the entire Executive view, evaluating v_delivery_flags
  // once instead of seven separate times. Row-level security applies identically to every table.
  const { rows } = await db.query<ExecutivePayload>(EXECUTIVE_QUERY);
  const raw = rows[0]!;

  const flags = raw.flags;
  const flagByKey = new Map<string, DeliveryFlagRow>();
  const reformsByObjectId = new Map<string, Set<string>>();
  const reformStats = new Map<string, { red: number; amber: number; count: number; hasSample: boolean }>();
  const milestones: ExecMilestone[] = [];
  const workstreams: Workstream[] = [];
  let maxConfirmedAt: string | null = null;
  let maxConfirmedMs = Number.NEGATIVE_INFINITY;

  for (const f of flags) {
    flagByKey.set(`${f.object_type}:${f.object_id}`, f);
    if (f.reform_id !== null) {
      let set = reformsByObjectId.get(f.object_id);
      if (!set) {
        set = new Set();
        reformsByObjectId.set(f.object_id, set);
      }
      set.add(f.reform_id);

      let st = reformStats.get(f.reform_id);
      if (!st) {
        st = { red: 0, amber: 0, count: 0, hasSample: false };
        reformStats.set(f.reform_id, st);
      }
      st.count++;
      if (f.rag === 'red') st.red++;
      else if (f.rag === 'amber') st.amber++;
      if (f.is_sample) st.hasSample = true;
    }

    if (f.last_confirmed_at !== null) {
      const ms = Date.parse(f.last_confirmed_at);
      if (!Number.isNaN(ms) && ms > maxConfirmedMs) {
        maxConfirmedMs = ms;
        maxConfirmedAt = f.last_confirmed_at;
      }
    }

    if (f.object_type === 'milestone') {
      milestones.push({
        object_id: f.object_id,
        name: f.name,
        reform_id: f.reform_id,
        status: f.status,
        due_date: f.due_date,
        days_overdue: f.days_overdue,
        days_to_due: f.days_to_due,
        is_stale: f.is_stale,
        is_sample: f.is_sample,
        rag: f.rag,
        institution: f.institution,
        workstream_id: f.milestone_workstream_id,
      });
    } else if (f.object_type === 'workstream' && f.reform_id !== null) {
      workstreams.push({
        object_id: f.object_id,
        reform_id: f.reform_id,
        name: f.name,
        institution: f.institution,
        is_sample: f.is_sample,
      });
    }
  }
  workstreams.sort((a, b) => (a.object_id < b.object_id ? -1 : a.object_id > b.object_id ? 1 : 0));

  // Derive each reform's current stages identically to reform_current_stages() in Postgres.
  const stagesByReform = new Map<string, ExecStage[]>();
  for (const s of raw.stages) {
    let list = stagesByReform.get(s.reform_id);
    if (!list) {
      list = [];
      stagesByReform.set(s.reform_id, list);
    }
    list.push(s);
  }
  const reforms: ExecReform[] = raw.reforms_base.map((r) => {
    const rStages = stagesByReform.get(r.reform_id) ?? [];
    const active = rStages.filter((s) => s.status === 'in_progress' || s.status === 'blocked');
    const current =
      active.length > 0
        ? active
        : (() => {
            const lastComplete = [...rStages].reverse().find((s) => s.status === 'complete');
            return lastComplete ? [lastComplete] : [];
          })();
    const st = reformStats.get(r.reform_id);
    const rag = r.rag_override ?? (st && st.red > 0 ? 'red' : st && st.amber > 0 ? 'amber' : !st || st.count === 0 ? 'grey' : 'green');
    return {
      reform_id: r.reform_id,
      name_en: r.name_en,
      name_fr: r.name_fr,
      stage_en: current.length > 0 ? current.map((s) => s.label_en).join(' + ') : null,
      stage_fr: current.length > 0 ? current.map((s) => s.label_fr ?? s.label_en).join(' + ') : null,
      rag,
      has_sample: st?.hasSample ?? false,
    };
  });

  const labels: Label[] = [];
  const statuses: Label[] = [];
  for (const l of raw.lookups) {
    const entry = { code: l.code, label_en: l.label_en, label_fr: l.label_fr };
    if (l.list_name === 'rag') labels.push(entry);
    else if (l.list_name === 'delivery_status' && l.code !== 'cancelled') statuses.push(entry);
  }

  const actions: ExecAction[] = raw.actions.map((a) => ({
    action_id: a.action_id,
    source_type: a.source_type,
    source_id: a.source_id,
    description: a.description,
    institution: a.institution,
    owner: a.owner,
    due_date: a.due_date,
    days_overdue: a.days_overdue,
    reforms: a.linked_reforms ?? (a.source_id ? [...(reformsByObjectId.get(a.source_id) ?? [])] : []),
  }));

  const escalations: EscalationRow[] = raw.escalations.map((e) => {
    const f = flagByKey.get(`${e.object_type}:${e.object_id}`);
    return {
      level: e.level,
      object_type: e.object_type,
      object_id: e.object_id,
      reason: e.reason,
      name: f?.name ?? e.stage_label_en,
      name_fr: e.stage_label_fr,
      reform_id: f?.reform_id ?? e.stage_reform_id,
      owner: f?.owner_name ?? e.stage_owner,
      owner_person_id: f?.owner_person_id ?? e.stage_owner_person_id,
      owner_text: e.owner_text,
      institution: f?.institution ?? null,
      days_overdue: f?.days_overdue ?? 0,
      is_sample: f?.is_sample ?? false,
    };
  });

  return {
    reforms,
    asOf: { as_of: maxConfirmedAt },
    trend: raw.trend,
    labels,
    pathway: raw.pathway,
    stages: raw.stages,
    escalations,
    statuses,
    milestones,
    workstreams,
    risks: raw.risks,
    decisions: raw.decisions,
    actions,
  };
}

export type ExecutiveData = Awaited<ReturnType<typeof loadExecutiveData>>;
