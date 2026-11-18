// Shared lists are open to anyone signed in (migration 0037, decision 150). The four policies
// asked `me() is not null`. For a row, Postgres says "is not null" only when every column has
// a value, so a person whose account had no invited date or no last sign-in yet saw no lists,
// no stage names, no rule sets and no item types. Now they ask whether there is an account.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, count, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

const TABLES = ['lookup_values', 'pathway_stages', 'dq_rulesets', 'submission_entities'] as const;

async function visible(): Promise<Record<string, number>> {
  const seen: Record<string, number> = {};
  for (const table of TABLES) seen[table] = await count(client, `select 1 from ${table}`);
  return seen;
}

describe('anyone signed in reads the shared lists (decision 150)', () => {
  it('a person whose account has no invited date and no sign-in date yet still reads all four', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query('update app_users set invited_at = null, last_sign_in_at = null where user_id = $1', [users.viewer.userId]);
      const everything = await visible();
      for (const table of TABLES) expect(everything[table], `${table} has rows to read`).toBeGreaterThan(0);

      await actAs(client, users.viewer);
      expect(await visible()).toEqual(everything);
    });
  });

  it('a counterpart with the same gaps reads them too', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query('update app_users set invited_at = null, last_sign_in_at = null where user_id = $1', [users.counterpart_ra1.userId]);
      const everything = await visible();

      await actAs(client, users.counterpart_ra1);
      expect(await visible()).toEqual(everything);
    });
  });

  it('a signed-in identity with no account still reads none of them', async () => {
    await withUsers(client, async () => {
      await actAs(client, randomUUID());
      expect(await visible()).toEqual(Object.fromEntries(TABLES.map((table) => [table, 0])));
    });
  });

  it('a deactivated account reads none of them', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query('update app_users set is_active = false where user_id = $1', [users.viewer.userId]);

      await actAs(client, users.viewer);
      expect(await visible()).toEqual(Object.fromEntries(TABLES.map((table) => [table, 0])));
    });
  });
});
