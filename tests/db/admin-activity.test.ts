// Activity page database functions (migration 0055, decision 217).
// Proves role matrix (admins with aal2 only; aal1 admins and every non-admin role get zero rows
// and zero count), internal helper privileges, filtering by person/table/record/action/event/
// reform/Kinshasa date window, refused sign-in attempt counts, and keyset pagination.
import { createHash, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { kinshasaDateEndExclusiveUtc, kinshasaDateStartUtc } from '../../src/lib/admin/activity-filters';
import {
  actAs,
  actAsServer,
  addMilestone,
  expectFailure,
  FIXTURE_USERS,
  type UserKey,
  withUsers,
} from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

const ADMINS: UserKey[] = ['super_admin', 'programme_admin', 'programme_admin_2'];
const NON_ADMINS: UserKey[] = (Object.keys(FIXTURE_USERS) as UserKey[]).filter((k) => !ADMINS.includes(k));
const HASH_A = createHash('sha256').update('outsider-a@example.org', 'utf8').digest('hex');
const HASH_B = createHash('sha256').update('outsider-b@example.org', 'utf8').digest('hex');

describe('admin_activity_* access control (decision 217)', () => {
  it('returns rows and counts only to admins with MFA (aal2), and nothing to aal1 admins or other roles', async () => {
    await withUsers(client, async (users) => {
      // Seed one audited change and two access events (one sign-in, one file open).
      await actAs(client, users.super_admin, { aal: 'aal2' });
      await client.query(
        `insert into milestones (milestone_id, scope, reform_id, name, planned_date, status)
         values ('MS-901', 'reform', 'RA1', 'Activity role test', '2026-12-20', 'on_track')`,
      );
      await actAsServer(client);
      await client.query(
        `select log_access_event('sign_in', $1, null, null, null, '{}'::jsonb, '41.243.12.0/24', 'Chrome 131 / Android')`,
        [users.contributor_ra1.userId],
      );
      await client.query(
        `select log_access_event('file_open', $1, null, 'evidence', 'EV-901', '{"label":"report.pdf"}'::jsonb, '41.243.12.0/24', 'Firefox 133 / Linux')`,
        [users.contributor_ra1.userId],
      );

      for (const key of ADMINS) {
        await actAs(client, users[key], { aal: 'aal2' });
        const changes = await client.query(`select audit_id from admin_activity_changes(p_record_id => 'MS-901')`);
        const changesCount = await client.query<{ n: string }>(`select admin_activity_changes_count(p_record_id => 'MS-901') as n`);
        const signIns = await client.query(`select event_id from admin_activity_access('sign_ins', p_person => $1)`, [users.contributor_ra1.userId]);
        const signInsCount = await client.query<{ n: string }>(`select admin_activity_access_count('sign_ins', p_person => $1) as n`, [users.contributor_ra1.userId]);
        const files = await client.query(`select event_id from admin_activity_access('files', p_record_id => 'EV-901')`);
        const filesCount = await client.query<{ n: string }>(`select admin_activity_access_count('files', p_record_id => 'EV-901') as n`);

        expect(changes.rows.length, `${key} aal2 changes`).toBeGreaterThanOrEqual(1);
        expect(Number(changesCount.rows[0]!.n), `${key} aal2 changes count`).toBeGreaterThanOrEqual(1);
        expect(signIns.rows.length, `${key} aal2 sign_ins`).toBe(1);
        expect(Number(signInsCount.rows[0]!.n), `${key} aal2 sign_ins count`).toBe(1);
        expect(files.rows.length, `${key} aal2 files`).toBe(1);
        expect(Number(filesCount.rows[0]!.n), `${key} aal2 files count`).toBe(1);

        // Same admin at aal1 (before MFA) gets zero rows and zero count.
        await actAs(client, users[key], { aal: 'aal1' });
        expect((await client.query(`select audit_id from admin_activity_changes()`)).rows.length, `${key} aal1 changes`).toBe(0);
        expect(Number((await client.query<{ n: string }>(`select admin_activity_changes_count() as n`)).rows[0]!.n), `${key} aal1 changes count`).toBe(0);
        expect((await client.query(`select event_id from admin_activity_access('sign_ins')`)).rows.length, `${key} aal1 sign_ins`).toBe(0);
        expect(Number((await client.query<{ n: string }>(`select admin_activity_access_count('sign_ins') as n`)).rows[0]!.n), `${key} aal1 sign_ins count`).toBe(0);
        expect((await client.query(`select event_id from admin_activity_access('files')`)).rows.length, `${key} aal1 files`).toBe(0);
        expect(Number((await client.query<{ n: string }>(`select admin_activity_access_count('files') as n`)).rows[0]!.n), `${key} aal1 files count`).toBe(0);
      }

      for (const key of NON_ADMINS) {
        await actAs(client, users[key]);
        expect((await client.query(`select audit_id from admin_activity_changes()`)).rows.length, `${key} changes`).toBe(0);
        expect(Number((await client.query<{ n: string }>(`select admin_activity_changes_count() as n`)).rows[0]!.n), `${key} changes count`).toBe(0);
        expect((await client.query(`select event_id from admin_activity_access('sign_ins')`)).rows.length, `${key} sign_ins`).toBe(0);
        expect(Number((await client.query<{ n: string }>(`select admin_activity_access_count('sign_ins') as n`)).rows[0]!.n), `${key} sign_ins count`).toBe(0);
        expect((await client.query(`select event_id from admin_activity_access('files')`)).rows.length, `${key} files`).toBe(0);
        expect(Number((await client.query<{ n: string }>(`select admin_activity_access_count('files') as n`)).rows[0]!.n), `${key} files count`).toBe(0);
      }

      // Unknown signed-in UUID also receives nothing.
      await actAs(client, randomUUID());
      expect((await client.query(`select audit_id from admin_activity_changes()`)).rows.length).toBe(0);
      expect((await client.query(`select event_id from admin_activity_access('sign_ins')`)).rows.length).toBe(0);
    });
  });

  it('keeps internal reform-resolution helpers revoked from public, anon and authenticated users', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.super_admin, { aal: 'aal2' });
      const err1 = await expectFailure(client, `select audit_row_reforms('reforms', 'RA1', null, null)`);
      expect(err1.code).toBe('42501');
      const err2 = await expectFailure(client, `select access_event_reforms('evidence', 'EV-001')`);
      expect(err2.code).toBe('42501');

      await actAsServer(client);
      const { rows } = await client.query<{ p1: boolean; p2: boolean }>(
        `select has_function_privilege('public', 'audit_row_reforms(text, text, jsonb, jsonb)', 'execute') as p1,
                has_function_privilege('public', 'access_event_reforms(text, text)', 'execute') as p2`,
      );
      expect(rows[0]).toEqual({ p1: false, p2: false });
    });
  });
});

describe('admin_activity_changes filtering and keyset pagination', () => {
  it('filters by person, table, record ID, action, reform and Kinshasa date range, and pages with keyset cursor', async () => {
    await withUsers(client, async (users) => {
      // Create and update fixtures as super_admin so actor_user_id is recorded by audit_row().
      await actAs(client, users.super_admin, { aal: 'aal2' });
      await client.query(
        `insert into milestones (milestone_id, scope, reform_id, name, planned_date, status)
         values ('MS-911', 'reform', 'RA1', 'First RA1 milestone', '2026-12-20', 'on_track'),
                ('MS-912', 'reform', 'RA2', 'Second RA2 milestone', '2026-12-21', 'on_track'),
                ('MS-913', 'reform', 'RA1', 'Third RA1 milestone', '2026-12-22', 'on_track')`,
      );
      await client.query(`update milestones set status = 'delayed' where milestone_id = 'MS-911'`);
      await client.query(`delete from milestones where milestone_id = 'MS-913'`);

      // Filter by person + table + action.
      const updates = await client.query<{ record_id: string; action: string; before_data: { status: string }; after_data: { status: string }; reform_ids: string[] }>(
        `select record_id, action, before_data, after_data, reform_ids
           from admin_activity_changes(p_person => $1, p_table => 'milestones', p_action => 'update', p_record_id => 'ms-911')`,
        [users.super_admin.userId],
      );
      expect(updates.rows).toHaveLength(1);
      expect(updates.rows[0]!.record_id).toBe('MS-911');
      expect(updates.rows[0]!.before_data.status).toBe('on_track');
      expect(updates.rows[0]!.after_data.status).toBe('delayed');
      expect(updates.rows[0]!.reform_ids).toEqual(['RA1']);

      // Reform filter separates RA1 from RA2 (including deleted MS-913 via its JSON reform_id).
      const ra1Rows = await client.query<{ record_id: string }>(
        `select record_id from admin_activity_changes(p_table => 'milestones', p_record_id => 'MS-91', p_reform => 'RA1')`,
      );
      expect(ra1Rows.rows.map((r) => r.record_id).sort()).toEqual(['MS-911', 'MS-911', 'MS-913', 'MS-913']);

      const ra2Rows = await client.query<{ record_id: string }>(
        `select record_id from admin_activity_changes(p_table => 'milestones', p_record_id => 'MS-91', p_reform => 'RA2')`,
      );
      expect(ra2Rows.rows.map((r) => r.record_id)).toEqual(['MS-912']);

      // Keyset pagination across all 5 audit rows for MS-91* with page size 2: no skips, no duplicates.
      const seen: number[] = [];
      let cursorAt: string | null = null;
      let cursorId: number | null = null;
      for (let page = 0; page < 5; page += 1) {
        const res: pg.QueryResult<{ audit_id: string; at: string }> = await client.query<{ audit_id: string; at: string }>(
          `select audit_id, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at
             from admin_activity_changes(
               p_table => 'milestones',
               p_record_id => 'MS-91',
               p_cursor_at => $1,
               p_cursor_id => $2,
               p_limit => 2
             )`,
          [cursorAt, cursorId],
        );
        if (res.rows.length === 0) break;
        for (const r of res.rows) seen.push(Number(r.audit_id));
        const last = res.rows[res.rows.length - 1]!;
        cursorAt = last.at;
        cursorId = Number(last.audit_id);
      }
      expect(seen).toHaveLength(5);
      expect(new Set(seen).size).toBe(5);
      // Strictly descending audit_id order when timestamps are within the same transaction.
      for (let i = 1; i < seen.length; i += 1) {
        expect(seen[i]!).toBeLessThan(seen[i - 1]!);
      }

      // Kinshasa date window filter excludes future dates cleanly.
      const future = await client.query<{ n: string }>(
        `select admin_activity_changes_count(p_from => $1, p_to => $2) as n`,
        [kinshasaDateStartUtc('2099-01-01'), kinshasaDateEndExclusiveUtc('2099-01-02')],
      );
      expect(Number(future.rows[0]!.n)).toBe(0);
    });
  });
});

describe('admin_activity_access filtering, refused counts and keyset pagination', () => {
  it('separates sign-ins from files, counts refused attempts per email_hash and resolves evidence reforms', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await addMilestone(client, 'MS-921', 'RA1');
      await client.query(
        `insert into evidence_items (evidence_id, title, evidence_type, access_level)
         values ('EV-921', 'Test decree', 'report', 'internal')`,
      );
      await client.query(
        `insert into evidence_links (evidence_id, object_type, object_id)
         values ('EV-921', 'milestone', 'MS-921')`,
      );

      // Sign-in tab events: 1 sign_in, 3 refused for HASH_A, 1 refused for HASH_B, 1 mfa_failed.
      await client.query(`select log_access_event('sign_in', $1, null, null, null, '{}'::jsonb, '41.243.12.0/24', 'Chrome 131 / Android')`, [users.lead_ra1.userId]);
      await client.query(`select log_access_event('sign_in_refused', null, $1, null, null, '{"stage":"request"}'::jsonb, '41.243.12.0/24', 'Safari 18 / iOS')`, [HASH_A]);
      await client.query(`select log_access_event('sign_in_refused', null, $1, null, null, '{"stage":"request"}'::jsonb, '41.243.12.0/24', 'Safari 18 / iOS')`, [HASH_A]);
      await client.query(`select log_access_event('sign_in_refused', null, $1, null, null, '{"stage":"confirm"}'::jsonb, '41.243.12.0/24', 'Safari 18 / iOS')`, [HASH_A]);
      await client.query(`select log_access_event('sign_in_refused', null, $1, null, null, '{"stage":"request"}'::jsonb, '197.157.0.0/24', 'Chrome 131 / Windows')`, [HASH_B]);
      await client.query(`select log_access_event('mfa_failed', $1, null, null, null, '{}'::jsonb, '41.243.12.0/24', 'Chrome 131 / macOS')`, [users.programme_admin.userId]);

      // Files tab events: 1 file_open on EV-921 (RA1), 1 export.
      await client.query(`select log_access_event('file_open', $1, null, 'evidence', 'EV-921', '{"label":"decree.pdf","inline":false}'::jsonb, '41.243.12.0/24', 'Chrome 131 / Windows')`, [users.programme_admin.userId]);
      await client.query(`select log_access_event('export', $1, null, 'activity_export', null, '{"tab":"changes","rows":12}'::jsonb, '41.243.12.0/24', 'Chrome 131 / Windows')`, [users.programme_admin.userId]);

      await actAs(client, users.programme_admin, { aal: 'aal2' });

      // Sign-ins group excludes file_open and export.
      const signIns = await client.query<{ event_type: string; email_hash: string | null; hash_attempts: number | null; actor_name: string | null }>(
        `select event_type, email_hash, hash_attempts, actor_name from admin_activity_access('sign_ins')`,
      );
      expect(signIns.rows.every((r) => !['file_open', 'file_preview', 'export'].includes(r.event_type))).toBe(true);
      const refusedA = signIns.rows.filter((r) => r.email_hash === HASH_A);
      const refusedB = signIns.rows.filter((r) => r.email_hash === HASH_B);
      expect(refusedA).toHaveLength(3);
      expect(refusedA[0]!.hash_attempts).toBe(3);
      expect(refusedA[0]!.actor_name).toBeNull();
      expect(refusedB).toHaveLength(1);
      expect(refusedB[0]!.hash_attempts).toBe(1);

      // Files group resolves reform RA1 for EV-921 and excludes non-RA1 exports when filtered by RA1.
      const ra1Files = await client.query<{ event_type: string; object_id: string | null; reform_ids: string[] }>(
        `select event_type, object_id, reform_ids from admin_activity_access('files', p_reform => 'RA1')`,
      );
      expect(ra1Files.rows).toHaveLength(1);
      expect(ra1Files.rows[0]!.object_id).toBe('EV-921');
      expect(ra1Files.rows[0]!.reform_ids).toEqual(['RA1']);

      // Keyset pagination on sign_ins with limit 2 walks all 6 rows cleanly.
      const pagedIds: number[] = [];
      let cursorAt: string | null = null;
      let cursorId: number | null = null;
      for (let i = 0; i < 6; i += 1) {
        const res: pg.QueryResult<{ event_id: string; at: string }> = await client.query<{ event_id: string; at: string }>(
          `select event_id, to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as at
             from admin_activity_access('sign_ins', p_cursor_at => $1, p_cursor_id => $2, p_limit => 2)`,
          [cursorAt, cursorId],
        );
        if (res.rows.length === 0) break;
        for (const r of res.rows) pagedIds.push(Number(r.event_id));
        const last = res.rows[res.rows.length - 1]!;
        cursorAt = last.at;
        cursorId = Number(last.event_id);
      }
      expect(pagedIds.length).toBeGreaterThanOrEqual(6);
      expect(new Set(pagedIds).size).toBe(pagedIds.length);
    });
  });
});
