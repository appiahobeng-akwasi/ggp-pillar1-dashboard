// Programme health and adoption metrics for /admin/health (decision 229).
// Computed entirely from existing operational tables under the signed-in administrator's RLS.
// Reports strictly aggregate programme and role-group figures: never per-person performance ranking.
import { percentile, REVIEW_SLA_DAYS } from '../approvals';
import { kinshasaToday } from '../gate/dates';
import { loadLastRuns, loadLastSuccessfulRuns } from '../jobs/history';
import { scheduleHealth } from '../jobs/schedule';
import { loadSchedules } from '../jobs/tick';
import { indicatorFreshness } from '../merl';
import { asUser } from '../server-db';

type Claims = Parameters<typeof asUser>[0];

export type ReformHealthRow = {
  reformId: string | null;
  nameEn: string | null;
  nameFr: string | null;
  activeItems: number;
  confirmedOwned: number;
  staleItems: number;
  unownedItems: number;
  overdueItems: number;
  northStarPct: number | null;
};

export type RoleAdoptionRow = {
  role: string;
  activeAccounts: number;
  signedIn30d: number;
};

export type AdminHealthReport = {
  asOfDate: string;
  northStar: {
    pct: number | null;
    confirmedOwned: number;
    activeItems: number;
    staleItems: number;
    unownedItems: number;
    overdueItems: number;
    byReform: ReformHealthRow[];
  };
  approvals: {
    waitingNow: number;
    waitingOverSla: number;
    decided30d: number;
    medianHours: number | null;
    p90Hours: number | null;
  };
  quality: {
    attempts30d: number;
    firstPassPct: number | null;
    avgScore: number | null;
  };
  adoption: {
    activeAccounts: number;
    signedIn30d: number;
    signInEvents30d: number;
    byRole: RoleAdoptionRow[];
  };
  merlAndEvidence: {
    indicatorsTotal: number;
    indicatorsWithValue: number;
    indicatorsOverdue: number;
    evidencePending: number;
    evidenceValidated: number;
  };
  jobs: {
    total: number;
    healthy: number;
    overdueOrFailed: number;
    pausedOrStopped: number;
  };
};

export function pctOf(part: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((part / total) * 100);
}

/** Pure summary computation for unit tests and /admin/health rendering. */
export function buildNorthStar(
  rows: readonly {
    reformId: string | null;
    nameEn: string | null;
    nameFr: string | null;
    activeItems: number;
    confirmedOwned: number;
    staleItems: number;
    unownedItems: number;
    overdueItems: number;
  }[],
): AdminHealthReport['northStar'] {
  let activeItems = 0;
  let confirmedOwned = 0;
  let staleItems = 0;
  let unownedItems = 0;
  let overdueItems = 0;
  const byReform: ReformHealthRow[] = rows.map((r) => {
    activeItems += r.activeItems;
    confirmedOwned += r.confirmedOwned;
    staleItems += r.staleItems;
    unownedItems += r.unownedItems;
    overdueItems += r.overdueItems;
    return {
      ...r,
      northStarPct: pctOf(r.confirmedOwned, r.activeItems),
    };
  });
  return {
    pct: pctOf(confirmedOwned, activeItems),
    confirmedOwned,
    activeItems,
    staleItems,
    unownedItems,
    overdueItems,
    byReform,
  };
}

export async function loadAdminHealth(claims: Claims, now = new Date()): Promise<AdminHealthReport> {
  const todayIso = kinshasaToday(now);
  return asUser(claims, async (db) => {
    const deliveryRes = await db.query<{
      reform_id: string | null;
      name_en: string | null;
      name_fr: string | null;
      active_items: number;
      confirmed_owned: number;
      stale_items: number;
      unowned_items: number;
      overdue_items: number;
    }>(
      `select f.reform_id,
              r.name_en,
              r.name_fr,
              count(*)::int as active_items,
              count(*) filter (where not f.is_stale and f.owner_person_id is not null)::int as confirmed_owned,
              count(*) filter (where f.is_stale)::int as stale_items,
              count(*) filter (where f.owner_person_id is null)::int as unowned_items,
              count(*) filter (where f.days_overdue > 0)::int as overdue_items
         from v_delivery_flags f
         left join reforms r on r.reform_id = f.reform_id
        where f.status not in ('complete', 'cancelled')
          and not coalesce(f.is_sample, false)
        group by f.reform_id, r.name_en, r.name_fr
        order by f.reform_id nulls last`,
    );
    const approvalsRes = await db.query<{ waiting_now: number; waiting_over_sla: number }>(
      `select count(*)::int as waiting_now,
              count(*) filter (where created_at <= now() - make_interval(days => $1))::int as waiting_over_sla
         from submissions
        where status = 'proposed'`,
      [REVIEW_SLA_DAYS],
    );
    const turnaroundRes = await db.query<{ hours: number }>(
      `select extract(epoch from (reviewed_at - created_at)) / 3600.0 as hours
         from submissions
        where status in ('applied', 'returned')
          and reviewed_at is not null
          and reviewed_at >= now() - interval '30 days'
          and reviewed_at >= created_at
        order by hours`,
    );
    const dqRes = await db.query<{ attempts: number; first_total: number; first_passed: number; avg_score: string | null }>(
      `select count(*)::int as attempts,
              count(*) filter (where attempt_no = 1)::int as first_total,
              count(*) filter (where attempt_no = 1 and outcome = 'pass')::int as first_passed,
              round(avg(quality_score), 1)::text as avg_score
         from dq_runs
        where started_at >= now() - interval '30 days'`,
    );
    const adoptionRes = await db.query<{ app_role: string; active_accounts: number; signed_in_30d: number; sign_in_events: number }>(
      `with recent as (
         select user_id, count(*)::int as n
           from access_events
          where event_type = 'sign_in'
            and at >= now() - interval '30 days'
            and user_id is not null
          group by user_id
       )
       select u.app_role,
              count(*)::int as active_accounts,
              count(r.user_id)::int as signed_in_30d,
              coalesce(sum(r.n), 0)::int as sign_in_events
         from app_users u
         left join recent r on r.user_id = u.user_id
        where u.is_active
        group by u.app_role
        order by u.app_role`,
    );
    const merlRes = await db.query<{ indicator_code: string; frequency: string | null; latest_period: string | null }>(
      `select i.indicator_code,
              i.frequency,
              (select max(v.period_end)::text
                 from indicator_values v
                where v.indicator_code = i.indicator_code
                  and v.approval_status = 'approved') as latest_period
         from indicators i
        where i.is_active`,
    );
    const evidenceRes = await db.query<{ pending: number; validated: number }>(
      `select count(*) filter (where validation_status = 'pending')::int as pending,
              count(*) filter (where validation_status = 'validated')::int as validated
         from evidence_items`,
    );
    const schedules = await loadSchedules(db);
    const lastRuns = await loadLastRuns(db);
    const lastOk = await loadLastSuccessfulRuns(db);

    const northStar = buildNorthStar(
      deliveryRes.rows.map((r) => ({
        reformId: r.reform_id,
        nameEn: r.name_en,
        nameFr: r.name_fr,
        activeItems: r.active_items,
        confirmedOwned: r.confirmed_owned,
        staleItems: r.stale_items,
        unownedItems: r.unowned_items,
        overdueItems: r.overdue_items,
      })),
    );

    const hours = turnaroundRes.rows.map((r) => Number(r.hours)).filter((h) => Number.isFinite(h) && h >= 0);
    const dq = dqRes.rows[0] ?? { attempts: 0, first_total: 0, first_passed: 0, avg_score: null };

    let activeAccounts = 0;
    let signedIn30d = 0;
    let signInEvents30d = 0;
    const byRole: RoleAdoptionRow[] = adoptionRes.rows.map((r) => {
      activeAccounts += r.active_accounts;
      signedIn30d += r.signed_in_30d;
      signInEvents30d += r.sign_in_events;
      return { role: r.app_role, activeAccounts: r.active_accounts, signedIn30d: r.signed_in_30d };
    });

    let indicatorsWithValue = 0;
    let indicatorsOverdue = 0;
    for (const row of merlRes.rows) {
      const f = indicatorFreshness(row.frequency, row.latest_period, todayIso);
      if (f.status !== 'missing') indicatorsWithValue += 1;
      if (f.status === 'overdue') indicatorsOverdue += 1;
    }

    let healthy = 0;
    let overdueOrFailed = 0;
    let pausedOrStopped = 0;
    for (const s of schedules) {
      const last = lastRuns.get(s.job);
      const lastInfo = last ? { startedAt: new Date(last.started_at), status: last.status } : null;
      const h = scheduleHealth(s, now, lastInfo, lastOk.get(s.job) ?? null);
      if (h.status === 'active') healthy += 1;
      else if (h.status === 'paused' || h.status === 'stopped') pausedOrStopped += 1;
      else overdueOrFailed += 1;
    }

    return {
      asOfDate: todayIso,
      northStar,
      approvals: {
        waitingNow: approvalsRes.rows[0]?.waiting_now ?? 0,
        waitingOverSla: approvalsRes.rows[0]?.waiting_over_sla ?? 0,
        decided30d: hours.length,
        medianHours: percentile(hours, 0.5),
        p90Hours: hours.length >= 5 ? percentile(hours, 0.9) : null,
      },
      quality: {
        attempts30d: dq.attempts,
        firstPassPct: pctOf(dq.first_passed, dq.first_total),
        avgScore: dq.avg_score === null ? null : Number(dq.avg_score),
      },
      adoption: {
        activeAccounts,
        signedIn30d,
        signInEvents30d,
        byRole,
      },
      merlAndEvidence: {
        indicatorsTotal: merlRes.rows.length,
        indicatorsWithValue,
        indicatorsOverdue,
        evidencePending: evidenceRes.rows[0]?.pending ?? 0,
        evidenceValidated: evidenceRes.rows[0]?.validated ?? 0,
      },
      jobs: {
        total: schedules.length,
        healthy,
        overdueOrFailed,
        pausedOrStopped,
      },
    };
  });
}
