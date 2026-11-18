// Migration 0035 (decision 139): a new ID is never one already in use, and the top of each
// delivery range is kept for sample data. Rolled back, except that sequences move on, which is
// what sequences do.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { loadSample, removeSample, SAMPLE_IDS } from '../../scripts/lib/sample';
import { actAs, actAsServer, APPROVE, count, expectFailure, inRollback, passGate, submitDraft, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client?.end();
});

const nextId = async (entity: string, row: Record<string, unknown> = {}) =>
  (await client.query<{ id: string }>('select next_object_id($1, $2::jsonb) as id', [entity, JSON.stringify(row)])).rows[0]!.id;
const childId = async (entity: string, reform: string) => (await client.query<{ id: string }>('select next_child_id($1, $2) as id', [entity, reform])).rows[0]!.id;
/**
 * The number the sequence gives next, without taking it. For actions the sequence is first moved
 * past the IDs the seed brought (AN-0001 to AN-0007): on a database just reset it still stands at
 * 1, so "the next two numbers" would be numbers the seed already holds. Run after other test
 * files this made no difference, which is why the two action tests passed or failed with the
 * order of the files.
 */
const upcoming = async (sequence: string) => {
  if (sequence === 'action_seq') await nextId('action');
  return Number((await client.query<{ n: string }>(`select case when is_called then last_value + 1 else last_value end as n from ${sequence}`)).rows[0]!.n);
};
const pad = (n: number, width: number) => String(n).padStart(width, '0');

describe('numbers from a sequence pass over IDs already in use', () => {
  it('an action: records that came with their own IDs (a seed, an upload) are stepped over', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      // The next two numbers are taken by records that brought their own IDs.
      const n = await upcoming('action_seq');
      await client.query("insert into actions (action_id, source_type, description) values ($1, 'other', 'Came with its own ID'), ($2, 'other', 'So did this one')", [
        `AN-${pad(n, 4)}`,
        `AN-${pad(n + 1, 4)}`,
      ]);
      expect(await nextId('action')).toBe(`AN-${pad(n + 2, 4)}`);
    });
  });

  it.each([
    ['milestone', 'MS-', 'milestone_seq', 3, "insert into milestones (milestone_id, scope, reform_id, name) values ($1, 'reform', 'RA1', 'Came with its own ID')"],
    ['risk', 'RK-', 'risk_seq', 3, "insert into risks (risk_id, category, description) values ($1, 'institutional', 'Came with its own ID')"],
    ['decision', 'DC-', 'decision_seq', 3, "insert into decisions (decision_id, decision_date, decision_type, summary) values ($1, '2026-11-02', 'continue', 'Came with its own ID')"],
    ['evidence_item', 'EV-', 'evidence_seq', 3, "insert into evidence_items (evidence_id, title, evidence_type) values ($1, 'Came with its own ID', 'report')"],
  ] as const)('and so is a new %s', async (entity, prefix, sequence, width, insert) => {
    await inRollback(client, async () => {
      await actAsServer(client);
      const n = await upcoming(sequence);
      await client.query(insert, [`${prefix}${pad(n, width)}`]);
      expect(await nextId(entity)).toBe(`${prefix}${pad(n + 1, width)}`);
    });
  });

  it('a decision with two actions is approved although earlier actions hold the next numbers', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      const n = await upcoming('action_seq');
      await client.query("insert into actions (action_id, source_type, description) values ($1, 'other', 'Came with its own ID')", [`AN-${pad(n, 4)}`]);
      const decisionId = await nextId('decision');
      const fields = { decision_date: '2026-11-02', decision_type: 'continue', summary: 'Go ahead with the note', reason: 'Agreed at the review', status: 'open' };
      const action = (description: string) => ({ entity: 'action', op: 'create' as const, fields: { source_type: 'decision', source_id: decisionId, description, owner_person_id: users.lead_ra1.personId } });
      const submission = await submitDraft(client, users.lead_ra1, [
        { entity: 'decision', op: 'create', id: decisionId, fields, links: [{ object_type: 'reform', object_id: 'RA1' }] },
        action('First action'),
        action('Second action'),
      ]);
      await passGate(client, submission, users.lead_ra1);
      await actAs(client, users.programme_admin);
      expect((await client.query<{ status: string }>(APPROVE, [submission, null, false])).rows[0]!.status).toBe('applied');
      await actAsServer(client);
      const made = await client.query<{ action_id: string }>("select action_id from actions where source_type = 'decision' and source_id = $1 order by action_id", [decisionId]);
      expect(made.rows.map((r) => r.action_id)).toEqual([`AN-${pad(n + 1, 4)}`, `AN-${pad(n + 2, 4)}`]);
    });
  });
});

describe('the top of each delivery range is kept for sample data', () => {
  it('milestone numbers stop at 899 with a clear message', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      await client.query('create temporary sequence test_milestone_seq start 898');
      const next = "select next_sequence_id('milestone', 'MS-', 'test_milestone_seq', 3) as id";
      expect((await client.query(next)).rows[0]).toEqual({ id: 'MS-898' });
      expect((await client.query(next)).rows[0]).toEqual({ id: 'MS-899' });
      const error = await expectFailure(client, next);
      expect(error.message).toMatch(/^B01: no MS- numbers are left \(the next would be 900, and 900 upwards are kept for sample data\)/);
    });
  });

  it('risks, decisions and actions have no sample range and use all of theirs', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      await client.query('create temporary sequence test_risk_seq start 998');
      const next = "select next_sequence_id('risk', 'RK-', 'test_risk_seq', 3) as id";
      expect((await client.query(next)).rows[0]).toEqual({ id: 'RK-998' });
      expect((await client.query(next)).rows[0]).toEqual({ id: 'RK-999' });
      expect((await expectFailure(client, next)).message).toMatch(/^B01: no RK- numbers are left \(the next would be 1000\)/);
    });
  });

  it.each([
    ['workstream', 'workstreams', 'workstream_id', 'WS-RA2-', 2, 90],
    ['deliverable', 'deliverables', 'deliverable_id', 'DL-RA2-', 3, 900],
    ['activity', 'activities', 'activity_id', 'AC-RA2-', 4, 9000],
  ] as const)('a new %s takes the next number below the sample range, and none inside it', async (entity, table, key, prefix, width, start) => {
    await inRollback(client, async () => {
      await actAsServer(client);
      const real = Number((await client.query<{ n: string }>(`select coalesce(max(right(${key}, ${width})::int), 0) as n from ${table} where ${key} like $1 and right(${key}, ${width})::int < $2`, [`${prefix}%`, start])).rows[0]!.n);
      expect(await childId(entity, 'RA2')).toBe(`${prefix}${pad(real + 1, width)}`);

      // A record in the sample range does not move real numbering up.
      await client.query("insert into workstreams (workstream_id, reform_id, name, workstream_type, is_sample) values ('WS-RA2-95', 'RA2', 'Sample workstream', 'policy', true)");
      await client.query("insert into deliverables (deliverable_id, workstream_id, name, is_sample) values ('DL-RA2-950', 'WS-RA2-95', 'Sample deliverable', true)");
      await client.query("insert into activities (activity_id, deliverable_id, name, is_sample) values ('AC-RA2-9500', 'DL-RA2-950', 'Sample activity', true)");
      expect(await childId(entity, 'RA2')).toBe(`${prefix}${pad(real + 1, width)}`);

      // The last number below the range is used; after it the generator stops rather than enter the range.
      const parent = { workstreams: "reform_id, name, workstream_type) values ($1, 'RA2', 'Last one', 'policy')", deliverables: "workstream_id, name) values ($1, 'WS-RA2-95', 'Last one')", activities: "deliverable_id, name) values ($1, 'DL-RA2-950', 'Last one')" }[table];
      await client.query(`insert into ${table} (${key}, ${parent}`, [`${prefix}${pad(start - 1, width)}`]);
      const error = await expectFailure(client, 'select next_child_id($1, $2)', [entity, 'RA2']);
      expect(error.message).toContain(`B01: no ${prefix} numbers are left (the next would be ${start}, and ${start} upwards are kept for sample data)`);
    });
  });

  it('the sample loads beside the real structure, in its own range, and comes away leaving the rest as it was', async () => {
    await inRollback(client, async () => {
      await actAsServer(client);
      await removeSample(client);
      const before = (await client.query<{ items: string[] }>("select array_agg(object_type || ':' || object_id order by 1) as items from v_delivery_items")).rows[0]!.items;
      const nextWorkstream = await childId('workstream', 'RA1');

      const loaded = await loadSample(client);
      expect(loaded.items).toBe(18);
      const every = [...SAMPLE_IDS.workstreams, ...SAMPLE_IDS.deliverables, ...SAMPLE_IDS.activities, ...SAMPLE_IDS.milestones];
      expect(every.every((id) => /^(WS-RA1-9\d|DL-RA1-9\d\d|AC-RA1-9\d{3}|MS-9\d\d)$/.test(id))).toBe(true);
      expect(await count(client, "select 1 from v_delivery_items where is_sample and object_id = any($1::text[])", [every])).toBe(18);
      expect(await count(client, 'select 1 from v_delivery_items where is_sample')).toBe(18);
      // Real numbering carries on as if the sample were not there.
      expect(await childId('workstream', 'RA1')).toBe(nextWorkstream);
      // A second load is refused: its IDs are taken.
      await expect(loadSample(client)).rejects.toThrow(/^These IDs already exist: /);

      const removed = await removeSample(client);
      expect(removed.items).toBe(18);
      const after = (await client.query<{ items: string[] }>("select array_agg(object_type || ':' || object_id order by 1) as items from v_delivery_items")).rows[0]!.items;
      expect(after).toEqual(before);
    });
  });
});
