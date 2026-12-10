// Log retention setting, nightly access-event purge and 30-day review summary loader (decision 219).
// Reads and writes of log_retention run as the signed-in user through Postgres RLS (admins read,
// super_admin only updates, every change recorded in audit_log). The nightly purge runs on the
// server connection through purge_expired_access_events(), which deletes only access_events rows
// older than the configured period and never touches audit_log.
import type pg from 'pg';
import type { AuthClaims } from '../auth';
import { asUser, inServerTransaction } from '../server-db';
import {
  parseReviewFlagsFromDb,
  REVIEW_THRESHOLDS,
  type ReviewSummary,
  type ReviewThresholds,
} from './review-flags';

export const MIN_RETENTION_MONTHS = 1;
export const MAX_RETENTION_MONTHS = 120;
export const PURGE_BATCH_SIZE = 5000;
export const PURGE_MAX_BATCHES = 20;

export type LogRetentionSetting = {
  /** Number of months to retain access_events, or null for "keep everything". */
  keepMonths: number | null;
  updatedAt: string | null;
  updatedByName: string | null;
};

export type ParsedRetention =
  | { ok: true; months: number | null }
  | { ok: false; code: 'invalid' };

export type RetentionSaveResult =
  | { ok: true; months: number | null }
  | { ok: false; code: 'invalid' | 'forbidden' | 'other' };

/**
 * Parses the form value for access_events_keep_months.
 * Blank string or null means keep everything (null). Otherwise must be a whole number 1..120.
 */
export function parseRetentionMonths(raw: FormDataEntryValue | string | null | undefined): ParsedRetention {
  if (raw === null || raw === undefined) return { ok: true, months: null };
  if (typeof raw !== 'string') return { ok: false, code: 'invalid' };
  const trimmed = raw.trim();
  if (trimmed === '') return { ok: true, months: null };
  if (!/^\d+$/.test(trimmed)) return { ok: false, code: 'invalid' };
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < MIN_RETENTION_MONTHS || value > MAX_RETENTION_MONTHS) {
    return { ok: false, code: 'invalid' };
  }
  return { ok: true, months: value };
}

type RetentionDbRow = {
  access_events_keep_months: number | null;
  updated_at: string | null;
  updated_by_name: string | null;
};

/** Reads the current retention setting inside an existing user-scoped transaction. */
export async function queryLogRetention(db: pg.PoolClient): Promise<LogRetentionSetting> {
  const { rows } = await db.query<RetentionDbRow>(
    `select r.access_events_keep_months,
            to_char(r.updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as updated_at,
            coalesce(p.full_name, u.email) as updated_by_name
       from log_retention r
       left join app_users u on u.user_id = r.updated_by
       left join people p on p.person_id = u.person_id
      where r.setting_key = 'default'`,
  );
  const row = rows[0];
  return {
    keepMonths: row?.access_events_keep_months ?? null,
    updatedAt: row?.updated_at ?? null,
    updatedByName: row?.updated_by_name ?? null,
  };
}

/** Reads the current retention setting as the signed-in administrator. */
export async function loadLogRetention(claims: AuthClaims): Promise<LogRetentionSetting> {
  return asUser(claims, queryLogRetention);
}

/**
 * Updates access_events_keep_months as the signed-in user. Postgres RLS enforces super_admin only,
 * and the audit trigger records every change in audit_log.
 */
export async function saveLogRetention(
  claims: AuthClaims,
  raw: FormDataEntryValue | string | null | undefined,
): Promise<RetentionSaveResult> {
  const parsed = parseRetentionMonths(raw);
  if (!parsed.ok) return parsed;
  try {
    return await asUser(claims, async (db) => {
      const { rowCount } = await db.query(
        `update log_retention
            set access_events_keep_months = $1
          where setting_key = 'default'`,
        [parsed.months],
      );
      if (!rowCount) return { ok: false, code: 'forbidden' };
      return { ok: true, months: parsed.months };
    });
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
    if (code === '42501') return { ok: false, code: 'forbidden' };
    if (code === '23514' || code === '22P02') return { ok: false, code: 'invalid' };
    return { ok: false, code: 'other' };
  }
}

type ReviewDbRow = {
  window_from: string;
  window_to: string;
  sign_ins: string | number;
  distinct_people: string | number;
  refused_sign_ins: string | number;
  mfa_failures: string | number;
  file_opens: string | number;
  file_downloads: string | number;
  file_previews: string | number;
  exports: string | number;
  flag_file_bursts: unknown;
  flag_refused_bursts: unknown;
  flag_large_exports: unknown;
};

/** Loads the 30-day review summary and anomaly flags inside an existing user-scoped transaction. */
export async function queryReviewSummary(
  db: pg.PoolClient,
  thresholds: ReviewThresholds = REVIEW_THRESHOLDS,
): Promise<ReviewSummary | null> {
  const { rows } = await db.query<ReviewDbRow>(
    `select to_char(window_from, 'YYYY-MM-DD') as window_from,
            to_char(window_to, 'YYYY-MM-DD') as window_to,
            sign_ins, distinct_people, refused_sign_ins, mfa_failures,
            file_opens, file_downloads, file_previews, exports,
            flag_file_bursts, flag_refused_bursts, flag_large_exports
       from admin_activity_review_summary($1, $2, $3, $4)`,
    [
      thresholds.windowDays,
      thresholds.fileOpensPerHour,
      thresholds.refusedSignInsPerDay,
      thresholds.largeExportRows,
    ],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    windowFrom: row.window_from,
    windowTo: row.window_to,
    signIns: Number(row.sign_ins ?? 0),
    distinctPeople: Number(row.distinct_people ?? 0),
    refusedSignIns: Number(row.refused_sign_ins ?? 0),
    mfaFailures: Number(row.mfa_failures ?? 0),
    fileOpens: Number(row.file_opens ?? 0),
    fileDownloads: Number(row.file_downloads ?? 0),
    filePreviews: Number(row.file_previews ?? 0),
    exports: Number(row.exports ?? 0),
    flags: parseReviewFlagsFromDb(
      row.flag_file_bursts,
      row.flag_refused_bursts,
      row.flag_large_exports,
      thresholds,
    ),
  };
}

/** Loads the 30-day review summary as the signed-in administrator. */
export async function loadReviewSummary(
  claims: AuthClaims,
  thresholds: ReviewThresholds = REVIEW_THRESHOLDS,
): Promise<ReviewSummary | null> {
  return asUser(claims, (db) => queryReviewSummary(db, thresholds));
}

/**
 * Called by the nightly scheduled job (src/lib/jobs/run.ts). Deletes expired access_events rows
 * in bounded batches when access_events_keep_months is configured. Does nothing when retention is
 * off (null), and never touches audit_log.
 */
export async function purgeExpiredAccessEvents(
  batchSize = PURGE_BATCH_SIZE,
  maxBatches = PURGE_MAX_BATCHES,
): Promise<{ access_events_purged: number }> {
  let total = 0;
  for (let i = 0; i < maxBatches; i++) {
    const deleted = await inServerTransaction(async (db) => {
      const { rows } = await db.query<{ deleted: number }>(
        'select purge_expired_access_events($1) as deleted',
        [batchSize],
      );
      return Number(rows[0]?.deleted ?? 0);
    });
    total += deleted;
    if (deleted < batchSize) break;
  }
  return { access_events_purged: total };
}
