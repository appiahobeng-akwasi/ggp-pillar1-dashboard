// Unit tests for monthly review anomaly thresholds, link builders and log retention parsing
// (decision 219).
import { describe, expect, it } from 'vitest';
import {
  MAX_RETENTION_MONTHS,
  MIN_RETENTION_MONTHS,
  parseRetentionMonths,
} from '../../src/lib/admin/retention';
import {
  evaluateReviewFlags,
  fileBurstHref,
  largeExportHref,
  parseReviewFlagsFromDb,
  refusedBurstHref,
  REVIEW_THRESHOLDS,
  reviewSummaryLinks,
} from '../../src/lib/admin/review-flags';

const USER_A = '11111111-2222-4333-8444-555555555555';

describe('REVIEW_THRESHOLDS and evaluateReviewFlags()', () => {
  it('uses the documented default thresholds (30 days, >50/hr, >10/day, >1000 rows)', () => {
    expect(REVIEW_THRESHOLDS).toEqual({
      windowDays: 30,
      fileOpensPerHour: 50,
      refusedSignInsPerDay: 10,
      largeExportRows: 1000,
    });
  });

  it('triggers strictly above each threshold and ignores counts at or below it', () => {
    const atBoundary = evaluateReviewFlags({
      fileBursts: [{ userId: USER_A, actorName: 'Alice', hourUtc: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', count: 50 }],
      refusedBursts: [{ hashPrefix: 'a1b2c3d4', dayKinshasa: '2026-12-10', count: 10 }],
      largeExports: [{ eventId: 1, at: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', userId: USER_A, actorName: 'Alice', objectType: 'activity_export', rows: 1000 }],
    });
    expect(atBoundary.total).toBe(0);
    expect(atBoundary.fileBursts).toEqual([]);
    expect(atBoundary.refusedBursts).toEqual([]);
    expect(atBoundary.largeExports).toEqual([]);

    const above = evaluateReviewFlags({
      fileBursts: [{ userId: USER_A, actorName: 'Alice', hourUtc: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', count: 51 }],
      refusedBursts: [{ hashPrefix: 'a1b2c3d4', dayKinshasa: '2026-12-10', count: 11 }],
      largeExports: [{ eventId: 2, at: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', userId: USER_A, actorName: 'Alice', objectType: 'activity_export', rows: 1001 }],
    });
    expect(above.total).toBe(3);
    expect(above.fileBursts).toHaveLength(1);
    expect(above.refusedBursts).toHaveLength(1);
    expect(above.largeExports).toHaveLength(1);
  });

  it('supports custom configurable thresholds', () => {
    const flags = evaluateReviewFlags(
      {
        fileBursts: [{ userId: USER_A, actorName: 'Alice', hourUtc: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', count: 12 }],
        refusedBursts: [{ hashPrefix: 'a1b2c3d4', dayKinshasa: '2026-12-10', count: 4 }],
        largeExports: [{ eventId: 3, at: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', userId: null, actorName: null, objectType: 'files_export', rows: 250 }],
      },
      { windowDays: 14, fileOpensPerHour: 10, refusedSignInsPerDay: 3, largeExportRows: 200 },
    );
    expect(flags.total).toBe(3);
  });
});

describe('parseReviewFlagsFromDb()', () => {
  it('parses valid rows and drops malformed entries safely', () => {
    const flags = parseReviewFlagsFromDb(
      [
        { user_id: USER_A, actor_name: '  Alice  ', hour_utc: '2026-12-10T10:00:00Z', day_kinshasa: '2026-12-10', count: 55 },
        { user_id: 'not-a-uuid', actor_name: 'Bad', hour_utc: '2026-12-10T10:00:00Z', day_kinshasa: '2026-12-10', count: 99 },
        { user_id: USER_A, actor_name: 'Below', hour_utc: '2026-12-10T11:00:00Z', day_kinshasa: '2026-12-10', count: 5 },
      ],
      [
        { hash_prefix: 'ABCDEF129999', day_kinshasa: '2026-12-10', count: 14 },
        { hash_prefix: 'nothex!!', day_kinshasa: '2026-12-10', count: 50 },
      ],
      [
        { event_id: 42, at: '2026-12-10T12:00:00Z', day_kinshasa: '2026-12-10', user_id: USER_A, actor_name: 'Bob', object_type: 'activity_export', rows: 1500 },
        { event_id: 'bad', at: '2026-12-10T12:00:00Z', day_kinshasa: '2026-12-10', user_id: null, actor_name: null, object_type: null, rows: 9000 },
      ],
    );
    expect(flags.total).toBe(3);
    expect(flags.fileBursts).toEqual([
      { userId: USER_A, actorName: 'Alice', hourUtc: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', count: 55 },
    ]);
    expect(flags.refusedBursts).toEqual([
      { hashPrefix: 'abcdef12', dayKinshasa: '2026-12-10', count: 14 },
    ]);
    expect(flags.largeExports).toEqual([
      { eventId: 42, at: '2026-12-10T12:00:00Z', dayKinshasa: '2026-12-10', userId: USER_A, actorName: 'Bob', objectType: 'activity_export', rows: 1500 },
    ]);
  });
});

describe('review summary and flag href builders', () => {
  it('builds shareable filtered /admin/activity links for each summary metric', () => {
    const links = reviewSummaryLinks('2026-11-11', '2026-12-10');
    expect(links.signIns).toBe('/admin/activity?tab=sign_ins&event=sign_in&from=2026-11-11&to=2026-12-10');
    expect(links.refusedSignIns).toBe('/admin/activity?tab=sign_ins&event=sign_in_refused&from=2026-11-11&to=2026-12-10');
    expect(links.mfaFailures).toBe('/admin/activity?tab=sign_ins&event=mfa_failed&from=2026-11-11&to=2026-12-10');
    expect(links.filesOpened).toBe('/admin/activity?tab=files&from=2026-11-11&to=2026-12-10');
    expect(links.exports).toBe('/admin/activity?tab=files&event=export&from=2026-11-11&to=2026-12-10');
  });

  it('builds filtered links for each anomaly flag type', () => {
    expect(
      fileBurstHref({ userId: USER_A, actorName: 'Alice', hourUtc: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', count: 60 }),
    ).toBe(`/admin/activity?tab=files&person=${USER_A}&from=2026-12-10&to=2026-12-10`);

    expect(
      refusedBurstHref({ hashPrefix: 'a1b2c3d4', dayKinshasa: '2026-12-10', count: 15 }),
    ).toBe('/admin/activity?tab=sign_ins&event=sign_in_refused&from=2026-12-10&to=2026-12-10');

    expect(
      largeExportHref({ eventId: 9, at: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', userId: USER_A, actorName: 'Alice', objectType: 'activity_export', rows: 2500 }),
    ).toBe(`/admin/activity?tab=files&event=export&person=${USER_A}&from=2026-12-10&to=2026-12-10`);

    expect(
      largeExportHref({ eventId: 10, at: '2026-12-10T10:00:00Z', dayKinshasa: '2026-12-10', userId: null, actorName: null, objectType: 'files_export', rows: 1200 }),
    ).toBe('/admin/activity?tab=files&event=export&from=2026-12-10&to=2026-12-10');
  });
});

describe('parseRetentionMonths()', () => {
  it('treats null, undefined and blank input as keep everything (null)', () => {
    expect(parseRetentionMonths(null)).toEqual({ ok: true, months: null });
    expect(parseRetentionMonths(undefined)).toEqual({ ok: true, months: null });
    expect(parseRetentionMonths('')).toEqual({ ok: true, months: null });
    expect(parseRetentionMonths('   ')).toEqual({ ok: true, months: null });
  });

  it('accepts whole numbers between MIN_RETENTION_MONTHS and MAX_RETENTION_MONTHS', () => {
    expect(parseRetentionMonths(String(MIN_RETENTION_MONTHS))).toEqual({ ok: true, months: 1 });
    expect(parseRetentionMonths('12')).toEqual({ ok: true, months: 12 });
    expect(parseRetentionMonths(' 36 ')).toEqual({ ok: true, months: 36 });
    expect(parseRetentionMonths(String(MAX_RETENTION_MONTHS))).toEqual({ ok: true, months: 120 });
  });

  it.each(['0', '-3', '121', '999', '12.5', '1e2', 'twelve', '12 months'])('rejects %s', (bad) => {
    expect(parseRetentionMonths(bad)).toEqual({ ok: false, code: 'invalid' });
  });
});
