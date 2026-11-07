// A new decision and its follow-up actions in one update (migration 0031, decision 123): the
// actions take the new decision's reforms until it exists, so a reform lead can send the package
// and a reform lead can approve it; the hint never lets anyone write outside their reforms.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, APPROVE, expectFailure, passGate, submitDraft, type PayloadRow, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client?.end();
});

type Row = PayloadRow & { source_reforms?: string[] };

const decision = (id: string, reforms: string[]): Row => ({
  entity: 'decision',
  op: 'create',
  id,
  fields: {
    summary: 'Hold the decree until the land survey is signed off',
    decision_date: '2026-11-05',
    decision_type: 'pause',
    status: 'open',
    follow_up_action: 'Ask the cadastre for the survey sign-off date',
    follow_up_due: '2026-11-20',
  },
  links: reforms.map((r) => ({ object_type: 'reform', object_id: r })),
});
const action = (decisionId: string, reforms: string[] | undefined, description: string): Row => ({
  entity: 'action',
  op: 'create',
  fields: { source_type: 'decision', source_id: decisionId, description, status: 'open', due_date: '2026-11-30' },
  ...(reforms ? { source_reforms: reforms } : {}),
});
const reformsOf = async (row: Row) => (await client.query<{ r: string[] }>('select payload_row_reforms($1::jsonb) as r', [JSON.stringify(row)])).rows[0]!.r;
const nextDecisionId = async () => {
  await actAsServer(client);
  return (await client.query<{ id: string }>("select next_object_id('decision', '{}'::jsonb) as id")).rows[0]!.id;
};

describe('a new decision with its follow-up actions', () => {
  it('an action takes the reforms of its new decision, and only while the decision does not exist', async () => {
    await withUsers(client, async () => {
      await actAsServer(client);
      expect(await reformsOf(action('DC-998', ['RA1'], 'x'))).toEqual(['RA1']);
      expect(await reformsOf(action('DC-998', undefined, 'x'))).toEqual([]);
      // Anything that is not a reform code is ignored.
      expect(await reformsOf(action('DC-998', ['RA1', 'x; drop table', 'RA9x'], 'x'))).toEqual(['RA1']);
      // Once the decision exists, its real reforms count and the hint is ignored.
      const existing = (await client.query<{ id: string; reforms: string[] }>(
        "select d.decision_id as id, object_reforms('decision', d.decision_id) as reforms from decisions d where not ('RA1' = any (object_reforms('decision', d.decision_id))) limit 1",
      )).rows[0]!;
      expect(await reformsOf(action(existing.id, ['RA1'], 'x'))).toEqual(existing.reforms);
    });
  });

  it('a reform lead sends a decision with two actions; another reform lead approves; all three are created and linked', async () => {
    await withUsers(client, async (users) => {
      const id = await nextDecisionId();
      const submission = await submitDraft(client, users.lead_ra1, [decision(id, ['RA1']), action(id, ['RA1'], 'Brief the minister'), action(id, ['RA1'], 'Update the land law timeline')]);
      await actAsServer(client);
      expect((await client.query('select reform_ids from submissions where submission_id = $1', [submission])).rows[0]).toEqual({ reform_ids: ['RA1'] });
      await passGate(client, submission, users.lead_ra1);

      // The RA1 lead cannot approve their own; an administrator sees it and approves it.
      await actAs(client, users.lead_ra1);
      expect((await client.query('select can_i_approve($1) as ok', [submission])).rows[0]).toEqual({ ok: false });
      await actAs(client, users.programme_admin);
      expect((await client.query('select can_i_approve($1) as ok', [submission])).rows[0]).toEqual({ ok: true });
      const approved = await client.query<{ status: string }>(APPROVE, [submission, null, false]);
      expect(approved.rows[0]!.status).toBe('applied');

      await actAsServer(client);
      const made = await client.query<{ decision_id: string; reforms: string[] }>(
        "select d.decision_id, array_agg(l.object_id) as reforms from decisions d join decision_links l on l.decision_id = d.decision_id where d.decision_id = $1 group by d.decision_id",
        [id],
      );
      expect(made.rows[0]).toEqual({ decision_id: id, reforms: ['RA1'] });
      const actions = await client.query<{ description: string }>("select description from actions where source_type = 'decision' and source_id = $1 order by description", [id]);
      expect(actions.rows.map((a) => a.description)).toEqual(['Brief the minister', 'Update the land law timeline']);
    });
  });

  it('the hint cannot widen anyone’s reach: a decision outside your reforms is refused whatever its actions say', async () => {
    await withUsers(client, async (users) => {
      const id = await nextDecisionId();
      // The RA1 lead sends an RA2 decision, its action claiming RA1: the decision row is out of scope.
      const submission = await submitDraft(client, users.lead_ra1, [decision(id, ['RA2']), action(id, ['RA1'], 'Sneaky')]);
      await passGate(client, submission, users.lead_ra1);
      await actAs(client, users.lead_ra2);
      // Nor can an RA2 lead approve it on the action's word: the action claims RA1.
      expect((await client.query('select can_i_approve($1) as ok', [submission])).rows[0]).toEqual({ ok: false });
      await actAs(client, users.programme_admin);
      const error = await expectFailure(client, APPROVE, [submission, null, false]);
      expect(error.message).toMatch(/B11/);
    });
  });
});
