// "Waiting for approval" says who it is waiting for (decision 189): the person it was sent to, or
// everyone who may approve it, never the sender; and it says so when nobody may.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { loadWaitingFor } from '../../src/lib/waiting-for';
import { actAs, actAsServer, passGate, submitDraft, withUsers, type PayloadRow, type TestUser } from './harness';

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
const nameOf = async (who: TestUser) => {
  await actAsServer(client);
  return (await client.query<{ full_name: string }>('select full_name from people where person_id = $1', [who.personId])).rows[0]!.full_name;
};

describe('who an update is waiting for', () => {
  it('names everyone who may approve it, administrators included, and never the sender', async () => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.contributor_ra1, [update(ra1)]);
      await passGate(client, id, users.contributor_ra1);
      const expected = await Promise.all([users.lead_ra1, users.programme_admin, users.super_admin].map(nameOf));
      const sender = await nameOf(users.contributor_ra1);
      await actAs(client, users.contributor_ra1);
      const waiting = (await loadWaitingFor(client, [id])).get(id)!;
      expect(waiting.chosen).toBe(false);
      for (const name of expected) expect(waiting.names).toContain(name);
      expect(waiting.names).not.toContain(sender);
      expect(waiting.names).not.toContain(await nameOf(users.lead_ra2));
    });
  });

  it('names only the person it was sent to', async () => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.contributor_ra1, [update(ra1)]);
      await client.query('update submissions set assigned_approver = $1 where submission_id = $2', [users.lead_ra1.userId, id]);
      await passGate(client, id, users.contributor_ra1);
      const lead = await nameOf(users.lead_ra1);
      await actAs(client, users.contributor_ra1);
      expect((await loadWaitingFor(client, [id])).get(id)).toEqual({ chosen: true, names: [lead] });
    });
  });

  it('never names the person a bulk row was reported for, who may not approve it', async () => {
    await withUsers(client, async (users) => {
      const row = { ...update(ra1), on_behalf_of_person_id: users.lead_ra1.personId } as PayloadRow;
      const id = await submitDraft(client, users.programme_admin, [row]);
      await passGate(client, id, users.programme_admin);
      const lead = await nameOf(users.lead_ra1);
      await actAs(client, users.programme_admin);
      const waiting = (await loadWaitingFor(client, [id])).get(id)!;
      expect(waiting.names).not.toContain(lead);
      expect(waiting.names).toContain(await nameOf(users.programme_admin_2));
    });
  });

  it('says nothing about updates that are not waiting', async () => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.contributor_ra1, [update(ra1)]);
      await actAs(client, users.contributor_ra1);
      expect((await loadWaitingFor(client, [id])).has(id)).toBe(false);
    });
  });
});
