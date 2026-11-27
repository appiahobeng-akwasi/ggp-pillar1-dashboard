// System administrator configuration helpers (section 3.2):
//   - Institutions (`institutions`)
//   - Controlled vocabularies (`lookup_values`)
//   - Reporting periods (`reporting_periods`, rule B12)
//   - Data quality pass threshold (`dq_rulesets.rules -> pass_rule -> quality_score_min`)
// Every query runs as the signed-in user through `asUser`: Postgres RLS enforces that only
// super_admin may write, and audit triggers record every change in `audit_log`.
import { createHash } from 'node:crypto';
import type { AuthClaims } from '../auth';
import { isIsoDate } from '../gate/dates';
import { asUser } from '../server-db';

export const INSTITUTION_TYPES = ['government', 'donor', 'private_sector', 'consortium', 'civil_society', 'other'] as const;
export const INSTITUTION_PRIORITIES = ['high', 'medium', 'low'] as const;
export const PERIOD_FREQUENCIES = ['monthly', 'quarterly', 'annual'] as const;

export type InstitutionRow = {
  institution_id: string;
  name: string;
  acronym: string | null;
  institution_type: string | null;
  priority: string | null;
  role_in_programme: string | null;
  engagement_status: string | null;
  notes: string | null;
  people_count: number;
};

export type LookupRow = {
  list_name: string;
  code: string;
  label_en: string;
  label_fr: string;
  sort_order: number;
  is_active: boolean;
};

export type ReportingPeriodRow = {
  period_end: string;
  frequency: string;
  label: string | null;
  is_locked: boolean;
  locked_at: string | null;
  locked_by_name: string | null;
};

export type RulesetRow = {
  ruleset_version: string;
  effective_from: string;
  approved_by: string | null;
  is_current: boolean;
  quality_score_min: number;
};

export type ConfigResult = { ok: true } | { ok: false; code: 'invalid' | 'duplicate' | 'forbidden' | 'not_found' | 'other' };

function mapPgError(error: unknown): ConfigResult {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (code === '23505') return { ok: false, code: 'duplicate' };
  if (code === '42501') return { ok: false, code: 'forbidden' };
  if (code === '23514' || code === '22P02' || code === '22007') return { ok: false, code: 'invalid' };
  return { ok: false, code: 'other' };
}

const trim = (value: unknown, max = 300): string | null => {
  if (typeof value !== 'string') return null;
  const s = value.trim().slice(0, max);
  return s === '' ? null : s;
};

// --- Institutions --------------------------------------------------------------------------

export async function listInstitutionsDetail(claims: AuthClaims): Promise<InstitutionRow[]> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<InstitutionRow>(
      `select i.institution_id::text, i.name, i.acronym, i.institution_type, i.priority,
              i.role_in_programme, i.engagement_status, i.notes,
              (select count(*)::int from people p where p.institution_id = i.institution_id) as people_count
         from institutions i
        order by i.name`,
    );
    return rows;
  });
}

export async function saveInstitution(
  claims: AuthClaims,
  input: {
    institutionId: string | null;
    name: string;
    acronym: string | null;
    institutionType: string | null;
    priority: string | null;
    roleInProgramme: string | null;
    engagementStatus: string | null;
    notes: string | null;
  },
): Promise<ConfigResult> {
  const name = trim(input.name, 200);
  if (!name) return { ok: false, code: 'invalid' };
  const type = input.institutionType && (INSTITUTION_TYPES as readonly string[]).includes(input.institutionType) ? input.institutionType : null;
  const priority = input.priority && (INSTITUTION_PRIORITIES as readonly string[]).includes(input.priority) ? input.priority : null;
  try {
    return await asUser(claims, async (db) => {
      if (input.institutionId) {
        const { rowCount } = await db.query(
          `update institutions
              set name = $2, acronym = $3, institution_type = $4, priority = $5,
                  role_in_programme = $6, engagement_status = $7, notes = $8
            where institution_id = $1::uuid`,
          [input.institutionId, name, trim(input.acronym, 40), type, priority, trim(input.roleInProgramme, 300), trim(input.engagementStatus, 200), trim(input.notes, 2000)],
        );
        return rowCount ? { ok: true } : { ok: false, code: 'not_found' };
      }
      await db.query(
        `insert into institutions (name, acronym, institution_type, priority, role_in_programme, engagement_status, notes)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [name, trim(input.acronym, 40), type, priority, trim(input.roleInProgramme, 300), trim(input.engagementStatus, 200), trim(input.notes, 2000)],
      );
      return { ok: true };
    });
  } catch (error) {
    return mapPgError(error);
  }
}

// --- Controlled vocabularies (lookup_values) -----------------------------------------------

const CODE_RE = /^[a-z][a-z0-9_]{0,63}$/;

export async function listLookupValues(claims: AuthClaims): Promise<LookupRow[]> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<LookupRow>(
      `select list_name, code, label_en, label_fr, sort_order, is_active
         from lookup_values
        where list_name <> 'pathway_stage'
        order by list_name, sort_order, code`,
    );
    return rows;
  });
}

export async function addLookupValue(
  claims: AuthClaims,
  input: { listName: string; code: string; labelEn: string; labelFr: string; sortOrder: number },
): Promise<ConfigResult> {
  const listName = trim(input.listName, 64);
  const code = trim(input.code, 64);
  const labelEn = trim(input.labelEn, 200);
  const labelFr = trim(input.labelFr, 200);
  if (!listName || listName === 'pathway_stage' || !CODE_RE.test(listName) || !code || !CODE_RE.test(code) || !labelEn || !labelFr) {
    return { ok: false, code: 'invalid' };
  }
  const sortOrder = Number.isFinite(input.sortOrder) ? Math.max(0, Math.min(9999, Math.trunc(input.sortOrder))) : 0;
  try {
    await asUser(claims, async (db) => {
      await db.query(
        `insert into lookup_values (list_name, code, label_en, label_fr, sort_order, is_active)
         values ($1, $2, $3, $4, $5, true)`,
        [listName, code, labelEn, labelFr, sortOrder],
      );
    });
    return { ok: true };
  } catch (error) {
    return mapPgError(error);
  }
}

export async function updateLookupValue(
  claims: AuthClaims,
  input: { listName: string; code: string; labelEn: string; labelFr: string; sortOrder: number; isActive: boolean },
): Promise<ConfigResult> {
  const listName = trim(input.listName, 64);
  const code = trim(input.code, 64);
  const labelEn = trim(input.labelEn, 200);
  const labelFr = trim(input.labelFr, 200);
  if (!listName || listName === 'pathway_stage' || !code || !labelEn || !labelFr) return { ok: false, code: 'invalid' };
  const sortOrder = Number.isFinite(input.sortOrder) ? Math.max(0, Math.min(9999, Math.trunc(input.sortOrder))) : 0;
  try {
    return await asUser(claims, async (db) => {
      const { rowCount } = await db.query(
        `update lookup_values
            set label_en = $3, label_fr = $4, sort_order = $5, is_active = $6
          where list_name = $1 and code = $2`,
        [listName, code, labelEn, labelFr, sortOrder, input.isActive],
      );
      return rowCount ? { ok: true } : { ok: false, code: 'not_found' };
    });
  } catch (error) {
    return mapPgError(error);
  }
}

// --- Reporting periods (rule B12) ----------------------------------------------------------

export async function listReportingPeriods(claims: AuthClaims): Promise<ReportingPeriodRow[]> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<ReportingPeriodRow>(
      `select rp.period_end::text, rp.frequency, rp.label, rp.is_locked, rp.locked_at::text,
              case when rp.locked_by is not null then user_display_name(rp.locked_by) end as locked_by_name
         from reporting_periods rp
        order by rp.period_end desc`,
    );
    return rows;
  });
}

export async function addReportingPeriod(claims: AuthClaims, input: { periodEnd: string; frequency: string; label: string | null }): Promise<ConfigResult> {
  if (!isIsoDate(input.periodEnd) || !(PERIOD_FREQUENCIES as readonly string[]).includes(input.frequency)) {
    return { ok: false, code: 'invalid' };
  }
  try {
    await asUser(claims, async (db) => {
      await db.query(
        `insert into reporting_periods (period_end, frequency, label, is_locked)
         values ($1::date, $2, $3, false)`,
        [input.periodEnd, input.frequency, trim(input.label, 120)],
      );
    });
    return { ok: true };
  } catch (error) {
    return mapPgError(error);
  }
}

export async function setReportingPeriodLocked(claims: AuthClaims, periodEnd: string, locked: boolean): Promise<ConfigResult> {
  if (!isIsoDate(periodEnd)) return { ok: false, code: 'invalid' };
  try {
    return await asUser(claims, async (db) => {
      const { rowCount } = await db.query(
        `update reporting_periods
            set is_locked = $2,
                locked_at = case when $2 then now() else null end,
                locked_by = case when $2 then (me()).user_id else null end
          where period_end = $1::date`,
        [periodEnd, locked],
      );
      return rowCount ? { ok: true } : { ok: false, code: 'not_found' };
    });
  } catch (error) {
    return mapPgError(error);
  }
}

// --- Data quality rule sets & pass threshold -----------------------------------------------

export async function listRulesets(claims: AuthClaims): Promise<RulesetRow[]> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<RulesetRow>(
      `select ruleset_version, effective_from::text, approved_by, is_current,
              coalesce((rules -> 'pass_rule' ->> 'quality_score_min')::numeric, 80)::float as quality_score_min
         from dq_rulesets
        order by is_current desc, effective_from desc, ruleset_version desc`,
    );
    return rows;
  });
}

export function isValidThreshold(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 100 && Math.round(value * 10) === value * 10;
}

export async function updateCurrentThreshold(claims: AuthClaims, threshold: number): Promise<ConfigResult> {
  if (!isValidThreshold(threshold)) return { ok: false, code: 'invalid' };
  try {
    return await asUser(claims, async (db) => {
      const { rows } = await db.query<{ ruleset_version: string; rules: Record<string, unknown> }>(
        'select ruleset_version, rules from dq_rulesets where is_current for update',
      );
      const current = rows[0];
      if (!current) return { ok: false, code: 'not_found' };
      const passRule =
        typeof current.rules['pass_rule'] === 'object' && current.rules['pass_rule'] !== null
          ? { ...(current.rules['pass_rule'] as Record<string, unknown>), quality_score_min: threshold }
          : { quality_score_min: threshold };
      const nextRules = { ...current.rules, pass_rule: passRule };
      const json = JSON.stringify(nextRules);
      const checksum = createHash('sha256').update(json).digest('hex');
      await db.query('update dq_rulesets set rules = $2::jsonb, checksum_sha256 = $3 where ruleset_version = $1', [current.ruleset_version, json, checksum]);
      return { ok: true };
    });
  } catch (error) {
    return mapPgError(error);
  }
}
