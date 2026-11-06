// Job schedules (decision 119, migration 0030): only administrators read and change them, only
// through set_job_schedule(), pausing and stopping need a reason, each job offers only sensible
// frequencies, and every change is in the audit log.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, count, expectFailure, withUsers } from './harness';

let client: pg.Client;
beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client.end();
});

const SET = 'select * from set_job_schedule($1, $2, $3, $4, $5, $6, $7)';

describe('job schedules (decision 119)', () => {
  it('starts with the times the jobs ran at before', async () => {
    await actAsServer(client);
    const { rows } = await client.query('select job, frequency, hour, weekday, state from job_schedules order by job');
    expect(rows).toEqual([
      { job: 'daily', frequency: 'daily', hour: 7, weekday: null, state: 'active' },
      { job: 'month_end', frequency: 'monthly', hour: 1, weekday: null, state: 'active' },
      { job: 'nightly', frequency: 'daily', hour: 2, weekday: null, state: 'active' },
      { job: 'weekly', frequency: 'weekly', hour: 7, weekday: 1, state: 'active' },
    ]);
  });

  it('an admin reschedules, pauses, stops and resumes a job; each change is audited', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      const before = await count(client, "select 1 from audit_log where table_name = 'job_schedules' and record_id = 'nightly'");
      await actAs(client, users.programme_admin);

      const rescheduled = (await client.query(SET, ['nightly', 'schedule', 'every_6h', 3, null, null, null])).rows[0];
      expect(rescheduled).toMatchObject({ frequency: 'every_6h', hour: 3, weekday: null, state: 'active', updated_by: users.programme_admin.userId });

      const paused = (await client.query(SET, ['nightly', 'pause', null, null, null, 72, 'Server move this week'])).rows[0];
      expect(paused.state).toBe('paused');
      expect(paused.reason).toBe('Server move this week');
      const hours = (new Date(paused.paused_until).getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeGreaterThan(71.9);
      expect(hours).toBeLessThan(72.1);

      const stopped = (await client.query(SET, ['nightly', 'stop', null, null, null, null, 'Replaced by the new process'])).rows[0];
      expect(stopped).toMatchObject({ state: 'stopped', paused_until: null, reason: 'Replaced by the new process' });

      const resumed = (await client.query(SET, ['nightly', 'resume', null, null, null, null, null])).rows[0];
      expect(resumed).toMatchObject({ state: 'active', paused_until: null, reason: null });

      const weekly = (await client.query(SET, ['weekly', 'schedule', 'fortnightly', 8, 3, null, null])).rows[0];
      expect(weekly).toMatchObject({ frequency: 'fortnightly', hour: 8, weekday: 3 });

      await actAsServer(client);
      expect(await count(client, "select 1 from audit_log where table_name = 'job_schedules' and record_id = 'nightly'")).toBe(before + 4);
      const [last] = (await client.query("select actor_user_id, after ->> 'state' as state from audit_log where table_name = 'job_schedules' and record_id = 'nightly' order by audit_id desc limit 1")).rows;
      expect(last).toEqual({ actor_user_id: users.programme_admin.userId, state: 'active' });
    });
  });

  it('refuses a pause or stop without a reason, other pause lengths, and frequencies a job does not offer', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.programme_admin);
      await expectFailure(client, `select set_job_schedule('daily', 'pause', null, null, null, 24, ' ')`);
      await expectFailure(client, `select set_job_schedule('daily', 'stop', null, null, null, null, null)`);
      await expectFailure(client, `select set_job_schedule('daily', 'pause', null, null, null, 48, 'Two days')`);
      await expectFailure(client, `select set_job_schedule('daily', 'schedule', 'every_6h', 7, null, null, null)`);
      await expectFailure(client, `select set_job_schedule('month_end', 'schedule', 'weekly', 1, 1, null, null)`);
      await expectFailure(client, `select set_job_schedule('nightly', 'schedule', 'daily', 24, null, null, null)`);
      await expectFailure(client, `select set_job_schedule('nope', 'resume')`);
    });
  });

  it('only administrators read or change schedules, and nobody writes the table directly', async () => {
    await withUsers(client, async (users) => {
      for (const who of [users.lead_ra1, users.contributor_ra1, users.viewer, users.counterpart_ra1]) {
        await actAs(client, who);
        expect(await count(client, 'select 1 from job_schedules')).toBe(0);
        await expectFailure(client, `select set_job_schedule('daily', 'stop', null, null, null, null, 'Not allowed')`);
      }
      await actAs(client, users.programme_admin);
      expect(await count(client, 'select 1 from job_schedules')).toBe(4);
      // A direct update changes nothing (no update policy); an insert is refused.
      expect((await client.query("update job_schedules set state = 'stopped', reason = 'direct' where job = 'daily'")).rowCount).toBe(0);
      expect((await client.query("select state from job_schedules where job = 'daily'")).rows[0].state).toBe('active');
      await expectFailure(client, "insert into job_schedules (job, frequency, hour) values ('daily', 'daily', 3)");
    });
  });
});
