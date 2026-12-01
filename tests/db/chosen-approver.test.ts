// The sender chooses who approves an update (migration 0041, decision 168). Everything runs in a
// rolled-back transaction.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { bulkApproverProbes } from '../../src/lib/approvers';
import { actAs, actAsServer, APPROVE, expectFailure, passGate, RETURN, submitDraft, withUsers, type PayloadRow, type TestUser, type Users } from './harness';

let client: pg.Client;
let ra1: string;

beforeAll(async () => {
  client = await connect(databaseUrl());
  ra1 = (await client.query<{ id: string }>("select milestone_id as id from milestones where reform_id = 'RA1' order by milestone_id limit 1")).rows[0]!.id;
});

afterAll(async () => {
  await client?.end();
});

const update = (id: string): PayloadRow => ({ entity: 'milestone', op: 'update', id, fields: { comments: 'Checked' } });

/** A second reform lead who may approve RA1, so the choice is between two eligible people. */
async function secondLead(): Promise<TestUser> {
  await actAsServer(client);
  const person = await client.query<{ person_id: string }>("insert into people (full_name, email) values ('Second lead', 'second.lead@test.invalid') returning person_id");
  const authId = randomUUID();
  const user = await client.query<{ user_id: string }>(
    "insert into app_users (auth_user_id, person_id, email, app_role) values ($1, $2, 'second.lead@test.invalid', 'reform_lead') returning user_id",
    [authId, person.rows[0]!.person_id],
  );
  await client.query("insert into user_reform_scope (user_id, reform_id, can_approve) values ($1, 'RA1', true)", [user.rows[0]!.user_id]);
  return { key: 'lead_ra1', userId: user.rows[0]!.user_id, personId: person.rows[0]!.person_id, authId };
}

/** Sends an update to a chosen approver, as the app does: the draft carries the choice, then it passes the gate. */
async function sendTo(users: Users, approver: TestUser | null): Promise<string> {
  const id = await submitDraft(client, users.contributor_ra1, [update(ra1)]);
  if (approver) await client.query('update submissions set assigned_approver = $1 where submission_id = $2', [approver.userId, id]);
  await passGate(client, id, users.contributor_ra1);
  return id;
}

const queue = async (who: TestUser) => {
  await actAs(client, who);
  return (await client.query<{ submission_id: string }>('select submission_id from approvable_submissions()')).rows.map((r) => r.submission_id);
};

describe('the list of people to send to', () => {
  it('on a bulk upload, lists everyone who may approve something: each reform\'s leads, MERL, administrators (decision 181)', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.lead_ra1);
      const seen = new Set<string>();
      for (const rows of bulkApproverProbes(['RA1', 'RA2'])) {
        const { rows: found } = await client.query<{ user_id: string }>('select user_id from approver_candidates($1)', [JSON.stringify(rows)]);
        for (const r of found) seen.add(r.user_id);
      }
      for (const who of [users.lead_ra2, users.merl, users.programme_admin, users.programme_admin_2, users.super_admin]) expect(seen.has(who.userId), who.key).toBe(true);
      // Never the uploader, nor anyone who may approve nothing.
      for (const who of [users.lead_ra1, users.contributor_ra1, users.viewer, users.counterpart_ra1]) expect(seen.has(who.userId), who.key).toBe(false);
    });
  });

  it('offers everyone who may approve the rows, and never the sender', async () => {
    await withUsers(client, async (users) => {
      const second = await secondLead();
      await actAs(client, users.contributor_ra1);
      const { rows } = await client.query<{ user_id: string; app_role: string }>('select user_id, app_role from approver_candidates($1)', [JSON.stringify([update(ra1)])]);
      const ids = rows.map((r) => r.user_id);
      for (const who of [users.lead_ra1, second, users.programme_admin, users.programme_admin_2, users.super_admin]) expect(ids).toContain(who.userId);
      for (const who of [users.lead_ra2, users.contributor_ra1, users.merl, users.viewer]) expect(ids).not.toContain(who.userId);
      // A reform lead sending is never offered themselves.
      await actAs(client, users.lead_ra1);
      const own = await client.query<{ user_id: string }>('select user_id from approver_candidates($1)', [JSON.stringify([update(ra1)])]);
      expect(own.rows.map((r) => r.user_id)).not.toContain(users.lead_ra1.userId);
    });
  });

  it('leaves out the person an update is entered for, and tells a government counterpart nothing', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.programme_admin);
      const forLead = await client.query<{ user_id: string }>('select user_id from approver_candidates($1, $2)', [JSON.stringify([update(ra1)]), users.lead_ra1.personId]);
      expect(forLead.rows.map((r) => r.user_id)).not.toContain(users.lead_ra1.userId);
      await actAs(client, users.counterpart_ra1);
      const none = await client.query('select * from approver_candidates($1)', [JSON.stringify([update(ra1)])]);
      expect(none.rowCount).toBe(0);
    });
  });
});

describe('only the chosen person, or a programme administrator, may act', () => {
  it('only the chosen person is told and sees it; another eligible lead neither sees nor may approve it', async () => {
    await withUsers(client, async (users) => {
      const second = await secondLead();
      const id = await sendTo(users, second);
      await actAsServer(client);
      const told = await client.query<{ person_id: string }>(
        "select person_id from notification_log where kind = 'approval_needed' and object_id = $1",
        [id],
      );
      expect(told.rows.map((r) => r.person_id)).toEqual([]);
      await client.query('select notify_approvers($1)', [id]);
      const after = await client.query<{ person_id: string }>("select person_id from notification_log where kind = 'approval_needed' and object_id = $1", [id]);
      expect(after.rows.map((r) => r.person_id)).toEqual([second.personId]);

      expect(await queue(second)).toContain(id);
      expect(await queue(users.programme_admin)).toContain(id);
      // A super administrator is a backup too (decision 188).
      expect(await queue(users.super_admin)).toContain(id);
      expect(await queue(users.lead_ra1)).not.toContain(id);

      await actAs(client, users.lead_ra1);
      expect((await expectFailure(client, APPROVE, [id, null, false])).message).toMatch(/^W11/);
      expect((await expectFailure(client, RETURN, [id, 'Please check'])).message).toMatch(/^W11/);

      await actAs(client, second);
      const done = await client.query<{ status: string; reviewer: string }>(APPROVE, [id, null, false]);
      expect(done.rows[0]).toMatchObject({ status: 'applied', reviewer: second.userId });
    });
  });

  it('a programme administrator can step in for the chosen person', async () => {
    await withUsers(client, async (users) => {
      const id = await sendTo(users, users.lead_ra1);
      await actAs(client, users.programme_admin);
      const done = await client.query<{ status: string; reviewer: string }>(RETURN, [id, 'They are away; please add the date']);
      expect(done.rows[0]).toMatchObject({ status: 'returned', reviewer: users.programme_admin.userId });
    });
  });

  it('a super administrator can step in too, without break-glass (decision 188)', async () => {
    await withUsers(client, async (users) => {
      const returned = await sendTo(users, users.lead_ra1);
      await actAs(client, users.super_admin);
      const back = await client.query<{ status: string; reviewer: string }>(RETURN, [returned, 'Please add the date']);
      expect(back.rows[0]).toMatchObject({ status: 'returned', reviewer: users.super_admin.userId });
      const approved = await sendTo(users, users.lead_ra1);
      await actAs(client, users.super_admin);
      const done = await client.query<{ status: string; reviewer: string; break_glass: boolean }>(APPROVE, [approved, null, false]);
      expect(done.rows[0]).toMatchObject({ status: 'applied', reviewer: users.super_admin.userId, break_glass: false });
    });
  });

  it('with no choice, every eligible approver is told and any of them may act, as before', async () => {
    await withUsers(client, async (users) => {
      const second = await secondLead();
      const id = await sendTo(users, null);
      await actAsServer(client);
      await client.query('select notify_approvers($1)', [id]);
      const told = await client.query<{ person_id: string }>("select person_id from notification_log where kind = 'approval_needed' and object_id = $1", [id]);
      expect(told.rows.map((r) => r.person_id)).toEqual(expect.arrayContaining([users.lead_ra1.personId, second.personId, users.programme_admin.personId]));
      expect(await queue(users.lead_ra1)).toContain(id);
      expect(await queue(second)).toContain(id);
    });
  });
});

describe('the choice is fixed once the update is waiting', () => {
  it('a sender cannot choose themselves, nor change the choice once it is sent', async () => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.contributor_ra1, [update(ra1)]);
      expect((await expectFailure(client, 'update submissions set assigned_approver = $1 where submission_id = $2', [users.contributor_ra1.userId, id])).message).toMatch(/^W11/);
      await client.query('update submissions set assigned_approver = $1 where submission_id = $2', [users.lead_ra1.userId, id]);
      await passGate(client, id, users.contributor_ra1);
      await actAs(client, users.contributor_ra1);
      // Once it is waiting, the sender may only withdraw it: moving it to someone else is refused.
      const moved = await expectFailure(client, 'update submissions set assigned_approver = $1 where submission_id = $2', [users.programme_admin.userId, id]);
      expect(moved.message).toMatch(/row-level security|^W11/);
      await actAsServer(client);
      const still = await client.query<{ assigned_approver: string }>('select assigned_approver from submissions where submission_id = $1', [id]);
      expect(still.rows[0]!.assigned_approver).toBe(users.lead_ra1.userId);
    });
  });
});
