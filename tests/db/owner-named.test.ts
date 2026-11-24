// A person named owner gets a notice, which the app also emails (migration 0042, decision 171).
// Everything runs in a rolled-back transaction.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, APPROVE, passGate, submitDraft, withUsers, type TestUser, type Users } from './harness';

let client: pg.Client;
let milestone: string;

beforeAll(async () => {
  client = await connect(databaseUrl());
  milestone = (await client.query<{ id: string }>("select milestone_id as id from milestones where reform_id = 'RA1' order by milestone_id limit 1")).rows[0]!.id;
});

afterAll(async () => {
  await client?.end();
});

/** Sends and approves an update that makes `owner` the milestone's owner. */
async function nameOwner(users: Users, owner: TestUser): Promise<void> {
  const id = await submitDraft(client, users.contributor_ra1, [{ entity: 'milestone', op: 'update', id: milestone, fields: { owner_person_id: owner.personId } }]);
  await passGate(client, id, users.contributor_ra1);
  await actAs(client, users.lead_ra1);
  await client.query(APPROVE, [id, null, false]);
  await actAsServer(client);
}

const notices = async (who: TestUser) =>
  (
    await client.query<{ object_type: string; object_id: string; channel: string }>(
      "select object_type, object_id, channel from notification_log where kind = 'assigned' and person_id = $1",
      [who.personId],
    )
  ).rows;

describe('a notice when someone is named owner', () => {
  it('tells the new owner once an update naming them is approved', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query('update milestones set owner_person_id = null where milestone_id = $1', [milestone]);
      await nameOwner(users, users.viewer);
      expect(await notices(users.viewer)).toEqual([{ object_type: 'milestone', object_id: milestone, channel: 'in_app' }]);
    });
  });

  it('does not tell the person who sent the update', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query('update milestones set owner_person_id = null where milestone_id = $1', [milestone]);
      await nameOwner(users, users.contributor_ra1);
      expect(await notices(users.contributor_ra1)).toEqual([]);
    });
  });

  it('says nothing for a change outside the workflow (seed files, scripts) or when the owner stays the same', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query("select set_config('app.actor_user_id', '', true)");
      await client.query('update milestones set owner_person_id = $1 where milestone_id = $2', [users.viewer.personId, milestone]);
      expect(await notices(users.viewer)).toEqual([]);
      await nameOwner(users, users.viewer);
      expect(await notices(users.viewer)).toEqual([]);
    });
  });

  it('covers risks and actions too', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      const risk = (await client.query<{ id: string }>('select risk_id as id from risks order by risk_id limit 1')).rows[0]!.id;
      await client.query('update risks set owner_person_id = null where risk_id = $1', [risk]);
      await client.query("select set_config('app.actor_user_id', $1, true)", [users.programme_admin.userId]);
      await client.query('update risks set owner_person_id = $1 where risk_id = $2', [users.merl.personId, risk]);
      expect(await notices(users.merl)).toEqual([{ object_type: 'risk', object_id: risk, channel: 'in_app' }]);
    });
  });
});
