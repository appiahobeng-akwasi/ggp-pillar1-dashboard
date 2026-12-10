// Configurable thresholds, pure flag evaluation and filter link builders for the monthly
// Activity review summary on /admin/activity (decision 219).
import { isUuid } from '../http';
import { parseIsoDate } from './activity-filters';

export type ReviewThresholds = {
  /** Number of Kinshasa calendar days covered by the monthly review window. */
  windowDays: number;
  /** Flag when one person opens or previews strictly more than this many files in one hour. */
  fileOpensPerHour: number;
  /** Flag when one unlisted email hash has strictly more than this many refused sign-ins in a Kinshasa day. */
  refusedSignInsPerDay: number;
  /** Flag when a single CSV export contains strictly more than this many rows. */
  largeExportRows: number;
};

/** Default monthly review thresholds (decision 219). Change here to adjust both SQL queries and flags. */
export const REVIEW_THRESHOLDS: ReviewThresholds = {
  windowDays: 30,
  fileOpensPerHour: 50,
  refusedSignInsPerDay: 10,
  largeExportRows: 1000,
};

export type FileBurstFlag = {
  userId: string;
  actorName: string | null;
  hourUtc: string;
  dayKinshasa: string;
  count: number;
};

export type RefusedBurstFlag = {
  hashPrefix: string;
  dayKinshasa: string;
  count: number;
};

export type LargeExportFlag = {
  eventId: number;
  at: string;
  dayKinshasa: string;
  userId: string | null;
  actorName: string | null;
  objectType: string | null;
  rows: number;
};

export type ReviewFlags = {
  fileBursts: FileBurstFlag[];
  refusedBursts: RefusedBurstFlag[];
  largeExports: LargeExportFlag[];
  total: number;
};

export type ReviewSummary = {
  windowFrom: string;
  windowTo: string;
  signIns: number;
  distinctPeople: number;
  refusedSignIns: number;
  mfaFailures: number;
  fileOpens: number;
  fileDownloads: number;
  filePreviews: number;
  exports: number;
  flags: ReviewFlags;
};

export type ReviewSummaryLinks = {
  signIns: string;
  refusedSignIns: string;
  mfaFailures: string;
  filesOpened: string;
  fileDownloads: string;
  filePreviews: string;
  exports: string;
};

/** Applies the strict greater-than thresholds so both SQL and in-memory callers agree on edge cases. */
export function evaluateReviewFlags(
  input: {
    fileBursts: readonly FileBurstFlag[];
    refusedBursts: readonly RefusedBurstFlag[];
    largeExports: readonly LargeExportFlag[];
  },
  thresholds: ReviewThresholds = REVIEW_THRESHOLDS,
): ReviewFlags {
  const fileBursts = input.fileBursts.filter((b) => b.count > thresholds.fileOpensPerHour);
  const refusedBursts = input.refusedBursts.filter((b) => b.count > thresholds.refusedSignInsPerDay);
  const largeExports = input.largeExports.filter((e) => e.rows > thresholds.largeExportRows);
  return {
    fileBursts,
    refusedBursts,
    largeExports,
    total: fileBursts.length + refusedBursts.length + largeExports.length,
  };
}

/** Parses untrusted JSON arrays returned by admin_activity_review_summary() into typed flags. */
export function parseReviewFlagsFromDb(
  rawFileBursts: unknown,
  rawRefusedBursts: unknown,
  rawLargeExports: unknown,
  thresholds: ReviewThresholds = REVIEW_THRESHOLDS,
): ReviewFlags {
  const fileBursts: FileBurstFlag[] = [];
  if (Array.isArray(rawFileBursts)) {
    for (const item of rawFileBursts) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const userId = typeof r['user_id'] === 'string' ? r['user_id'] : '';
      const hourUtc = typeof r['hour_utc'] === 'string' ? r['hour_utc'] : '';
      const dayKinshasa = parseIsoDate(typeof r['day_kinshasa'] === 'string' ? r['day_kinshasa'] : null);
      const count = Number(r['count']);
      if (!isUuid(userId) || !hourUtc || !dayKinshasa || !Number.isFinite(count)) continue;
      fileBursts.push({
        userId,
        actorName: typeof r['actor_name'] === 'string' && r['actor_name'].trim() ? r['actor_name'].trim() : null,
        hourUtc,
        dayKinshasa,
        count,
      });
    }
  }

  const refusedBursts: RefusedBurstFlag[] = [];
  if (Array.isArray(rawRefusedBursts)) {
    for (const item of rawRefusedBursts) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const hashPrefix = typeof r['hash_prefix'] === 'string' ? r['hash_prefix'].slice(0, 8) : '';
      const dayKinshasa = parseIsoDate(typeof r['day_kinshasa'] === 'string' ? r['day_kinshasa'] : null);
      const count = Number(r['count']);
      if (!/^[0-9a-f]{8}$/i.test(hashPrefix) || !dayKinshasa || !Number.isFinite(count)) continue;
      refusedBursts.push({ hashPrefix: hashPrefix.toLowerCase(), dayKinshasa, count });
    }
  }

  const largeExports: LargeExportFlag[] = [];
  if (Array.isArray(rawLargeExports)) {
    for (const item of rawLargeExports) {
      if (!item || typeof item !== 'object') continue;
      const r = item as Record<string, unknown>;
      const eventId = Number(r['event_id']);
      const at = typeof r['at'] === 'string' ? r['at'] : '';
      const dayKinshasa = parseIsoDate(typeof r['day_kinshasa'] === 'string' ? r['day_kinshasa'] : null);
      const rows = Number(r['rows']);
      if (!Number.isSafeInteger(eventId) || !at || !dayKinshasa || !Number.isFinite(rows)) continue;
      const rawUser = typeof r['user_id'] === 'string' ? r['user_id'] : null;
      largeExports.push({
        eventId,
        at,
        dayKinshasa,
        userId: rawUser && isUuid(rawUser) ? rawUser : null,
        actorName: typeof r['actor_name'] === 'string' && r['actor_name'].trim() ? r['actor_name'].trim() : null,
        objectType: typeof r['object_type'] === 'string' && r['object_type'].trim() ? r['object_type'].trim() : null,
        rows,
      });
    }
  }

  return evaluateReviewFlags({ fileBursts, refusedBursts, largeExports }, thresholds);
}

function buildLink(params: Record<string, string | null | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) sp.set(k, v);
  }
  const qs = sp.toString();
  return qs ? `/admin/activity?${qs}` : '/admin/activity';
}

/** Shareable filtered /admin/activity links for each figure in the Last 30 days summary. */
export function reviewSummaryLinks(windowFrom: string, windowTo: string): ReviewSummaryLinks {
  const from = parseIsoDate(windowFrom);
  const to = parseIsoDate(windowTo);
  return {
    signIns: buildLink({ tab: 'sign_ins', event: 'sign_in', from, to }),
    refusedSignIns: buildLink({ tab: 'sign_ins', event: 'sign_in_refused', from, to }),
    mfaFailures: buildLink({ tab: 'sign_ins', event: 'mfa_failed', from, to }),
    filesOpened: buildLink({ tab: 'files', from, to }),
    fileDownloads: buildLink({ tab: 'files', event: 'file_open', from, to }),
    filePreviews: buildLink({ tab: 'files', event: 'file_preview', from, to }),
    exports: buildLink({ tab: 'files', event: 'export', from, to }),
  };
}

/** Direct filtered link to inspect a file-open burst flag. */
export function fileBurstHref(burst: FileBurstFlag): string {
  const day = parseIsoDate(burst.dayKinshasa);
  return buildLink({
    tab: 'files',
    person: isUuid(burst.userId) ? burst.userId : null,
    from: day,
    to: day,
  });
}

/** Direct filtered link to inspect a refused sign-in burst flag. */
export function refusedBurstHref(burst: RefusedBurstFlag): string {
  const day = parseIsoDate(burst.dayKinshasa);
  return buildLink({
    tab: 'sign_ins',
    event: 'sign_in_refused',
    from: day,
    to: day,
  });
}

/** Direct filtered link to inspect a large export flag. */
export function largeExportHref(flag: LargeExportFlag): string {
  const day = parseIsoDate(flag.dayKinshasa);
  return buildLink({
    tab: 'files',
    event: 'export',
    person: flag.userId && isUuid(flag.userId) ? flag.userId : null,
    from: day,
    to: day,
  });
}
