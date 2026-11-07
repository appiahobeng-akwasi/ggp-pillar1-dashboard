// A new decision and its follow-up actions in one update (migration 0031, decision 123): an
// action takes the reforms of the decision created in the same package, worked out by the
// database from that decision row. Nothing the sender writes into the action row counts, and an
// action pointing at a decision that is neither stored nor in the package is refused.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, APPROVE, expectFailure, passGate, RETURN, submitDraft, type PayloadRow, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client?.end();
});

/** A row may carry anything a sender writes; the database must not trust it. */
type Row = PayloadRow & Record<string, unknown>;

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
const action = (decisionId: string, description: string, extra: Record<string, unknown> = {}): Row => ({
  entity: 'action',
  op: 'create',
  fields: { source_type: 'decision', source_id: decisionId, description, status: 'open', due_date: '2026-11-30' },
  ...extra,
});
const reformsIn = async (row: Row, rows: Row[]) =>
  (await client.query<{ r: string[] }>('select package_row_reforms($1::jsonb, $2::jsonb) as r', [JSON.stringify(row), JSON.stringify(rows)])).rows[0]!.r;
const nextDecisionId = async () => {
  await actAsServer(client);
  return (await client.query<{ id: string }>("select next_object_id('decision', '{}'::jsonb) as id")).rows[0]!.id;
};

describe('a new decision with its follow-up actions', () => {
  it('an action takes the reforms of the decision row in its package, and nothing else', async () => {
    await withUsers(client, async () => {
      await actAsServer(client);
      const own = decision('DC-998', ['RA1', 'RA2']);
      expect(await reformsIn(action('DC-998', 'x'), [own, action('DC-998', 'x')])).toEqual(['RA1', 'RA2']);
      // Whatever the sender writes into the action row is ignored.
      expect(await reformsIn(action('DC-998', 'x', { source_reforms: ['RA3'], reform_ids: ['RA3'] }), [own])).toEqual(['RA1', 'RA2']);
      // A decision that is neither stored nor in the package gives nothing.
      expect(await reformsIn(action('DC-997', 'x', { source_reforms: ['RA1'] }), [own])).toEqual([]);
      // Once the decision is stored, its real reforms count and the package is not consulted.
      const stored = (await client.query<{ id: string; reforms: string[] }>(
        "select d.decision_id as id, object_reforms('decision', d.decision_id) as reforms from decisions d where not ('RA1' = any (object_reforms('decision', d.decision_id))) limit 1",
      )).rows[0]!;
      expect(await reformsIn(action(stored.id, 'x'), [{ ...decision(stored.id, ['RA1']) }])).toEqual(stored.reforms);
    });
  });

  it('a reform lead sends a decision with two actions; an administrator approves; all three are created and linked', async () => {
    await withUsers(client, async (users) => {
      const id = await nextDecisionId();
      const submission = await submitDraft(client, users.lead_ra1, [decision(id, ['RA1']), action(id, 'Brief the minister'), action(id, 'Update the land law timeline')]);
      await actAsServer(client);
      expect((await client.query('select reform_ids from submissions where submission_id = $1', [submission])).rows[0]).toEqual({ reform_ids: ['RA1'] });
      const scope = await client.query<{ ok: boolean }>(
        "select bool_and(user_can_submit($1, x.e ->> 'entity', package_row_reforms(x.e, $2::jsonb))) as ok from jsonb_array_elements($2::jsonb) as x(e)",
        [users.lead_ra1.userId, JSON.stringify([decision(id, ['RA1']), action(id, 'a'), action(id, 'b')])],
      );
      expect(scope.rows[0]!.ok).toBe(true);
      await passGate(client, submission, users.lead_ra1);

      // The sender cannot approve their own; another RA1 lead could; an administrator approves it.
      await actAs(client, users.lead_ra1);
      expect((await client.query('select can_i_approve($1) as ok', [submission])).rows[0]).toEqual({ ok: false });
      await actAs(client, users.lead_ra2);
      expect((await client.query('select can_i_approve($1) as ok', [submission])).rows[0]).toEqual({ ok: false });
      await actAs(client, users.programme_admin);
      expect((await client.query('select can_i_approve($1) as ok', [submission])).rows[0]).toEqual({ ok: true });
      const approved = await client.query<{ status: string }>(APPROVE, [submission, null, false]);
      expect(approved.rows[0]!.status).toBe('applied');

      await actAsServer(client);
      const made = await client.query<{ decision_id: string; reforms: string[] }>(
        'select d.decision_id, array_agg(l.object_id) as reforms from decisions d join decision_links l on l.decision_id = d.decision_id where d.decision_id = $1 group by d.decision_id',
        [id],
      );
      expect(made.rows[0]).toEqual({ decision_id: id, reforms: ['RA1'] });
      const actions = await client.query<{ description: string }>("select description from actions where source_type = 'decision' and source_id = $1 order by description", [id]);
      expect(actions.rows.map((a) => a.description)).toEqual(['Brief the minister', 'Update the land law timeline']);
    });
  });

  it('a reform lead for the same reform can return the package', async () => {
    await withUsers(client, async (users) => {
      const id = await nextDecisionId();
      const submission = await submitDraft(client, users.programme_admin, [decision(id, ['RA1']), action(id, 'Brief the minister')]);
      await passGate(client, submission, users.programme_admin);
      await actAs(client, users.lead_ra1);
      expect((await client.query('select can_i_approve($1) as ok', [submission])).rows[0]).toEqual({ ok: true });
      const returned = await client.query<{ status: string }>(RETURN, [submission, 'Add who decided']);
      expect(returned.rows[0]!.status).toBe('returned');
    });
  });

  it('an action pointing at a decision that is not in the package is refused, whatever it claims', async () => {
    await withUsers(client, async (users) => {
      const lonely = action('DC-999', 'Sneaky', { source_reforms: ['RA1'] });
      // At the gate (B11): it belongs to no reform, so an RA1 lead may not send it.
      await actAsServer(client);
      const scope = await client.query<{ ok: boolean }>("select user_can_submit($1, 'action', package_row_reforms($2::jsonb, $3::jsonb)) as ok", [
        users.lead_ra1.userId,
        JSON.stringify(lonely),
        JSON.stringify([lonely]),
      ]);
      expect(scope.rows[0]!.ok).toBe(false);
      // Even forced past the gate: no RA1 lead sees it, and approval refuses the missing decision (B03).
      const submission = await submitDraft(client, users.lead_ra1, [lonely]);
      await passGate(client, submission, users.lead_ra1);
      await actAs(client, users.lead_ra2);
      expect((await client.query('select can_i_approve($1) as ok', [submission])).rows[0]).toEqual({ ok: false });
      await actAs(client, users.programme_admin);
      const error = await expectFailure(client, APPROVE, [submission, null, false]);
      expect(error.message).toMatch(/B03|B11/);
    });
  });

  it('a decision outside your reforms is refused, whatever its actions say', async () => {
    await withUsers(client, async (users) => {
      const id = await nextDecisionId();
      const submission = await submitDraft(client, users.lead_ra1, [decision(id, ['RA2']), action(id, 'Sneaky', { source_reforms: ['RA1'] })]);
      await passGate(client, submission, users.lead_ra1);
      await actAs(client, users.programme_admin);
      const error = await expectFailure(client, APPROVE, [submission, null, false]);
      expect(error.message).toMatch(/B11/);
    });
  });
});
