// Files page database functions (migration 0056, decision 218).
// Proves role matrix (admins with aal2 only; aal1 admins and every non-admin role get zero rows
// from admin_files, admin_files_summary, admin_batch_file and admin_publication_file), internal
// helper privileges, unified listing of every kind from fixture rows, upload deduplication,
// filtering, summary totals and keyset pagination.
import { randomUUID } from 'node:crypto';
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
const OTHER_NON_ADMINS: UserKey[] = (Object.keys(FIXTURE_USERS) as UserKey[]).filter(
  (k) => !ADMINS.includes(k) && k !== 'merl',
);

const SHA_1 = '1'.repeat(64);
const SHA_2 = '2'.repeat(64);
const SHA_3 = '3'.repeat(64);

async function seedAllKinds(users: Record<UserKey, { userId: string }>) {
  await actAsServer(client);
  await addMilestone(client, 'MS-951', 'RA1');

  // 1a. Approved evidence file (also present in evidence_uploads to verify deduplication).
  await client.query(
    `insert into evidence_uploads (uploaded_by, file_name, file_path, file_sha256, file_mime, file_bytes)
     values ($1, 'decree-final.pdf', 'evidence/2026/decree-final.pdf', $2, 'application/pdf', 204800)`,
    [users.lead_ra1.userId, SHA_1],
  );
  await client.query(
    `insert into evidence_items (
       evidence_id, title, evidence_type, file_path, file_sha256, file_mime, file_bytes,
       access_level, validation_status, uploaded_by
     ) values (
       'EV-951', 'Signed Decree Fixture', 'signed_agreement', 'evidence/2026/decree-final.pdf',
       $1, 'application/pdf', 204800, 'restricted', 'validated', $2
     )`,
    [SHA_1, users.lead_ra1.userId],
  );
  await client.query(
    `insert into evidence_links (evidence_id, object_type, object_id) values ('EV-951', 'milestone', 'MS-951')`,
  );

  // 1b. Approved evidence web link (no stored file_path).
  await client.query(
    `insert into evidence_items (
       evidence_id, title, evidence_type, external_url, access_level, validation_status, uploaded_by
     ) values (
       'EV-952', 'Official Gazette Web Link', 'report', 'https://example.org/gazette',
       'public', 'pending', $1
     )`,
    [users.merl.userId],
  );
  await client.query(
    `insert into evidence_links (evidence_id, object_type, object_id) values ('EV-952', 'reform', 'RA2')`,
  );

  // 2. Unlinked upload not yet approved into evidence_items.
  const uploadRes = await client.query<{ id: string }>(
    `insert into evidence_uploads (uploaded_by, file_name, file_path, file_sha256, file_mime, file_bytes)
     values ($1, 'draft-scan.png', 'evidence/2026/draft-scan.png', $2, 'image/png', 51200)
     returning upload_id::text as id`,
    [users.contributor_ra1.userId, SHA_2],
  );

  // 3. Bulk upload original workbook.
  const batchRes = await client.query<{ id: string }>(
    `insert into upload_batches (file_name, file_path, file_sha256, file_bytes, template_version, uploaded_by)
     values ('ra1-q4-update.xlsx', 'uploads/2026/ra1-q4-update.xlsx', $1, 102400, '1.1.0', $2)
     returning batch_id::text as id`,
    [SHA_3, users.lead_ra1.userId],
  );

  // 4a. Publication WITH a stored file_path (included).
  await client.query(
    `insert into publications (publication_id, report_name, publication_date, published_by, access_level, file_path)
     values ('PUB-951', 'Annual Reform Brief Fixture', '2026-12-01', 'GGP Secretariat', 'external', 'publications/2026/annual-brief.docx')`,
  );

  // 4b. Publication WITHOUT a stored file_path (excluded).
  await client.query(
    `insert into publications (publication_id, report_name, publication_date, published_by, access_level, file_path)
     values ('PUB-952', 'Metadata Only Publication', '2026-12-01', 'GGP Secretariat', 'internal', null)`,
  );

  return {
    uploadId: uploadRes.rows[0]!.id,
    batchId: batchRes.rows[0]!.id,
    publicationId: 'PUB-951',
  };
}

describe('admin_files* access control (decision 218)', () => {
  it('returns rows, totals and batch/publication lookups only to aal2 admins, and nothing to aal1 admins or other roles', async () => {
    await withUsers(client, async (users) => {
      const ids = await seedAllKinds(users);

      for (const key of ADMINS) {
        await actAs(client, users[key], { aal: 'aal2' });
        const list = await client.query(`select kind, item_id from admin_files()`);
        const summary = await client.query(`select kind, file_count from admin_files_summary()`);
        const batch = await client.query<{ file_path: string; file_name: string }>(
          `select file_path, file_name from admin_batch_file($1)`,
          [ids.batchId],
        );
        const pub = await client.query<{ file_path: string; label: string }>(
          `select file_path, label from admin_publication_file($1)`,
          [ids.publicationId],
        );

        expect(list.rows.length, `${key} aal2 list`).toBeGreaterThanOrEqual(5);
        expect(summary.rows.length, `${key} aal2 summary`).toBe(4);
        expect(batch.rows, `${key} aal2 batch`).toEqual([
          { file_path: 'uploads/2026/ra1-q4-update.xlsx', file_name: 'ra1-q4-update.xlsx' },
        ]);
        expect(pub.rows, `${key} aal2 pub`).toEqual([
          { file_path: 'publications/2026/annual-brief.docx', label: 'Annual Reform Brief Fixture' },
        ]);

        // Admin without MFA (aal1) gets nothing.
        await actAs(client, users[key], { aal: 'aal1' });
        expect((await client.query(`select item_id from admin_files()`)).rows, `${key} aal1 list`).toHaveLength(0);
        expect((await client.query(`select kind from admin_files_summary()`)).rows, `${key} aal1 summary`).toHaveLength(0);
        expect((await client.query(`select user_id from admin_files_uploaders()`)).rows, `${key} aal1 uploaders`).toHaveLength(0);
        expect((await client.query(`select file_path from admin_batch_file($1)`, [ids.batchId])).rows, `${key} aal1 batch`).toHaveLength(0);
        expect((await client.query(`select file_path from admin_publication_file($1)`, [ids.publicationId])).rows, `${key} aal1 pub`).toHaveLength(0);
      }

      // MERL officers see approved evidence items ONLY (decision 222); never uploads, batches or publications.
      await actAs(client, users.merl);
      const merlList = await client.query<{ kind: string; item_id: string }>(`select kind, item_id from admin_files()`);
      expect(merlList.rows.length).toBeGreaterThanOrEqual(2);
      expect(merlList.rows.every((r) => r.kind === 'evidence')).toBe(true);
      expect(merlList.rows.map((r) => r.item_id)).toEqual(expect.arrayContaining(['EV-951', 'EV-952']));
      for (const forbiddenKind of ['upload', 'batch', 'publication']) {
        expect((await client.query(`select item_id from admin_files(p_kind => $1)`, [forbiddenKind])).rows, `merl ${forbiddenKind}`).toHaveLength(0);
      }
      const merlSummary = await client.query<{ kind: string }>(`select kind from admin_files_summary()`);
      expect(merlSummary.rows.map((r) => r.kind)).toEqual(['evidence']);
      const merlUploaders = await client.query<{ user_id: string }>(`select user_id from admin_files_uploaders()`);
      expect(merlUploaders.rows.map((r) => r.user_id)).toEqual(expect.arrayContaining([users.lead_ra1.userId, users.merl.userId]));
      // contributor_ra1 only has an unapproved upload, NOT an evidence_item, so must not appear in MERL uploaders.
      expect(merlUploaders.rows.map((r) => r.user_id)).not.toContain(users.contributor_ra1.userId);
      // Batch and publication download lookups remain strictly admin-only.
      expect((await client.query(`select file_path from admin_batch_file($1)`, [ids.batchId])).rows).toHaveLength(0);
      expect((await client.query(`select file_path from admin_publication_file($1)`, [ids.publicationId])).rows).toHaveLength(0);

      for (const key of OTHER_NON_ADMINS) {
        await actAs(client, users[key]);
        expect((await client.query(`select item_id from admin_files()`)).rows, `${key} list`).toHaveLength(0);
        expect((await client.query(`select kind from admin_files_summary()`)).rows, `${key} summary`).toHaveLength(0);
        expect((await client.query(`select user_id from admin_files_uploaders()`)).rows, `${key} uploaders`).toHaveLength(0);
        expect((await client.query(`select file_path from admin_batch_file($1)`, [ids.batchId])).rows, `${key} batch`).toHaveLength(0);
        expect((await client.query(`select file_path from admin_publication_file($1)`, [ids.publicationId])).rows, `${key} pub`).toHaveLength(0);
      }

      await actAs(client, randomUUID());
      expect((await client.query(`select item_id from admin_files()`)).rows).toHaveLength(0);
      expect((await client.query(`select user_id from admin_files_uploaders()`)).rows).toHaveLength(0);
      expect((await client.query(`select file_path from admin_batch_file($1)`, [ids.batchId])).rows).toHaveLength(0);
    });
  });

  it('keeps internal helpers revoked from public and signed-in users', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.super_admin, { aal: 'aal2' });
      const err1 = await expectFailure(client, `select admin_file_type('application/pdf', 'a.pdf', null)`);
      expect(err1.code).toBe('42501');
      const err2 = await expectFailure(client, `select * from admin_files_source()`);
      expect(err2.code).toBe('42501');

      await actAsServer(client);
      const { rows } = await client.query<{ p1: boolean; p2: boolean }>(
        `select has_function_privilege('public', 'admin_file_type(text, text, text)', 'execute') as p1,
                has_function_privilege('public', 'admin_files_source()', 'execute') as p2`,
      );
      expect(rows[0]).toEqual({ p1: false, p2: false });
    });
  });
});

describe('admin_files union, deduplication, filtering, totals and keyset paging', () => {
  it('lists all four kinds, deduplicates approved uploads, filters accurately and pages cleanly', async () => {
    await withUsers(client, async (users) => {
      const ids = await seedAllKinds(users);
      await actAs(client, users.programme_admin, { aal: 'aal2' });

      const all = await client.query<{
        kind: string;
        item_id: string;
        file_type: string;
        is_web_link: boolean;
        file_bytes: string | null;
        file_sha256: string | null;
        linked_records: { object_type: string; object_id: string }[];
        reform_ids: string[];
      }>(`select kind, item_id, file_type, is_web_link, file_bytes, file_sha256, linked_records, reform_ids from admin_files()`);

      const byId = new Map(all.rows.map((r) => [r.item_id, r]));
      // All 5 expected fixture entries appear, and PUB-952 (null file_path) does not.
      expect(byId.get('EV-951')).toMatchObject({
        kind: 'evidence',
        file_type: 'pdf',
        is_web_link: false,
        file_sha256: SHA_1,
        linked_records: [{ object_type: 'milestone', object_id: 'MS-951' }],
        reform_ids: ['RA1'],
      });
      expect(byId.get('EV-952')).toMatchObject({
        kind: 'evidence',
        file_type: 'web_link',
        is_web_link: true,
        reform_ids: ['RA2'],
      });
      expect(byId.get(ids.uploadId)).toMatchObject({
        kind: 'upload',
        file_type: 'image',
        file_sha256: SHA_2,
      });
      expect(byId.get(ids.batchId)).toMatchObject({
        kind: 'batch',
        file_type: 'spreadsheet',
        file_sha256: SHA_3,
      });
      expect(byId.get('PUB-951')).toMatchObject({
        kind: 'publication',
        file_type: 'word',
      });
      expect(byId.has('PUB-952')).toBe(false);

      // The already-approved decree-final.pdf upload must NOT appear again as kind = 'upload'.
      const uploads = all.rows.filter((r) => r.kind === 'upload');
      expect(uploads.map((u) => u.item_id)).toEqual([ids.uploadId]);

      // Summary totals match exact counts and byte sums per kind.
      const summary = await client.query<{ kind: string; file_count: string; total_bytes: string }>(
        `select kind, file_count, total_bytes from admin_files_summary()`,
      );
      const sumByKind = Object.fromEntries(summary.rows.map((r) => [r.kind, { count: Number(r.file_count), bytes: Number(r.total_bytes) }]));
      expect(sumByKind['upload']).toEqual({ count: 1, bytes: 51200 });
      expect(sumByKind['batch']).toEqual({ count: 1, bytes: 102400 });
      expect(sumByKind['publication']).toEqual({ count: 1, bytes: 0 });
      expect(sumByKind['evidence']!.bytes).toBeGreaterThanOrEqual(204800);

      // Filters: text search, reform, file type, uploader, validation, access, Kinshasa date window.
      expect((await client.query(`select item_id from admin_files(p_q => 'gazette')`)).rows.map((r) => r.item_id)).toEqual(['EV-952']);
      expect((await client.query(`select item_id from admin_files(p_reform => 'RA1')`)).rows.map((r) => r.item_id)).toContain('EV-951');
      expect((await client.query(`select item_id from admin_files(p_file_type => 'web_link')`)).rows.map((r) => r.item_id)).toContain('EV-952');
      expect((await client.query(`select item_id from admin_files(p_uploaded_by => $1)`, [users.contributor_ra1.userId])).rows.map((r) => r.item_id)).toEqual([ids.uploadId]);
      expect((await client.query(`select item_id from admin_files(p_validation => 'validated', p_access => 'restricted')`)).rows.map((r) => r.item_id)).toContain('EV-951');
      expect(
        (
          await client.query(`select item_id from admin_files(p_from => $1, p_to => $2)`, [
            kinshasaDateStartUtc('2099-01-01'),
            kinshasaDateEndExclusiveUtc('2099-01-02'),
          ])
        ).rows,
      ).toHaveLength(0);

      // Keyset pagination with limit 2 walks every row cleanly with zero duplicates and zero skips.
      const seen: string[] = [];
      let cursorAt: string | null = null;
      let cursorKey: string | null = null;
      for (let page = 0; page < 10; page += 1) {
        const res: pg.QueryResult<{ sort_key: string; uploaded_at: string }> = await client.query<{ sort_key: string; uploaded_at: string }>(
          `select sort_key, to_char(uploaded_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as uploaded_at
             from admin_files(p_cursor_at => $1, p_cursor_key => $2, p_limit => 2)`,
          [cursorAt, cursorKey],
        );
        if (res.rows.length === 0) break;
        for (const r of res.rows) seen.push(r.sort_key);
        const last = res.rows[res.rows.length - 1]!;
        cursorAt = last.uploaded_at;
        cursorKey = last.sort_key;
      }
      expect(seen.length).toBe(all.rows.length);
      expect(new Set(seen).size).toBe(all.rows.length);
    });
  });
});
