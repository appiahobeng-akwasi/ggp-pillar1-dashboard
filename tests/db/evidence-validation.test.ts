// Migration 0044: evidence validation workflow, external URL visibility across roles,
// and institutional owner display in review packs. Rolled back after every test.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { buildPackData } from '../../src/lib/reviews/pack';
import { actAs, actAsServer, addMilestone, expectFailure, withUsers } from './harness';

let client: pg.Client;
let ra1Milestone: string;

beforeAll(async () => {
  client = await connect(databaseUrl());
  ra1Milestone = (
    await client.query<{ id: string }>("select milestone_id as id from milestones where reform_id = 'RA1' order by milestone_id limit 1")
  ).rows[0]!.id;
});

afterAll(async () => {
  await client?.end();
});

describe('evidence validation workflow (migration 0044)', () => {
  it('allows MERL officers and administrators to validate or reject with a reason, and writes an audit record', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query(
        `insert into evidence_items (evidence_id, title, evidence_type, access_level, external_url)
         values ('EV-9801', 'Draft decree link', 'draft_law', 'restricted', 'https://example.org/decree')`,
      );
      await client.query(`insert into evidence_links (evidence_id, object_type, object_id) values ('EV-9801', 'milestone', $1)`, [ra1Milestone]);

      // Rejecting without a reason is refused (E12).
      await actAs(client, users.merl);
      const noReason = await expectFailure(client, "select validate_evidence('EV-9801', 'rejected', '   ')");
      expect(noReason.message).toMatch(/^E12/);

      // Rejecting with a reason succeeds and stores reason + validator.
      await client.query("select validate_evidence('EV-9801', 'rejected', 'Missing signatures')");
      const rejected = (
        await client.query<{ validation_status: string; rejection_reason: string | null; validated_by: string | null }>(
          "select validation_status, rejection_reason, validated_by::text from evidence_items where evidence_id = 'EV-9801'",
        )
      ).rows[0]!;
      expect(rejected).toEqual({
        validation_status: 'rejected',
        rejection_reason: 'Missing signatures',
        validated_by: users.merl.userId,
      });

      // Programme admin can then mark it validated, clearing the rejection reason.
      await actAs(client, users.programme_admin);
      await client.query("select validate_evidence('EV-9801', 'validated', null)");
      const validated = (
        await client.query<{ validation_status: string; rejection_reason: string | null; validated_by: string | null }>(
          "select validation_status, rejection_reason, validated_by::text from evidence_items where evidence_id = 'EV-9801'",
        )
      ).rows[0]!;
      expect(validated).toEqual({
        validation_status: 'validated',
        rejection_reason: null,
        validated_by: users.programme_admin.userId,
      });

      // Audit trail recorded both actors.
      const audits = (
        await client.query<{ actor_user_id: string }>(
          "select actor_user_id::text from audit_log where table_name = 'evidence_items' and record_id = 'EV-9801' and action = 'update' order by audit_id",
        )
      ).rows;
      expect(audits.map((a) => a.actor_user_id)).toEqual([users.merl.userId, users.programme_admin.userId]);
    });
  });

  it('tells the person who attached the evidence when it is rejected, and nobody when they reject their own (migration 0053)', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query(
        `insert into evidence_items (evidence_id, title, evidence_type, access_level, uploaded_by)
         values ('EV-9805', 'Signed minutes', 'meeting_minutes', 'internal', $1), ('EV-9806', 'Own upload', 'report', 'internal', $2), ('EV-9807', 'Seeded entry', 'report', 'internal', null)`,
        [users.contributor_ra1.userId, users.merl.userId],
      );
      const notices = async (id: string) =>
        (
          await client.query<{ person_id: string; channel: string; status: string; detail: { title: string; reason: string }; unread: boolean }>(
            "select person_id::text, channel, status, detail, read_at is null as unread from notification_log where kind = 'evidence_rejected' and object_type = 'evidence' and object_id = $1",
            [id],
          )
        ).rows;

      await actAs(client, users.merl);
      await client.query("select validate_evidence('EV-9805', 'rejected', 'The second page is missing')");
      await client.query("select validate_evidence('EV-9806', 'rejected', 'Wrong file')");
      await client.query("select validate_evidence('EV-9807', 'rejected', 'Not readable')");
      await client.query("select validate_evidence('EV-9805', 'validated', null)");

      await actAsServer(client);
      const uploader = (await client.query<{ person_id: string }>('select person_id::text from app_users where user_id = $1', [users.contributor_ra1.userId])).rows[0]!.person_id;
      expect(await notices('EV-9805')).toEqual([
        { person_id: uploader, channel: 'in_app', status: 'queued', detail: { title: 'Signed minutes', reason: 'The second page is missing' }, unread: true },
      ]);
      expect(await notices('EV-9806')).toEqual([]);
      expect(await notices('EV-9807')).toEqual([]);

      // Rejected again the same day: still one notice, with the newer reason, unread again.
      await client.query("update notification_log set read_at = now() where kind = 'evidence_rejected' and object_id = 'EV-9805'");
      await actAs(client, users.programme_admin);
      await client.query("select validate_evidence('EV-9805', 'rejected', 'The signature page is cut off')");
      await actAsServer(client);
      expect(await notices('EV-9805')).toEqual([
        { person_id: uploader, channel: 'in_app', status: 'queued', detail: { title: 'Signed minutes', reason: 'The signature page is cut off' }, unread: true },
      ]);
    });
  });

  it('refuses non-validators and identities with no account (E10)', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query(`insert into evidence_items (evidence_id, title, evidence_type, access_level) values ('EV-9802', 'Minutes', 'meeting_minutes', 'external')`);

      for (const role of ['lead_ra1', 'contributor_ra1', 'viewer', 'counterpart_ra1'] as const) {
        await actAs(client, users[role]);
        const err = await expectFailure(client, "select validate_evidence('EV-9802', 'validated', null)");
        expect(err.message, role).toMatch(/^E10/);
      }

      // Null-safe for unknown auth user ID
      await actAs(client, randomUUID());
      const stranger = await expectFailure(client, "select validate_evidence('EV-9802', 'validated', null)");
      expect(stranger.message).toMatch(/^E10/);
    });
  });

  it('exposes external_url on v_evidence_register to programme staff only, keeping links hidden from counterparts (decision 149)', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query(
        `insert into evidence_items (evidence_id, title, evidence_type, access_level, external_url, validation_status, rejection_reason)
         values ('EV-9803', 'Public note', 'report', 'external', 'https://example.org/public', 'pending', null),
                ('EV-9804', 'Restricted note', 'memo', 'restricted', 'https://secret.example.org/doc', 'pending', null)`,
      );
      await client.query(
        `insert into evidence_links (evidence_id, object_type, object_id)
         values ('EV-9803', 'milestone', $1), ('EV-9804', 'milestone', $1)`,
        [ra1Milestone],
      );

      // Staff see both URLs.
      await actAs(client, users.viewer);
      const staffRows = (
        await client.query<{ evidence_id: string; external_url: string | null }>(
          "select evidence_id, external_url from v_evidence_register where evidence_id in ('EV-9803', 'EV-9804') order by 1",
        )
      ).rows;
      expect(staffRows).toEqual([
        { evidence_id: 'EV-9803', external_url: 'https://example.org/public' },
        { evidence_id: 'EV-9804', external_url: 'https://secret.example.org/doc' },
      ]);

      // Counterparts never receive raw external_url through v_evidence_register (decision 149).
      await actAs(client, users.counterpart_ra1);
      const cpRows = (
        await client.query<{ evidence_id: string; external_url: string | null }>(
          "select evidence_id, external_url from v_evidence_register where evidence_id in ('EV-9803', 'EV-9804') order by 1",
        )
      ).rows;
      expect(cpRows).toEqual([
        { evidence_id: 'EV-9803', external_url: null },
        { evidence_id: 'EV-9804', external_url: null },
      ]);
    });
  });
});

describe('review pack institutional owners', () => {
  it('shows owner_institution on overdue milestones and open actions when no named person is set', async () => {
    await withUsers(client, async (users) => {
      await addMilestone(client, 'MS-809', 'RA1', { owner_person_id: null });
      await client.query("update milestones set owner_institution = 'BCC', planned_date = current_date - 5, status = 'delayed' where milestone_id = 'MS-809'");
      await client.query(
        "insert into actions (action_id, source_type, source_id, description, owner_institution, due_date, status) values ('AN-9009', 'review', 'DL-RA1-001', 'Confirm circular', 'ARCA', current_date + 5, 'open')",
      );

      await actAs(client, users.programme_admin);
      const pack = await buildPackData(client, 'monthly_pillar_review', '2031-03-20');
      expect(pack.review.overdue.find((i) => i.objectId === 'MS-809')?.owner).toBe('BCC');
      expect(pack.track.actions.find((a) => a.actionId === 'AN-9009')?.owner).toBe('ARCA');
    });
  });
});
