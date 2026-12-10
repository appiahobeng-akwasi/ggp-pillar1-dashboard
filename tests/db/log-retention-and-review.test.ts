// Database tests for migration 0057: log_retention RLS and auditing, purge_expired_access_events(),
// admin_activity_review_summary() and my_sign_in_history() (decisions 219 and 220).
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, count, expectFailure, type UserKey, withUsers } from './harness';

let client: pg.Client;
const ADMINS: UserKey[] = ['super_admin', 'programme_admin'];
const NON_ADMINS: UserKey[] = ['lead_ra1', 'contributor_ra1', 'merl', 'viewer', 'counterpart_ra1'];
const EVERYONE: UserKey[] = [...ADMINS, ...NON_ADMINS];

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

describe('log_retention table RLS, constraints and audit trail', () => {
  it('starts with access_events_keep_months = 24 (UK GDPR / FCDO default, decision 223)', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.super_admin);
      const { rows } = await client.query<{ setting_key: string; access_events_keep_months: number | null }>(
        'select setting_key, access_events_keep_months from log_retention',
      );
      expect(rows).toEqual([{ setting_key: 'default', access_events_keep_months: 24 }]);
    });
  });

  it.each(EVERYONE)('%s reads log_retention only if an administrator with MFA', async (key) => {
    await withUsers(client, async (users) => {
      await actAs(client, users[key]);
      expect(await count(client, 'select 1 from log_retention'), key).toBe(ADMINS.includes(key) ? 1 : 0);
    });
  });

  it('admins without aal2 read nothing and cannot update log_retention', async () => {
    await withUsers(client, async (users) => {
      for (const key of ADMINS) {
        await actAs(client, users[key], { aal: 'aal1' });
        expect(await count(client, 'select 1 from log_retention'), key).toBe(0);
        expect((await client.query('update log_retention set access_events_keep_months = 12')).rowCount, key).toBe(0);
      }
    });
  });

  it('only super_admin updates log_retention, every change is audited, and nobody can insert or delete', async () => {
    await withUsers(client, async (users) => {
      // Non-super-admins (including programme_admin) cannot update, insert or delete.
      for (const key of ['programme_admin', ...NON_ADMINS] as UserKey[]) {
        await actAs(client, users[key]);
        expect((await client.query('update log_retention set access_events_keep_months = 24')).rowCount, key).toBe(0);
        expect((await expectFailure(client, "insert into log_retention (setting_key) values ('default')")).code, key).toBe('42501');
        expect((await client.query('delete from log_retention')).rowCount, key).toBe(0);
      }

      // super_admin can update valid values, cannot insert a duplicate or delete the row.
      await actAs(client, users.super_admin);
      expect((await client.query("update log_retention set access_events_keep_months = 18 where setting_key = 'default'")).rowCount).toBe(1);
      expect((await expectFailure(client, "update log_retention set access_events_keep_months = 0 where setting_key = 'default'")).code).toBe('23514');
      expect((await expectFailure(client, "update log_retention set access_events_keep_months = 121 where setting_key = 'default'")).code).toBe('23514');
      expect((await expectFailure(client, "insert into log_retention (setting_key) values ('other')")).code).toBe('42501');
      expect((await client.query('delete from log_retention')).rowCount).toBe(0);

      // updated_by was stamped and the update landed in audit_log.
      const row = await client.query<{ access_events_keep_months: number | null; updated_by: string | null }>(
        "select access_events_keep_months, updated_by from log_retention where setting_key = 'default'",
      );
      expect(row.rows).toEqual([{ access_events_keep_months: 18, updated_by: users.super_admin.userId }]);

      const audited = await client.query<{ action: string; before: Record<string, unknown>; after: Record<string, unknown>; actor_user_id: string }>(
        "select action, before, after, actor_user_id from audit_log where table_name = 'log_retention' and record_id = 'default' order by audit_id desc limit 1",
      );
      expect(audited.rows).toHaveLength(1);
      expect(audited.rows[0]!.action).toBe('update');
      expect(audited.rows[0]!.before['access_events_keep_months']).toBe(24);
      expect(audited.rows[0]!.after['access_events_keep_months']).toBe(18);
      expect(audited.rows[0]!.actor_user_id).toBe(users.super_admin.userId);
    });
  });
});

describe('purge_expired_access_events()', () => {
  it('is revoked from public and marked internal', async () => {
    await actAsServer(client);
    const { rows } = await client.query<{ pub: boolean; comment: string | null }>(
      `select has_function_privilege('public', 'purge_expired_access_events(int)', 'execute') as pub,
              obj_description('purge_expired_access_events(int)'::regprocedure, 'pg_proc') as comment`,
    );
    expect(rows[0]!.pub).toBe(false);
    expect(rows[0]!.comment).toMatch(/^internal:/);

    const hasAuthRole = ((await client.query("select 1 from pg_roles where rolname = 'authenticated'")).rowCount ?? 0) > 0;
    if (hasAuthRole) {
      const privs = await client.query<{ auth: boolean; anon: boolean }>(
        `select has_function_privilege('authenticated', 'purge_expired_access_events(int)', 'execute') as auth,
                has_function_privilege('anon', 'purge_expired_access_events(int)', 'execute') as anon`,
      );
      expect(privs.rows[0]).toEqual({ auth: false, anon: false });
    }
  });

  it('keeps everything when retention is null, purges only expired access_events in batches when set, and never touches audit_log', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);

      // Insert an old audit_log row (2 years old) to prove audit_log is never touched.
      await client.query(
        `insert into audit_log (table_name, record_id, action, before, after, at)
         values ('milestones', 'MS-OLD-TEST', 'update', '{}'::jsonb, '{}'::jsonb, now() - interval '24 months')`,
      );
      const auditCountBefore = await count(client, 'select 1 from audit_log');

      // Insert 3 old access_events (10 months old) and 1 recent access_event (5 days old).
      const oldIds: number[] = [];
      for (let i = 0; i < 3; i++) {
        const res = await client.query<{ id: string }>(
          `insert into access_events (at, event_type, user_id, detail)
           values (now() - interval '10 months' - ($2 * interval '1 minute'), 'sign_in', $1, '{}'::jsonb)
           returning event_id::text as id`,
          [users.contributor_ra1.userId, i],
        );
        oldIds.push(Number(res.rows[0]!.id));
      }
      const recentRes = await client.query<{ id: string }>(
        `insert into access_events (at, event_type, user_id, detail)
         values (now() - interval '5 days', 'sign_in', $1, '{}'::jsonb)
         returning event_id::text as id`,
        [users.contributor_ra1.userId],
      );
      const recentId = Number(recentRes.rows[0]!.id);

      // When explicitly set to null (keep everything) -> deletes 0 rows.
      await actAs(client, users.super_admin);
      await client.query("update log_retention set access_events_keep_months = null where setting_key = 'default'");
      await actAsServer(client);
      const noneDeleted = await client.query<{ n: number }>('select purge_expired_access_events(5000) as n');
      expect(noneDeleted.rows[0]!.n).toBe(0);
      expect(await count(client, 'select 1 from access_events where event_id = any($1::bigint[])', [oldIds])).toBe(3);

      // Enable 6-month retention as super_admin.
      await actAs(client, users.super_admin);
      await client.query("update log_retention set access_events_keep_months = 6 where setting_key = 'default'");

      // Purge in batches of 2: first call deletes 2 oldest, second deletes the remaining 1, third deletes 0.
      await actAsServer(client);
      const first = await client.query<{ n: number }>('select purge_expired_access_events(2) as n');
      expect(first.rows[0]!.n).toBe(2);

      // Immediately after the function returns, app.retention_purge must be off again (L01 holds).
      const directDelete = await expectFailure(client, 'delete from access_events where event_id = $1', [recentId]);
      expect(directDelete.message).toMatch(/^L01:/);

      const second = await client.query<{ n: number }>('select purge_expired_access_events(2) as n');
      expect(second.rows[0]!.n).toBe(1);
      const third = await client.query<{ n: number }>('select purge_expired_access_events(2) as n');
      expect(third.rows[0]!.n).toBe(0);

      // All 3 expired rows are gone, the recent row remains, and audit_log still has every row.
      expect(await count(client, 'select 1 from access_events where event_id = any($1::bigint[])', [oldIds])).toBe(0);
      expect(await count(client, 'select 1 from access_events where event_id = $1', [recentId])).toBe(1);
      expect(await count(client, 'select 1 from audit_log')).toBe(auditCountBefore + 2); // +2 for the two log_retention updates
      expect(await count(client, "select 1 from audit_log where record_id = 'MS-OLD-TEST'")).toBe(1);
    });
  });
});

describe('admin_activity_review_summary()', () => {
  it('returns 30-day totals and triggers all three anomaly flags for aal2 admins, and nothing for everyone else', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);

      // Seed representative recent events inside the last 30 days.
      await client.query("select log_access_event('sign_in', $1)", [users.contributor_ra1.userId]);
      await client.query("select log_access_event('sign_in', $1)", [users.lead_ra1.userId]);
      await client.query("select log_access_event('mfa_failed', $1)", [users.programme_admin.userId]);

      // 51 file opens/previews by contributor_ra1 in the same hour -> triggers file burst flag (>50).
      for (let i = 0; i < 30; i++) {
        await client.query("select log_access_event('file_open', $1, null, 'evidence', 'EV-001')", [users.contributor_ra1.userId]);
      }
      for (let i = 0; i < 21; i++) {
        await client.query("select log_access_event('file_preview', $1, null, 'evidence', 'EV-001')", [users.contributor_ra1.userId]);
      }

      // 11 refused sign-ins for one email hash today -> triggers refused burst flag (>10).
      const hash = 'deadbeef'.repeat(8);
      for (let i = 0; i < 11; i++) {
        await client.query("select log_access_event('sign_in_refused', null, $1)", [hash]);
      }

      // 1 large export (>1000 rows) + 1 small export (<=1000 rows).
      await client.query(
        "select log_access_event('export', $1, null, 'activity_export', null, $2::jsonb)",
        [users.programme_admin.userId, JSON.stringify({ tab: 'changes', rows: 1450 })],
      );
      await client.query(
        "select log_access_event('export', $1, null, 'files_export', null, $2::jsonb)",
        [users.programme_admin.userId, JSON.stringify({ rows: 25 })],
      );

      // Both super_admin and programme_admin (aal2) read the full summary and all three flags.
      for (const adminKey of ADMINS) {
        await actAs(client, users[adminKey]);
        const { rows } = await client.query<{
          sign_ins: string;
          distinct_people: string;
          refused_sign_ins: string;
          mfa_failures: string;
          file_opens: string;
          file_downloads: string;
          file_previews: string;
          exports: string;
          flag_file_bursts: Array<{ user_id: string; count: number }>;
          flag_refused_bursts: Array<{ hash_prefix: string; count: number }>;
          flag_large_exports: Array<{ user_id: string; rows: number }>;
        }>('select * from admin_activity_review_summary(30, 50, 10, 1000)');

        expect(rows, adminKey).toHaveLength(1);
        const s = rows[0]!;
        expect(Number(s.sign_ins)).toBeGreaterThanOrEqual(2);
        expect(Number(s.distinct_people)).toBeGreaterThanOrEqual(2);
        expect(Number(s.refused_sign_ins)).toBeGreaterThanOrEqual(11);
        expect(Number(s.mfa_failures)).toBeGreaterThanOrEqual(1);
        expect(Number(s.file_opens)).toBeGreaterThanOrEqual(51);
        expect(Number(s.file_downloads)).toBeGreaterThanOrEqual(30);
        expect(Number(s.file_previews)).toBeGreaterThanOrEqual(21);
        expect(Number(s.exports)).toBeGreaterThanOrEqual(2);

        expect(s.flag_file_bursts.some((b) => b.user_id === users.contributor_ra1.userId && b.count >= 51)).toBe(true);
        expect(s.flag_refused_bursts.some((b) => b.hash_prefix === 'deadbeef' && b.count >= 11)).toBe(true);
        expect(s.flag_large_exports.some((e) => e.user_id === users.programme_admin.userId && e.rows === 1450)).toBe(true);
        // The small export (25 rows) must NOT appear in flag_large_exports.
        expect(s.flag_large_exports.some((e) => e.rows === 25)).toBe(false);
      }

      // Admins without MFA (aal1) get 0 rows.
      for (const adminKey of ADMINS) {
        await actAs(client, users[adminKey], { aal: 'aal1' });
        expect(await count(client, 'select 1 from admin_activity_review_summary()'), `${adminKey} aal1`).toBe(0);
      }

      // Every non-admin role gets 0 rows.
      for (const key of NON_ADMINS) {
        await actAs(client, users[key]);
        expect(await count(client, 'select 1 from admin_activity_review_summary()'), key).toBe(0);
      }
    });
  });
});

describe('my_sign_in_history()', () => {
  it('returns only the signed-in user own sign-in/MFA/sign-out events, capped to limit', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      // Events for contributor_ra1: 2 sign-ins, 1 sign-out, plus 1 file_open (must NOT appear).
      await client.query("select log_access_event('sign_in', $1, null, null, null, '{}'::jsonb, '41.243.12.0/24', 'Chrome 131 / Android')", [users.contributor_ra1.userId]);
      await client.query("select log_access_event('file_open', $1, null, 'evidence', 'EV-001', '{}'::jsonb, '41.243.12.0/24', 'Chrome 131 / Android')", [users.contributor_ra1.userId]);
      await client.query("select log_access_event('sign_out', $1, null, null, null, '{}'::jsonb, '41.243.12.0/24', 'Chrome 131 / Android')", [users.contributor_ra1.userId]);
      // Events for another user (lead_ra1) -> must never leak to contributor_ra1.
      await client.query("select log_access_event('sign_in', $1, null, null, null, '{}'::jsonb, '198.51.100.0/24', 'Firefox 130 / Windows')", [users.lead_ra1.userId]);
      // Events for programme_admin: sign_in + mfa_passed + mfa_failed.
      await client.query("select log_access_event('sign_in', $1, null, null, null, '{}'::jsonb, '203.0.113.0/24', 'Safari 18 / macOS')", [users.programme_admin.userId]);
      await client.query("select log_access_event('mfa_failed', $1, null, null, null, '{}'::jsonb, '203.0.113.0/24', 'Safari 18 / macOS')", [users.programme_admin.userId]);
      await client.query("select log_access_event('mfa_passed', $1, null, null, null, '{}'::jsonb, '203.0.113.0/24', 'Safari 18 / macOS')", [users.programme_admin.userId]);

      // contributor_ra1 sees only their own sign_out and sign_in (newest first), never file_open or lead_ra1.
      await actAs(client, users.contributor_ra1);
      const contribRows = (await client.query<{ event_type: string; ip_prefix: string | null; user_agent: string | null }>('select event_type, ip_prefix, user_agent from my_sign_in_history(10)')).rows;
      expect(contribRows).toEqual([
        { event_type: 'sign_out', ip_prefix: '41.243.12.0/24', user_agent: 'Chrome 131 / Android' },
        { event_type: 'sign_in', ip_prefix: '41.243.12.0/24', user_agent: 'Chrome 131 / Android' },
      ]);

      // Limit parameter caps rows cleanly.
      const limited = (await client.query('select * from my_sign_in_history(1)')).rows;
      expect(limited).toHaveLength(1);

      // programme_admin (aal2) sees their own 3 events including MFA events.
      await actAs(client, users.programme_admin);
      const adminRows = (await client.query<{ event_type: string }>('select event_type from my_sign_in_history(10)')).rows;
      expect(adminRows.map((r) => r.event_type)).toEqual(['mfa_passed', 'mfa_failed', 'sign_in']);

      // programme_admin at aal1 sees 0 rows (me() requires aal2 for admins).
      await actAs(client, users.programme_admin, { aal: 'aal1' });
      expect(await count(client, 'select 1 from my_sign_in_history(10)')).toBe(0);

      // Counterpart with no events gets 0 rows, never another user's events.
      await actAs(client, users.counterpart_ra1);
      expect(await count(client, 'select 1 from my_sign_in_history(10)')).toBe(0);

      // Unregistered UUID gets 0 rows.
      await actAs(client, randomUUID());
      expect(await count(client, 'select 1 from my_sign_in_history(10)')).toBe(0);
    });
  });
});
