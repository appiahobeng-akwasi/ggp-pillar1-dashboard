// What each reform delivers and needs (decision 112, phase 3 of the PMI and PRINCE2 review):
// the benefits it contributes to (outcome indicators), the constraints on it (open financial and
// delivery-capacity risks) and the stakeholders around it (lead institutions, who is consulted and
// informed, open stakeholder risks). Built from records that already exist; nothing new is stored.
import type pg from 'pg';

export type Names = { en: string; fr: string | null };
export type Benefit = {
  code: string;
  name: Names;
  unit: string | null;
  targetY1: number | null;
  targetY1Text: string | null;
  /** The latest approved value for this reform, else the programme total, else none. */
  value: number | null;
  periodEnd: string | null;
  scope: 'reform' | 'programme' | null;
};
export type OutlookRisk = { riskId: string; category: string; description: string; score: number | null; owner: string | null };
export type Outlook = {
  reformId: string;
  benefits: Benefit[];
  constraints: OutlookRisk[];
  stakeholders: { leadInstitutions: string[]; consulted: string[]; informed: string[]; risks: OutlookRisk[] };
};

/** Risk categories that constrain delivery: money and the capacity to deliver. */
export const CONSTRAINT_CATEGORIES = ['financial', 'delivery_capacity'] as const;

/**
 * Names as recorded ("ANAT / MINAGRI", "TBI / FCDO"), split on "/", ";" and ",", each once in the
 * order first seen, ignoring case.
 */
export function namesFrom(texts: readonly (string | null)[]): string[] {
  const named = texts
    .flatMap((text) => (text ?? '').split(/\s*[/;,]\s*/))
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  return named.filter((n) => {
    const key = n.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function loadOutlook(db: pg.ClientBase, reformIds: string[]): Promise<Outlook[]> {
  const benefits = await db.query<{
    reform_id: string;
    indicator_code: string;
    name_en: string;
    name_fr: string | null;
    unit: string | null;
    target_y1: string | null;
    target_y1_text: string | null;
    reform_value: string | null;
    reform_period: string | null;
    programme_value: string | null;
    programme_period: string | null;
  }>(
    `select x.reform_id, i.indicator_code, i.name_en, i.name_fr, i.unit, i.target_y1, i.target_y1_text,
            rv.value as reform_value, rv.period_end as reform_period, pv.value as programme_value, pv.period_end as programme_period
       from indicator_reform_links x join indicators i using (indicator_code)
       left join lateral (
         select v.value, v.period_end::text from indicator_values v
          where v.indicator_code = i.indicator_code and v.reform_id = x.reform_id and v.approval_status = 'approved'
          order by v.period_end desc, v.created_at desc limit 1) rv on true
       left join lateral (
         select v.value, v.period_end::text from indicator_values v
          where v.indicator_code = i.indicator_code and v.reform_id is null and v.approval_status = 'approved'
          order by v.period_end desc, v.created_at desc limit 1) pv on true
      where i.is_active and i.result_level = 'outcome' and x.reform_id = any ($1::text[])
      order by x.reform_id, i.indicator_code`,
    [reformIds],
  );
  const risks = await db.query<{ reform_id: string; risk_id: string; category: string; description: string; inherent_score: number | null; owner: string | null }>(
    `select l.object_id as reform_id, k.risk_id, k.category, k.description, k.inherent_score, coalesce(p.full_name, k.owner_text) as owner
       from risk_links l join risks k using (risk_id) left join people p on p.person_id = k.owner_person_id
      where l.object_type = 'reform' and l.object_id = any ($1::text[]) and k.status <> 'closed'
        and k.category in ('financial', 'delivery_capacity', 'stakeholder')
      order by l.object_id, k.inherent_score desc nulls last, k.risk_id`,
    [reformIds],
  );
  const people = await db.query<{ reform_id: string; lead_institutions: string | null; workstream_leads: string[]; consulted: string[]; informed: string[] }>(
    `select r.reform_id, r.lead_institutions,
            coalesce((select array_agg(distinct coalesce(i.acronym, i.name)) from workstreams w join institutions i on i.institution_id = w.lead_institution_id
                       where w.reform_id = r.reform_id and w.archived_at is null), '{}') as workstream_leads,
            coalesce((select array_agg(distinct g.consulted order by g.consulted) from governance_raci g where g.reform_id = r.reform_id and g.consulted is not null), '{}') as consulted,
            coalesce((select array_agg(distinct g.informed order by g.informed) from governance_raci g where g.reform_id = r.reform_id and g.informed is not null), '{}') as informed
       from reforms r where r.reform_id = any ($1::text[]) order by r.reform_id`,
    [reformIds],
  );
  const num = (v: string | null) => (v === null ? null : Number(v));
  const risk = (k: (typeof risks.rows)[number]): OutlookRisk => ({ riskId: k.risk_id, category: k.category, description: k.description, score: k.inherent_score, owner: k.owner });
  return people.rows.map((p) => ({
    reformId: p.reform_id,
    benefits: benefits.rows
      .filter((b) => b.reform_id === p.reform_id)
      .map((b) => {
        const own = b.reform_period !== null;
        const programme = b.programme_period !== null;
        return {
          code: b.indicator_code,
          name: { en: b.name_en, fr: b.name_fr },
          unit: b.unit,
          targetY1: num(b.target_y1),
          targetY1Text: b.target_y1_text,
          value: own ? num(b.reform_value) : programme ? num(b.programme_value) : null,
          periodEnd: own ? b.reform_period : programme ? b.programme_period : null,
          scope: own ? 'reform' : programme ? 'programme' : null,
        };
      }),
    constraints: risks.rows.filter((k) => k.reform_id === p.reform_id && (CONSTRAINT_CATEGORIES as readonly string[]).includes(k.category)).map(risk),
    stakeholders: {
      leadInstitutions: namesFrom([p.lead_institutions, ...p.workstream_leads]),
      consulted: namesFrom(p.consulted).sort((a, b) => a.localeCompare(b)),
      informed: namesFrom(p.informed).sort((a, b) => a.localeCompare(b)),
      risks: risks.rows.filter((k) => k.reform_id === p.reform_id && k.category === 'stakeholder').map(risk),
    },
  }));
}
