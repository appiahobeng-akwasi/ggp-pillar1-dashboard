// Database tests for migration 0046 (Kinshasa dates), abandoned upload detection, and admin
// configuration RLS (institutions, lookup_values, reporting_periods, dq_rulesets).
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { findAbandonedUploads } from '../../src/lib/jobs/cleanup';
import { actAs, actAsServer, expectFailure, inRollback, withUsers } from './harness';

let client: pg.Client;
beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client.end();
});

describe('migration 0046: Kinshasa dates and abandoned upload cleanup', () => {
  it('kinshasa_today() returns Africa/Kinshasa local date and v_delivery_flags evaluates cleanly', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      const { rows } = await client.query<{ fn: string; expected: string }>(
        "select kinshasa_today()::text as fn, (now() at time zone 'Africa/Kinshasa')::date::text as expected",
      );
      expect(rows[0]!.fn).toBe(rows[0]!.expected);

      const flags = await client.query<{ n: number }>('select count(*)::int as n from v_delivery_flags');
      expect(flags.rows[0]!.n).toBeGreaterThan(0);
    });
  });

  it('findAbandonedUploads returns only unattached uploads older than the grace window', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      const user = users['programme_admin']!;

      // 1. Old, completely unreferenced -> SHOULD be returned.
      const orphan = (
        await client.query<{ upload_id: string }>(
          `insert into evidence_uploads (uploaded_by, file_name, file_path, file_sha256, file_mime, file_bytes, created_at)
           values ($1, 'orphan.pdf', 'evidence/test/orphan.pdf', repeat('a', 64), 'application/pdf', 123, now() - interval '48 hours')
           returning upload_id::text`,
          [user.userId],
        )
      ).rows[0]!.upload_id;

      // 2. Recent (< 24h) unreferenced -> MUST be kept.
      await client.query(
        `insert into evidence_uploads (uploaded_by, file_name, file_path, file_sha256, file_mime, file_bytes, created_at)
         values ($1, 'recent.pdf', 'evidence/test/recent.pdf', repeat('b', 64), 'application/pdf', 123, now() - interval '2 hours')`,
        [user.userId],
      );

      // 3. Old, attached to evidence_items -> MUST be kept.
      await client.query(
        `insert into evidence_uploads (uploaded_by, file_name, file_path, file_sha256, file_mime, file_bytes, created_at)
         values ($1, 'attached.pdf', 'evidence/test/attached.pdf', repeat('c', 64), 'application/pdf', 123, now() - interval '72 hours')`,
        [user.userId],
      );
      await client.query(
        `insert into evidence_items (evidence_id, title, evidence_type, evidence_date, file_path, access_level)
         values ('EV-9950', 'Attached doc', 'report', kinshasa_today(), 'evidence/test/attached.pdf', 'internal')`,
      );

      // 4. Old, referenced by a proposed submission payload -> MUST be kept.
      const pendingUpload = (
        await client.query<{ upload_id: string }>(
          `insert into evidence_uploads (uploaded_by, file_name, file_path, file_sha256, file_mime, file_bytes, created_at)
           values ($1, 'pending.pdf', 'evidence/test/pending.pdf', repeat('d', 64), 'application/pdf', 123, now() - interval '72 hours')
           returning upload_id::text`,
          [user.userId],
        )
      ).rows[0]!.upload_id;
      await client.query(
        `insert into submissions (route, submitted_by, payload, status)
         values ('web_form', $1, $2::jsonb, 'proposed')`,
        [user.userId, JSON.stringify({ rows: [{ entity: 'evidence_item', op: 'create', upload_id: pendingUpload, fields: { file_path: 'evidence/test/pending.pdf' } }] })],
      );

      const found = await findAbandonedUploads(client, 24);
      expect(found.map((r) => r.upload_id)).toEqual([orphan]);
    });
  });
});

describe('admin configuration RLS (super_admin write only)', () => {
  it('super_admin can manage institutions, lookup_values, reporting_periods and dq_rulesets; programme_admin cannot write', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users['super_admin']!);
      await client.query("insert into institutions (name, acronym, institution_type) values ('Test Agency Config', 'TAC', 'government')");
      await client.query("insert into lookup_values (list_name, code, label_en, label_fr, sort_order) values ('risk_category', 'test_cat', 'Test', 'Test', 99)");
      await client.query("insert into reporting_periods (period_end, frequency, label, is_locked) values ('2028-03-31', 'quarterly', 'Q1 2028', true)");

      await actAs(client, users['programme_admin']!);
      await expectFailure(client, "insert into institutions (name) values ('Blocked Agency')");
      await expectFailure(client, "insert into reporting_periods (period_end, frequency) values ('2028-06-30', 'quarterly')");
      const unlockAttempt = await client.query("update reporting_periods set is_locked = false where period_end = '2028-03-31'");
      expect(unlockAttempt.rowCount).toBe(0);
      const rulesetAttempt = await client.query("update dq_rulesets set approved_by = 'nope' where is_current");
      expect(rulesetAttempt.rowCount).toBe(0);
    });
  });
});
