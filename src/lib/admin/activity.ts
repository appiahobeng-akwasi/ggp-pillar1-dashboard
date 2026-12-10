// Server loader for /admin/activity and /admin/activity.csv (decision 217).
// Every query runs as the signed-in administrator through security definer functions that verify
// is_admin() (including MFA aal2).
import type { Lang } from '../../i18n';
import type { AuthClaims } from '../auth';
import { asUser } from '../server-db';
import {
  encodeCursor,
  parseActivityFilters,
  type ActivityFilters,
  type ActivityTab,
} from './activity-filters';
import {
  queryLogRetention,
  queryReviewSummary,
  type LogRetentionSetting,
} from './retention';
import type { ReviewSummary } from './review-flags';

export const ACTIVITY_PAGE_SIZE = 50;
export const ACTIVITY_CSV_MAX = 10_000;

export type PersonOption = {
  userId: string;
  name: string;
  email: string;
  isActive: boolean;
};

export type ReformOption = {
  id: string;
  name: string;
};

export type ActivityChangeRow = {
  auditId: number;
  at: string;
  tableName: string;
  recordId: string;
  action: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  actorUserId: string | null;
  actorName: string | null;
  onBehalfOfPersonId: string | null;
  onBehalfName: string | null;
  submissionId: string | null;
  reformIds: string[];
};

export type ActivityAccessRow = {
  eventId: number;
  at: string;
  eventType: string;
  userId: string | null;
  actorName: string | null;
  emailHash: string | null;
  hashAttempts: number | null;
  objectType: string | null;
  objectId: string | null;
  detail: Record<string, unknown>;
  ipPrefix: string | null;
  userAgent: string | null;
  reformIds: string[];
};

export type ActivityPageData = {
  filters: ActivityFilters;
  people: PersonOption[];
  reforms: ReformOption[];
  changes: ActivityChangeRow[];
  access: ActivityAccessRow[];
  counts: Record<ActivityTab, number>;
  matchedCount: number;
  hasMore: boolean;
  nextCursor: string | null;
  review: ReviewSummary | null;
  retention: LogRetentionSetting;
};

type ChangeDbRow = {
  audit_id: string | number;
  at: string;
  table_name: string;
  record_id: string;
  action: string;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  actor_user_id: string | null;
  actor_name: string | null;
  on_behalf_of_person_id: string | null;
  on_behalf_name: string | null;
  submission_id: string | null;
  reform_ids: string[] | null;
};

type AccessDbRow = {
  event_id: string | number;
  at: string;
  event_type: string;
  user_id: string | null;
  actor_name: string | null;
  email_hash: string | null;
  hash_attempts: number | null;
  object_type: string | null;
  object_id: string | null;
  detail: Record<string, unknown> | null;
  ip_prefix: string | null;
  user_agent: string | null;
  reform_ids: string[] | null;
};

function toChangeRow(r: ChangeDbRow): ActivityChangeRow {
  return {
    auditId: Number(r.audit_id),
    at: r.at,
    tableName: r.table_name,
    recordId: r.record_id,
    action: r.action,
    before: r.before_data,
    after: r.after_data,
    actorUserId: r.actor_user_id,
    actorName: r.actor_name,
    onBehalfOfPersonId: r.on_behalf_of_person_id,
    onBehalfName: r.on_behalf_name,
    submissionId: r.submission_id,
    reformIds: r.reform_ids ?? [],
  };
}

function toAccessRow(r: AccessDbRow): ActivityAccessRow {
  return {
    eventId: Number(r.event_id),
    at: r.at,
    eventType: r.event_type,
    userId: r.user_id,
    actorName: r.actor_name,
    emailHash: r.email_hash,
    hashAttempts: r.hash_attempts,
    objectType: r.object_type,
    objectId: r.object_id,
    detail: r.detail ?? {},
    ipPrefix: r.ip_prefix,
    userAgent: r.user_agent,
    reformIds: r.reform_ids ?? [],
  };
}

/**
 * Loads filter options, tab counts and one page (up to 50 rows) inside a single transaction as
 * the signed-in administrator.
 */
export async function loadActivityPage(
  claims: AuthClaims,
  params: URLSearchParams,
  lang: Lang,
): Promise<ActivityPageData> {
  return asUser(claims, async (db) => {
    const reformsRes = await db.query<{ reform_id: string; name: string }>(
      `select reform_id,
              case when $1 = 'fr' and name_fr is not null then name_fr else name_en end as name
         from reforms
        order by reform_id`,
      [lang],
    );
    const reforms: ReformOption[] = reformsRes.rows.map((r) => ({ id: r.reform_id, name: r.name }));
    const filters = parseActivityFilters(
      params,
      reforms.map((r) => r.id),
    );

    const peopleRes = await db.query<{ user_id: string; full_name: string; email: string; is_active: boolean }>(
      `select u.user_id, p.full_name, u.email, u.is_active
         from app_users u
         join people p on p.person_id = u.person_id
        order by lower(p.full_name), lower(u.email)`,
    );
    const people: PersonOption[] = peopleRes.rows.map((r) => ({
      userId: r.user_id,
      name: r.full_name,
      email: r.email,
      isActive: r.is_active,
    }));

    const countsRes = await db.query<{ changes: string; sign_ins: string; files: string }>(
      `select admin_activity_changes_count($1, $2, $3, $4, $5, $6, $7) as changes,
              admin_activity_access_count('sign_ins', $1, $8, null, null, $6, $7) as sign_ins,
              admin_activity_access_count('files', $1, $9, $3, $5, $6, $7) as files`,
      [
        filters.person,
        filters.tab === 'changes' ? filters.table : null,
        filters.record,
        filters.tab === 'changes' ? filters.action : null,
        filters.reform,
        filters.fromUtc,
        filters.toUtcExclusive,
        filters.tab === 'sign_ins' ? filters.event : null,
        filters.tab === 'files' ? filters.event : null,
      ],
    );
    const countsRow = countsRes.rows[0];
    const counts: Record<ActivityTab, number> = {
      changes: Number(countsRow?.changes ?? 0),
      sign_ins: Number(countsRow?.sign_ins ?? 0),
      files: Number(countsRow?.files ?? 0),
    };

    const review = await queryReviewSummary(db);
    const retention = await queryLogRetention(db);

    const fetchLimit = ACTIVITY_PAGE_SIZE + 1;
    if (filters.tab === 'changes') {
      const { rows } = await db.query<ChangeDbRow>(
        `select audit_id, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at,
                table_name, record_id, action, before_data, after_data,
                actor_user_id, actor_name, on_behalf_of_person_id, on_behalf_name,
                submission_id, reform_ids
           from admin_activity_changes($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          filters.person,
          filters.table,
          filters.record,
          filters.action,
          filters.reform,
          filters.fromUtc,
          filters.toUtcExclusive,
          filters.cursor?.at ?? null,
          filters.cursor?.id ?? null,
          fetchLimit,
        ],
      );
      const hasMore = rows.length > ACTIVITY_PAGE_SIZE;
      const pageRows = (hasMore ? rows.slice(0, ACTIVITY_PAGE_SIZE) : rows).map(toChangeRow);
      const last = pageRows[pageRows.length - 1];
      return {
        filters,
        people,
        reforms,
        changes: pageRows,
        access: [],
        counts,
        matchedCount: counts.changes,
        hasMore,
        nextCursor: hasMore && last ? encodeCursor(last.at, last.auditId) : null,
        review,
        retention,
      };
    }

    const { rows } = await db.query<AccessDbRow>(
      `select event_id, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at,
              event_type, user_id, actor_name, email_hash, hash_attempts,
              object_type, object_id, detail, ip_prefix, user_agent, reform_ids
         from admin_activity_access($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        filters.tab,
        filters.person,
        filters.event,
        filters.record,
        filters.reform,
        filters.fromUtc,
        filters.toUtcExclusive,
        filters.cursor?.at ?? null,
        filters.cursor?.id ?? null,
        fetchLimit,
      ],
    );
    const hasMore = rows.length > ACTIVITY_PAGE_SIZE;
    const pageRows = (hasMore ? rows.slice(0, ACTIVITY_PAGE_SIZE) : rows).map(toAccessRow);
    const last = pageRows[pageRows.length - 1];
    return {
      filters,
      people,
      reforms,
      changes: [],
      access: pageRows,
      counts,
      matchedCount: counts[filters.tab],
      hasMore,
      nextCursor: hasMore && last ? encodeCursor(last.at, last.eventId) : null,
      review,
      retention,
    };
  });
}

/** Loads up to ACTIVITY_CSV_MAX rows for /admin/activity.csv with the same active filters. */
export async function loadActivityCsv(
  claims: AuthClaims,
  params: URLSearchParams,
): Promise<{
  filters: ActivityFilters;
  changes: ActivityChangeRow[];
  access: ActivityAccessRow[];
}> {
  return asUser(claims, async (db) => {
    const reformsRes = await db.query<{ reform_id: string }>('select reform_id from reforms order by reform_id');
    const filters = parseActivityFilters(
      params,
      reformsRes.rows.map((r) => r.reform_id),
    );
    if (filters.tab === 'changes') {
      const { rows } = await db.query<ChangeDbRow>(
        `select audit_id, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at,
                table_name, record_id, action, before_data, after_data,
                actor_user_id, actor_name, on_behalf_of_person_id, on_behalf_name,
                submission_id, reform_ids
           from admin_activity_changes($1, $2, $3, $4, $5, $6, $7, null, null, $8)`,
        [
          filters.person,
          filters.table,
          filters.record,
          filters.action,
          filters.reform,
          filters.fromUtc,
          filters.toUtcExclusive,
          ACTIVITY_CSV_MAX,
        ],
      );
      return { filters, changes: rows.map(toChangeRow), access: [] };
    }
    const { rows } = await db.query<AccessDbRow>(
      `select event_id, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at,
              event_type, user_id, actor_name, email_hash, hash_attempts,
              object_type, object_id, detail, ip_prefix, user_agent, reform_ids
         from admin_activity_access($1, $2, $3, $4, $5, $6, $7, null, null, $8)`,
      [
        filters.tab,
        filters.person,
        filters.event,
        filters.record,
        filters.reform,
        filters.fromUtc,
        filters.toUtcExclusive,
        ACTIVITY_CSV_MAX,
      ],
    );
    return { filters, changes: [], access: rows.map(toAccessRow) };
  });
}
