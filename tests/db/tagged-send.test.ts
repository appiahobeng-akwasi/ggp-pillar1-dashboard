// Emails to people named on something (decision 171): each notice is emailed once, one email per
// person, and a call can be kept small (the one started after a form takes a few people's newest
// notices; the hourly tick takes the rest).
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import type { Email, Mailer } from '../../src/lib/email/mailer';
import { deliverTaggedEmails } from '../../src/lib/notices/tagged-send';
import { closePool } from '../../src/lib/server-db';

let client: pg.Client;
const people: string[] = [];

beforeAll(async () => {
  client = await connect(databaseUrl());
  // The emails link to the dashboard; CI's database job has no app address of its own.
  process.env['APP_BASE_URL'] ??= 'https://dashboard.example.test';
});

afterAll(async () => {
  await client.query("delete from notification_log where person_id = any ($1)", [people]);
  await client.query('delete from app_users where person_id = any ($1)', [people]);
  await client.query('delete from people where person_id = any ($1)', [people]);
  await client?.end();
  await closePool();
});

/** A person with an active account and one notice waiting, sent `minutesAgo`. */
async function namedPerson(label: string, minutesAgo = 0): Promise<string> {
  const email = `tagged-${label}-${Date.now()}@test.invalid`;
  const { rows } = await client.query<{ person_id: string }>("insert into people (full_name, email) values ($1, $2) returning person_id", [`Tagged ${label}`, email]);
  const personId = rows[0]!.person_id;
  people.push(personId);
  await client.query("insert into app_users (auth_user_id, person_id, email, app_role) values (gen_random_uuid(), $1, $2, 'reform_lead')", [personId, email]);
  await client.query(
    `insert into notification_log (kind, person_id, channel, object_type, object_id, status, sent_at)
     values ('approval_needed', $1, 'in_app', 'submission', gen_random_uuid()::text, 'queued', now() - make_interval(mins => $2))`,
    [personId, minutesAgo],
  );
  return email;
}

function recorder(): Mailer & { sent: Email[] } {
  const mailer = {
    sent: [] as Email[],
    async send(email: Email) {
      mailer.sent.push(email);
      return `msg-${mailer.sent.length}`;
    },
  };
  return mailer;
}

describe('emails to people named on something', () => {
  it('sends each notice once, a few people at a time after a form, the rest on the tick', async () => {
    const a = await namedPerson('a');
    const b = await namedPerson('b');
    const old = await namedPerson('old', 60);
    const mine = (m: { sent: Email[] }) => m.sent.map((e) => e.to).filter((to) => [a, b, old].includes(to));

    // After a form: newest notices only (the one from an hour ago waits), at most one person here.
    const first = recorder();
    expect((await deliverTaggedEmails(first, { maxPeople: 1, recentMinutes: 10 })).failed).toBe(0);
    expect(first.sent.length).toBeLessThanOrEqual(1);

    // The tick: everyone left, including the older notice.
    const tick = recorder();
    expect((await deliverTaggedEmails(tick)).failed).toBe(0);
    expect([...mine(first), ...mine(tick)].sort()).toEqual([a, b, old].sort());

    // Nothing is sent twice.
    const again = recorder();
    await deliverTaggedEmails(again);
    expect(mine(again)).toEqual([]);
  });
});
