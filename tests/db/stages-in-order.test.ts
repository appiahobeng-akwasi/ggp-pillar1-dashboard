// Stages in order (decision 191, migration 0051): while an approved update is applied, the
// database refuses a stage that starts before the stages behind it are complete (B18), or is
// marked complete with its gate checklist open (B19). The gate checks the same before sending
// (tests/dq/ruleset-1-5-0.test.ts); this is the check at approval, when records may have changed.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, addDecision, APPROVE, expectFailure, propose, withUsers, type Users } from './harness';

let client: pg.Client;
beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client.end();
});

type StageRow = { id: string; version: string };

/** RA1's first three stage records, set to: 1 complete, 2 under way, 3 not started (as the server, so no rule applies). */
async function firstThree(): Promise<[StageRow, StageRow, StageRow]> {
  await actAsServer(client);
  const { rows } = await client.query<{ id: string }>(
    `select s.stage_record_id as id from reform_stages s join pathway_stages ps on ps.code = s.stage
      where s.reform_id = 'RA1' order by ps.sort_order limit 3`,
  );
  const [one, two, three] = rows.map((r) => r.id) as [string, string, string];
  await client.query("update reform_stages set status = 'complete', exit_date = '2026-05-04' where stage_record_id = $1", [one]);
  await client.query("update reform_stages set status = 'in_progress', entry_date = '2026-05-05', exit_date = null where stage_record_id = $1", [two]);
  await client.query("update reform_stages set status = 'not_started', entry_date = null, exit_date = null, responsible_person_id = null where stage_record_id = $1", [three]);
  const versions = await client.query<{ id: string; version: string }>(
    'select stage_record_id as id, updated_at::text as version from reform_stages where stage_record_id = any ($1)',
    [[one, two, three]],
  );
  const v = (id: string) => ({ id, version: versions.rows.find((r) => r.id === id)!.version });
  return [v(one), v(two), v(three)];
}

/** Meets every check on stage 2's gate checklist except the ones the test leaves out. */
async function meetChecklist(users: Users, stage: string, options: { go?: boolean } = {}): Promise<void> {
  await actAsServer(client);
  await client.query("insert into evidence_items (evidence_id, title, evidence_type, validation_status) values ('EV-9911', 'Stage order test minutes', 'meeting_minutes', 'validated')");
  await client.query("insert into evidence_links (evidence_id, object_type, object_id) values ('EV-9911', 'reform_stage', $1)", [stage]);
  await client.query("update risks set review_date = current_date + 30 where risk_id in (select risk_id from risk_links where object_type = 'reform' and object_id = 'RA1')");
  for (const [table, where] of [
    ['workstreams', "reform_id = 'RA1'"],
    ['deliverables', "workstream_id in (select workstream_id from workstreams where reform_id = 'RA1')"],
    ['activities', "deliverable_id in (select deliverable_id from deliverables join workstreams using (workstream_id) where reform_id = 'RA1')"],
    ['milestones', "reform_id = 'RA1'"],
  ] as const) {
    await client.query(`update ${table} set owner_person_id = $1 where ${where}`, [users.lead_ra1.personId]);
  }
  if (options.go !== false) {
    await addDecision(client, 'DC-899', ['RA1'], { decision_type: 'continue', reason: 'The reform is ready to move on' });
    await client.query("insert into decision_links (decision_id, object_type, object_id) values ('DC-899', 'reform_stage', $1)", [stage]);
  }
}

const startRow = (s: StageRow, fields: Record<string, unknown> = {}) => ({ entity: 'reform_stage', op: 'update' as const, id: s.id, fields: { status: 'in_progress', entry_date: '2026-11-20', ...fields }, base_updated_at: s.version });
const finishRow = (s: StageRow) => ({ entity: 'reform_stage', op: 'update' as const, id: s.id, fields: { status: 'complete', exit_date: '2026-11-20' }, base_updated_at: s.version });

const refusal = async (id: string) => {
  const error = await expectFailure(client, APPROVE, [id, null, false]);
  return error.message.slice(0, 3);
};

describe('stages in order at approval (decision 191)', () => {
  it('B18: a stage cannot start while a stage before it is open', async () => {
    await withUsers(client, async (users) => {
      const [, , three] = await firstThree();
      const id = await propose(client, users.lead_ra1, [startRow(three)]);
      await actAs(client, users.programme_admin);
      expect(await refusal(id)).toBe('B18');
    });
  });

  it('B19: a stage cannot be marked complete while its gate decision is not go', async () => {
    await withUsers(client, async (users) => {
      const [, two, three] = await firstThree();
      await meetChecklist(users, two.id, { go: false });
      const id = await propose(client, users.lead_ra1, [finishRow(two), startRow(three, { responsible_person_id: users.lead_ra1.personId })]);
      await actAs(client, users.programme_admin);
      expect(await refusal(id)).toBe('B19');
    });
  });

  it('marks a stage complete and starts the next in one update once the checklist is met, the next lead named by the same update', async () => {
    await withUsers(client, async (users) => {
      const [, two, three] = await firstThree();
      await meetChecklist(users, two.id);
      const id = await propose(client, users.lead_ra1, [finishRow(two), startRow(three, { responsible_person_id: users.lead_ra1.personId })]);
      await actAs(client, users.programme_admin);
      await client.query(APPROVE, [id, null, false]);
      await actAsServer(client);
      const after = await client.query<{ id: string; status: string }>('select stage_record_id as id, status from reform_stages where stage_record_id = any ($1) order by stage_record_id', [[two.id, three.id]]);
      expect(after.rows.map((r) => r.status)).toEqual(['complete', 'in_progress']);
    });
  });

  it('the same rows in the other order are refused: the next stage would start first', async () => {
    await withUsers(client, async (users) => {
      const [, two, three] = await firstThree();
      await meetChecklist(users, two.id);
      const id = await propose(client, users.lead_ra1, [startRow(three, { responsible_person_id: users.lead_ra1.personId }), finishRow(two)]);
      await actAs(client, users.programme_admin);
      expect(await refusal(id)).toBe('B18');
    });
  });

  it('B18 also binds a stage record the update creates: its place comes from the pathway, and a stage created earlier in the same update counts', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      const { rows } = await client.query<{ id: string; code: string }>(
        `select s.stage_record_id as id, s.stage as code from reform_stages s join pathway_stages ps on ps.code = s.stage
          where s.reform_id = 'RA1' order by ps.sort_order`,
      );
      // Every stage complete up to the sixth; the sixth and seventh records removed, to be created by the update.
      const [sixth, seventh] = rows.slice(-2);
      await client.query("update reform_stages set status = 'complete', exit_date = greatest(entry_date, date '2026-05-04') where reform_id = 'RA1' and stage_record_id <> all ($1)", [[sixth!.id, seventh!.id]]);
      await client.query('delete from reform_stages where stage_record_id = any ($1)', [[sixth!.id, seventh!.id]]);
      const create = (id: string, stage: string, status: string) => ({ entity: 'reform_stage', op: 'create' as const, id, fields: { reform_id: 'RA1', stage, status } });
      const id = await propose(client, users.lead_ra1, [create('PT-898', sixth!.code, 'not_started'), create('PT-899', seventh!.code, 'in_progress')]);
      await actAs(client, users.programme_admin);
      expect(await refusal(id)).toBe('B18');
    });
  });

  it('binds only approved updates: the seed and maintenance scripts, which apply no update, are not refused', async () => {
    await withUsers(client, async () => {
      const [, , three] = await firstThree();
      await actAsServer(client);
      await client.query("update reform_stages set status = 'in_progress' where stage_record_id = $1", [three.id]);
      expect((await client.query<{ status: string }>('select status from reform_stages where stage_record_id = $1', [three.id])).rows[0]!.status).toBe('in_progress');
    });
  });

  it('stage_order_state gives each stage its place in the pathway', async () => {
    await actAsServer(client);
    const { rows } = await client.query<{ stage_position: number; stage: string }>("select stage_position, stage from stage_order_state(array['RA1']) order by stage_position");
    expect(rows.map((r) => r.stage_position)).toEqual(rows.map((_, i) => i + 1));
    expect(rows[0]!.stage).toBe('problem_identified');
  });
});
