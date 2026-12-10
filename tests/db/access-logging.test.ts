// Access logging and tamper protection (migration 0054, decisions 215 and 216).
// Proves RLS per role (including MFA aal2 enforcement for admins), write restrictions on
// access_events and log_access_event, constraints, and tamper protection triggers on both
// audit_log and access_events. Every test runs inside a rolled-back transaction.
import { createHash, randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, count, expectFailure, FIXTURE_USERS, type UserKey, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

const ADMINS: UserKey[] = ['super_admin', 'programme_admin', 'programme_admin_2'];
const NON_ADMINS: UserKey[] = (Object.keys(FIXTURE_USERS) as UserKey[]).filter((k) => !ADMINS.includes(k));
const EVERYONE = Object.keys(FIXTURE_USERS) as UserKey[];
const SAMPLE_HASH = createHash('sha256').update('unlisted@example.org', 'utf8').digest('hex');

async function logSampleEvents(userId: string): Promise<number[]> {
  await actAsServer(client);
  const first = await client.query<{ id: string }>(
    `select log_access_event('sign_in', $1, null, null, null, '{}'::jsonb, '41.243.12.0/24', 'Chrome 131 / Android') as id`,
    [userId],
  );
  const second = await client.query<{ id: string }>(
    `select log_access_event('sign_in_refused', null, $1, null, null, '{"stage":"request"}'::jsonb, '41.243.12.0/24', 'Safari 18 / iOS') as id`,
    [SAMPLE_HASH],
  );
  return [Number(first.rows[0]!.id), Number(second.rows[0]!.id)];
}

describe('access_events row-level security (decision 215)', () => {
  it('admins with aal2 read access_events; admins without aal2 and every other role read nothing', async () => {
    await withUsers(client, async (users) => {
      const ids = await logSampleEvents(users.contributor_ra1.userId);
      const total = await count(client, 'select 1 from access_events where event_id = any ($1::bigint[])', [ids]);
      expect(total).toBe(2);

      for (const key of ADMINS) {
        await actAs(client, users[key], { aal: 'aal2' });
        expect(await count(client, 'select 1 from access_events where event_id = any ($1::bigint[])', [ids]), `${key} aal2`).toBe(2);

        await actAs(client, users[key], { aal: 'aal1' });
        expect(await count(client, 'select 1 from access_events where event_id = any ($1::bigint[])', [ids]), `${key} aal1`).toBe(0);
      }

      for (const key of NON_ADMINS) {
        await actAs(client, users[key]);
        expect(await count(client, 'select 1 from access_events'), key).toBe(0);
      }

      // A signed-in stranger with no account reads nothing.
      await actAs(client, randomUUID());
      expect(await count(client, 'select 1 from access_events')).toBe(0);
    });
  });

  it.each(EVERYONE)('%s cannot insert, update or delete access_events directly', async (key) => {
    await withUsers(client, async (users) => {
      const ids = await logSampleEvents(users.contributor_ra1.userId);
      await actAs(client, users[key]);

      const ins = await expectFailure(client, "insert into access_events (event_type) values ('sign_in')");
      expect(ins.code, `${key} insert`).toBe('42501');

      const upd = await expectFailure(client, "update access_events set event_type = 'sign_out' where event_id = $1", [ids[0]]);
      expect(upd.code, `${key} update`).toBe('42501');

      const del = await expectFailure(client, 'delete from access_events where event_id = $1', [ids[0]]);
      expect(del.code, `${key} delete`).toBe('42501');

      // Even if a signed-in user sets app.retention_purge = 'on', RLS still permits no deletes.
      await client.query("select set_config('app.retention_purge', 'on', true)");
      const afterPurgeFlag = await client.query('delete from access_events where event_id = $1', [ids[0]]);
      expect(afterPurgeFlag.rowCount, `${key} delete with flag`).toBe(0);

      await actAsServer(client);
      expect(await count(client, 'select 1 from access_events where event_id = any ($1::bigint[])', [ids])).toBe(2);
    });
  });

  it('log_access_event cannot be called by public, anon or any signed-in user', async () => {
    await withUsers(client, async (users) => {
      for (const key of ['super_admin', 'programme_admin', 'contributor_ra1', 'counterpart_ra1'] as const) {
        await actAs(client, users[key]);
        const err = await expectFailure(client, "select log_access_event('sign_in', $1)", [users[key].userId]);
        expect(err.code, key).toBe('42501');
      }

      await client.query('reset role');
      await client.query('set local role anon');
      const anonErr = await expectFailure(client, "select log_access_event('sign_in')");
      expect(anonErr.code).toBe('42501');

      // PUBLIC itself has no execute privilege on log_access_event.
      await actAsServer(client);
      const { rows } = await client.query<{ pub: boolean }>(
        "select has_function_privilege('public', 'log_access_event(text, uuid, text, text, text, jsonb, text, text)', 'execute') as pub",
      );
      expect(rows[0]!.pub).toBe(false);
    });
  });

  it('validates event_type, email_hash format and user_agent length cap', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      // Rejects unknown event type.
      const badType = await expectFailure(client, "select log_access_event('page_view')");
      expect(badType.code).toBe('23514');

      // Rejects raw email in email_hash (must be 64-char lowercase hex).
      const rawEmail = await expectFailure(client, "select log_access_event('sign_in_refused', null, 'person@example.org')");
      expect(rawEmail.code).toBe('23514');

      // Long user_agent is truncated to 60 characters by log_access_event, and direct inserts over 60 fail.
      const { rows } = await client.query<{ id: string }>(
        "select log_access_event('sign_in', $1, null, null, null, '{}'::jsonb, null, repeat('a', 90)) as id",
        [users.contributor_ra1.userId],
      );
      const stored = await client.query<{ ua: string }>('select user_agent as ua from access_events where event_id = $1', [rows[0]!.id]);
      expect(stored.rows[0]!.ua.length).toBe(60);

      const directLong = await expectFailure(client, "insert into access_events (event_type, user_agent) values ('sign_in', repeat('b', 61))");
      expect(directLong.code).toBe('23514');
    });
  });
});

describe('tamper protection on audit_log and access_events (decision 216)', () => {
  it('refuses update, delete and truncate on audit_log even as server or with retention_purge on', async () => {
    await withUsers(client, async (users) => {
      // Trigger an audit row by updating a user.
      await actAsServer(client);
      await client.query('update app_users set last_sign_in_at = now() where user_id = $1', [users.contributor_ra1.userId]);
      const auditCount = await count(client, 'select 1 from audit_log');
      expect(auditCount).toBeGreaterThan(0);

      const upd = await expectFailure(client, "update audit_log set action = 'delete'");
      expect(upd.message).toMatch(/^L01/);
      const del = await expectFailure(client, 'delete from audit_log');
      expect(del.message).toMatch(/^L01/);
      const trunc = await expectFailure(client, 'truncate audit_log');
      expect(trunc.message).toMatch(/^L01/);

      // Even with app.retention_purge = 'on', audit_log can never be modified or deleted.
      await client.query("select set_config('app.retention_purge', 'on', true)");
      const delWithFlag = await expectFailure(client, 'delete from audit_log');
      expect(delWithFlag.message).toMatch(/^L01/);
      const updWithFlag = await expectFailure(client, "update audit_log set action = 'delete'");
      expect(updWithFlag.message).toMatch(/^L01/);
    });
  });

  it('refuses update, delete and truncate on access_events, except delete under app.retention_purge = on', async () => {
    await withUsers(client, async (users) => {
      const ids = await logSampleEvents(users.contributor_ra1.userId);
      await actAsServer(client);

      const upd = await expectFailure(client, "update access_events set event_type = 'sign_out' where event_id = $1", [ids[0]]);
      expect(upd.message).toMatch(/^L01/);
      const del = await expectFailure(client, 'delete from access_events where event_id = $1', [ids[0]]);
      expect(del.message).toMatch(/^L01/);
      const trunc = await expectFailure(client, 'truncate access_events');
      expect(trunc.message).toMatch(/^L01/);

      // Inside a retention purge transaction: DELETE succeeds on access_events, UPDATE and TRUNCATE still fail.
      await client.query("select set_config('app.retention_purge', 'on', true)");
      const updWithFlag = await expectFailure(client, "update access_events set event_type = 'sign_out' where event_id = $1", [ids[0]]);
      expect(updWithFlag.message).toMatch(/^L01/);
      const truncWithFlag = await expectFailure(client, 'truncate access_events');
      expect(truncWithFlag.message).toMatch(/^L01/);

      const purged = await client.query('delete from access_events where event_id = $1', [ids[0]]);
      expect(purged.rowCount).toBe(1);
      expect(await count(client, 'select 1 from access_events where event_id = any ($1::bigint[])', [ids])).toBe(1);

      // Turning the setting back off restores delete protection.
      await client.query("select set_config('app.retention_purge', '', true)");
      const delAfter = await expectFailure(client, 'delete from access_events where event_id = $1', [ids[1]]);
      expect(delAfter.message).toMatch(/^L01/);
    });
  });
});
