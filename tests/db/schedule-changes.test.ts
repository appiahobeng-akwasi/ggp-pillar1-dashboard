// Planned dates under control (decision 107, migration 0025): the baseline never moves, every
// approved date change is recorded with its reason and approver, and who may read the record.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, APPROVE, count, expectFailure, propose, withUsers } from './harness';

let client: pg.Client;
let ra1Milestone: string;

beforeAll(async () => {
  client = await connect(databaseUrl());
  ra1Milestone = (await client.query<{ id: string }>("select milestone_id as id from milestones where reform_id = 'RA1' and planned_date is not null order by milestone_id limit 1")).rows[0]!.id;
});
afterAll(async () => {
  await client.end();
});

describe('baseline and date changes (decision 107)', () => {
  it('every item starts with its planned date as the baseline', async () => {
    expect(await count(client, 'select 1 from milestones where planned_date is not null and baseline_date is distinct from planned_date')).toBe(0);
    expect(await count(client, 'select 1 from activities where due_date is not null and baseline_date is distinct from due_date')).toBe(0);
  });

  it('an approved new date keeps the baseline and records the change, its reason and its approver', async () => {
    await withUsers(client, async (users) => {
      const before = (await client.query<{ planned: string; baseline: string }>('select planned_date::text as planned, baseline_date::text as baseline from milestones where milestone_id = $1', [ra1Milestone])).rows[0]!;
      const id = await propose(client, users.contributor_ra1, [
        { entity: 'milestone', op: 'update', id: ra1Milestone, fields: { planned_date: '2027-03-31', date_change_reason: 'Ministry asked for a second consultation round.', date_change_impact: 'Validation moves to Q2.' } },
      ]);
      await actAs(client, users.lead_ra1);
      await client.query(APPROVE, [id, null, false]);
      await actAsServer(client);

      const after = (await client.query<{ planned: string; baseline: string }>('select planned_date::text as planned, baseline_date::text as baseline from milestones where milestone_id = $1', [ra1Milestone])).rows[0]!;
      expect(after).toEqual({ planned: '2027-03-31', baseline: before.baseline });

      const change = (await client.query('select from_date::text, to_date::text, reason, impact, submission_id, changed_by, approved_by from v_schedule_changes where object_id = $1 order by change_id desc limit 1', [ra1Milestone])).rows[0];
      expect(change).toEqual({
        from_date: before.planned,
        to_date: '2027-03-31',
        reason: 'Ministry asked for a second consultation round.',
        impact: 'Validation moves to Q2.',
        submission_id: id,
        changed_by: users.contributor_ra1.userId,
        approved_by: users.lead_ra1.userId,
      });
    });
  });

  it('staff read every change, a counterpart only their own reform; nobody writes the record directly', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query("insert into schedule_changes (object_type, object_id, reform_id, from_date, to_date, reason) values ('milestone', 'MS-901', 'RA1', '2026-10-01', '2026-11-01', 'test'), ('milestone', 'MS-902', 'RA2', '2026-10-01', '2026-11-01', 'test')");
      await actAs(client, users.viewer);
      expect(await count(client, "select 1 from schedule_changes where object_id in ('MS-901', 'MS-902')")).toBe(2);
      await actAs(client, users.counterpart_ra1);
      expect(await count(client, "select 1 from schedule_changes where object_id in ('MS-901', 'MS-902')")).toBe(1);
      for (const who of [users.contributor_ra1, users.lead_ra1, users.programme_admin]) {
        await actAs(client, who);
        await expectFailure(client, "insert into schedule_changes (object_type, object_id, to_date) values ('milestone', 'MS-903', '2027-01-01')");
      }
    });
  });
});
