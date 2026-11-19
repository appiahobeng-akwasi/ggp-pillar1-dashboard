// Sign-in support in the database (migration 0007 and the Supabase sign-in hook).
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, APPROVE, count, expectFailure, propose, withUsers } from './harness';

let client: pg.Client;
let ra1Milestone: string;

beforeAll(async () => {
  client = await connect(databaseUrl());
  const { rows } = await client.query<{ id: string }>("select milestone_id as id from milestones where reform_id = 'RA1' order by milestone_id limit 1");
  ra1Milestone = rows[0]!.id;
});

afterAll(async () => {
  await client?.end();
});

describe('MFA enforced by the database (decision 17)', () => {
  it.each(['super_admin', 'programme_admin'] as const)('%s is nobody until the session has passed MFA', async (key) => {
    await withUsers(client, async (users) => {
      await actAs(client, users[key], { aal: 'aal1' });
      expect(await count(client, 'select * from reforms')).toBe(0);
      expect(await count(client, 'select * from audit_log')).toBe(0);
      const { rows } = await client.query<{ user_id: string | null }>('select (me()).user_id');
      expect(rows[0]!.user_id).toBeNull();
      await actAs(client, users[key], { aal: 'aal2' });
      expect(await count(client, 'select * from reforms')).toBe(3);
    });
  });

  it('an admin without MFA cannot approve', async () => {
    await withUsers(client, async (users) => {
      const id = await propose(client, users.contributor_ra1, [{ entity: 'milestone', op: 'update', id: ra1Milestone, fields: {} }]);
      await actAs(client, users.programme_admin, { aal: 'aal1' });
      expect((await expectFailure(client, APPROVE, [id, null, false])).message).toMatch(/^W05/);
    });
  });

  it.each(['lead_ra1', 'contributor_ra1', 'merl', 'viewer'] as const)('%s does not need MFA', async (key) => {
    await withUsers(client, async (users) => {
      await actAs(client, users[key], { aal: 'aal1' });
      expect(await count(client, 'select * from reforms')).toBe(3);
    });
  });
});

describe('set_my_language() (decision 16)', () => {
  it('changes only the caller\'s own language', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.counterpart_ra1);
      await client.query("select set_my_language('fr')");
      await actAsServer(client);
      const { rows } = await client.query<{ person_id: string; preferred_language: string }>(
        'select person_id, preferred_language from people where person_id = any ($1)',
        [Object.values(users).map((u) => u.personId)],
      );
      for (const row of rows) {
        expect(row.preferred_language, row.person_id).toBe(row.person_id === users.counterpart_ra1.personId ? 'fr' : 'en');
      }
    });
  });

  it('accepts only en or fr', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.viewer);
      expect((await expectFailure(client, "select set_my_language('de')")).message).toMatch(/^W07/);
    });
  });

  it('refuses a stranger', async () => {
    await withUsers(client, async () => {
      await actAs(client, randomUUID());
      expect((await expectFailure(client, "select set_my_language('fr')")).message).toMatch(/^W05/);
    });
  });

  it('is still the only way to change people: a direct update changes nothing', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.lead_ra1);
      const result = await client.query("update people set preferred_language = 'fr' where person_id = $1", [users.lead_ra1.personId]);
      expect(result.rowCount).toBe(0);
    });
  });
});

describe('link_auth_user()', () => {
  async function addUnlinked(email: string, active = true): Promise<void> {
    const person = await client.query<{ person_id: string }>('insert into people (full_name, email) values ($1, $2) returning person_id', ['New user (test)', email]);
    await client.query("insert into app_users (person_id, email, app_role, is_active) values ($1, $2, 'contributor', $3)", [person.rows[0]!.person_id, email, active]);
  }

  it('links a listed email on first sign-in, whatever its case, and records the sign-in', async () => {
    await withUsers(client, async () => {
      await addUnlinked('new.user@test.invalid');
      const authId = randomUUID();
      const { rows } = await client.query<{ user_id: string | null }>('select link_auth_user($1, $2) as user_id', ['New.User@Test.Invalid', authId]);
      expect(rows[0]!.user_id).not.toBeNull();
      const linked = await client.query<{ auth_user_id: string; signed_in: boolean }>(
        "select auth_user_id, last_sign_in_at > now() - interval '1 minute' as signed_in from app_users where email = 'new.user@test.invalid'",
      );
      expect(linked.rows[0]).toEqual({ auth_user_id: authId, signed_in: true });
      const again = await client.query<{ user_id: string | null }>('select link_auth_user($1, $2) as user_id', ['new.user@test.invalid', authId]);
      expect(again.rows[0]!.user_id).toBe(rows[0]!.user_id);
    });
  });

  it('refuses an unlisted email, an inactive account, and a second identity for the same email', async () => {
    await withUsers(client, async (users) => {
      await addUnlinked('inactive.user@test.invalid', false);
      const link = async (email: string) =>
        (await client.query<{ user_id: string | null }>('select link_auth_user($1, $2) as user_id', [email, randomUUID()])).rows[0]!.user_id;
      expect(await link('nobody@test.invalid')).toBeNull();
      expect(await link('inactive.user@test.invalid')).toBeNull();
      expect(await link(`${users.lead_ra1.key}@test.invalid`)).toBeNull();
    });
  });

  it('cannot be called by signed-in users', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.programme_admin);
      const error = await expectFailure(client, 'select link_auth_user($1, $2)', ['x@test.invalid', randomUUID()]);
      expect(error.code).toBe('42501');
    });
  });
});

describe('an invitation lapses if it is not used (decision 157, migration 0040)', () => {
  const allowed = async (email: string) => (await client.query<{ ok: boolean }>('select is_allowed_email($1) as ok', [email])).rows[0]!.ok;
  const link = async (email: string) =>
    (await client.query<{ user_id: string | null }>('select link_auth_user($1, $2) as user_id', [email, randomUUID()])).rows[0]!.user_id;
  /** A new account whose invitation ends `hours` from now (in the past when negative; no limit when null). */
  async function invite(email: string, hours: number | null): Promise<string> {
    const person = await client.query<{ person_id: string }>('insert into people (full_name, email) values ($1, $2) returning person_id', ['Invited (test)', email]);
    const account = await client.query<{ user_id: string }>(
      "insert into app_users (person_id, email, app_role, invited_at, invite_expires_at) values ($1, $2, 'contributor', now(), now() + make_interval(hours => $3::int)) returning user_id",
      [person.rows[0]!.person_id, email, hours],
    );
    return account.rows[0]!.user_id;
  }

  it('within the time the person may ask for a link and sign in; afterwards the address counts as not registered', async () => {
    await withUsers(client, async () => {
      await invite('fresh@test.invalid', 48);
      await invite('late@test.invalid', -1);
      expect(await allowed('fresh@test.invalid')).toBe(true);
      expect(await allowed('LATE@test.invalid')).toBe(false);
      expect(await link('late@test.invalid')).toBeNull();
      expect(await link('fresh@test.invalid')).not.toBeNull();
    });
  });

  it('never lapses once the person has signed in, nor for an account with no date', async () => {
    await withUsers(client, async () => {
      const userId = await invite('signed@test.invalid', 48);
      expect(await link('signed@test.invalid')).toBe(userId);
      await client.query("update app_users set invite_expires_at = now() - interval '30 days' where user_id = $1", [userId]);
      expect(await allowed('signed@test.invalid')).toBe(true);
      await invite('no.date@test.invalid', null);
      expect(await allowed('no.date@test.invalid')).toBe(true);
      expect(await link('no.date@test.invalid')).not.toBeNull();
    });
  });

  it('an administrator sends it again and the person may sign in; nobody else can', async () => {
    await withUsers(client, async (users) => {
      const userId = await invite('again@test.invalid', -1);
      for (const key of ['lead_ra1', 'contributor_ra1', 'merl', 'viewer', 'counterpart_ra1'] as const) {
        await actAs(client, users[key]);
        const tried = await client.query("update app_users set invite_expires_at = now() + interval '48 hours' where user_id = $1", [userId]);
        expect(tried.rowCount, key).toBe(0);
      }
      await actAsServer(client);
      expect(await allowed('again@test.invalid')).toBe(false);
      await actAs(client, users.programme_admin);
      const renewed = await client.query("update app_users set invited_at = now(), invite_expires_at = now() + interval '48 hours' where user_id = $1", [userId]);
      expect(renewed.rowCount).toBe(1);
      await actAsServer(client);
      expect(await allowed('again@test.invalid')).toBe(true);
      const audit = await client.query<{ actor_user_id: string }>(
        "select actor_user_id from audit_log where table_name = 'app_users' and record_id = $1 and action = 'update' order by at desc limit 1",
        [userId],
      );
      expect(audit.rows[0]!.actor_user_id).toBe(users.programme_admin.userId);
    });
  });

  it('a turned-off account stays refused whatever its invitation says', async () => {
    await withUsers(client, async () => {
      const userId = await invite('off@test.invalid', 48);
      await client.query('update app_users set is_active = false where user_id = $1', [userId]);
      expect(await allowed('off@test.invalid')).toBe(false);
      expect(await link('off@test.invalid')).toBeNull();
    });
  });
});

const { rows: hookRows } = await (async () => {
  const probe = await connect(databaseUrl());
  try {
    return await probe.query("select 1 from pg_proc where proname = 'hook_before_user_created'");
  } finally {
    await probe.end();
  }
})();

describe.runIf(hookRows.length > 0)('Supabase sign-in hook (local Supabase only)', () => {
  it('lets a listed email get a sign-in identity and refuses any other', async () => {
    await withUsers(client, async (users) => {
      const hook = async (email: string) =>
        (await client.query<{ result: Record<string, unknown> }>('select hook_before_user_created($1) as result', [
          JSON.stringify({ user: { email } }),
        ])).rows[0]!.result;
      expect(await hook(`${users.viewer.key}@test.invalid`)).toEqual({});
      expect(await hook('stranger@test.invalid')).toMatchObject({ error: { http_code: 403 } });
    });
  });

  it('refuses an email whose invitation has lapsed (decision 157)', async () => {
    await withUsers(client, async () => {
      const person = await client.query<{ person_id: string }>("insert into people (full_name, email) values ('Lapsed (test)', 'lapsed.hook@test.invalid') returning person_id");
      await client.query(
        "insert into app_users (person_id, email, app_role, invited_at, invite_expires_at) values ($1, 'lapsed.hook@test.invalid', 'contributor', now() - interval '3 days', now() - interval '1 day')",
        [person.rows[0]!.person_id],
      );
      const { rows } = await client.query<{ result: Record<string, unknown> }>('select hook_before_user_created($1) as result', [
        JSON.stringify({ user: { email: 'lapsed.hook@test.invalid' } }),
      ]);
      expect(rows[0]!.result).toMatchObject({ error: { http_code: 403 } });
    });
  });
});
