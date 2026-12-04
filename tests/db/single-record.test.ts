// One record at a time, through the same gate and the same approval (migration 0039; decisions
// 165 to 167): a reform's own details, a new workstream, instrument, activity or milestone, and
// the fields the update card gained. Rows are built with the functions the forms use and go
// through the real gate and approve_submission(), so what is tested is what a person sends.
// Everything is rolled back; records a test adds are in the ranges kept for tests.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { runGateForSubmission } from '../../src/lib/gate-server/run';
import { ruleSetCovers } from '../../src/lib/gate/engine';
import { parseRuleSet, RULE_SET_V1 } from '../../src/lib/gate/rules';
import { buildUpdateRow, cardFields, formValue, type DeliveryEntity } from '../../src/lib/item-rows';
import { ADD_SECTIONS, fieldsOf, parentFields, readSingle, REFORM_SECTIONS, singleCreateRow, singleUpdateRow, type Addable } from '../../src/lib/single-record';
import { loadParents, loadReform, proposableReforms, reformDetailsOpen } from '../../src/lib/single-record-server';
import { actAs, actAsServer, addActivity, addDeliverable, addMilestone, addWorkstream, APPROVE, count, expectFailure, FIXTURE_USERS, passGate, submitDraft, type PayloadRow, type TestUser, type UserKey, type Users, withUsers } from './harness';

let client: pg.Client;
/** The library reads through a pooled connection in the app; here it is the test's own. */
const db = () => client as unknown as pg.PoolClient;

beforeAll(async () => {
  client = await connect(databaseUrl());
});
afterAll(async () => {
  await client?.end();
});

const ALL = Object.keys(FIXTURE_USERS) as UserKey[];
const REFORM_FIELDS = fieldsOf(REFORM_SECTIONS, true);

async function gate(submissionId: string, user: TestUser) {
  await actAsServer(client);
  return runGateForSubmission(client, { submissionId, actingUserId: user.userId });
}

/** Makes an earlier rule set the current one for this test. The database keeps every version it was given. */
async function useRuleSet(version: string): Promise<void> {
  await actAsServer(client);
  await client.query('update dq_rulesets set is_current = false where is_current');
  const { rowCount } = await client.query('update dq_rulesets set is_current = true where ruleset_version = $1', [version]);
  expect(rowCount, `rule set ${version} is stored`).toBe(1);
}

/** The row the reform form sends when these answers are typed over what is stored. */
async function reformChange(user: TestUser, id: string, answers: Record<string, string>): Promise<PayloadRow> {
  await actAs(client, user);
  const stored = (await loadReform(db(), id))!;
  const typed = Object.fromEntries(REFORM_FIELDS.map((f) => [f.name, f.name in answers ? answers[f.name]! : String(stored.record[f.name] ?? '')]));
  return singleUpdateRow('reform', id, stored.record, readSingle(REFORM_FIELDS, (name) => typed[name]), REFORM_FIELDS, stored.version) as PayloadRow;
}

const reform = async (id: string) => (await client.query<Record<string, unknown>>('select * from reforms where reform_id = $1', [id])).rows[0]!;

describe("a reform's own details", () => {
  it('rule sets 1.4.0 to 1.6.0, and 1.6.1, the current one, cover a reform; the four earlier ones, still stored, do not', async () => {
    const { rows } = await client.query<{ ruleset_version: string; is_current: boolean; rules: unknown }>('select ruleset_version, is_current, rules from dq_rulesets order by ruleset_version');
    expect(rows.map((r) => [r.ruleset_version, r.is_current, ruleSetCovers('reform', 'web_form', parseRuleSet(r.rules))])).toEqual([
      ['1.0.0', false, false],
      ['1.1.0', false, false],
      ['1.2.0', false, false],
      ['1.3.0', false, false],
      ['1.4.0', false, true],
      ['1.5.0', false, true],
      ['1.6.0', false, true],
      ['1.6.1', true, true],
    ]);
    expect(RULE_SET_V1.version).toBe('1.6.1');
    await actAsServer(client);
    expect(await reformDetailsOpen(client)).toBe(true);
  });

  it('the safety net: with rule set 1.3.0 in force the form is not open and the gate refuses the row, so nothing is proposed', async () => {
    await withUsers(client, async (users) => {
      const row = await reformChange(users.lead_ra1, 'RA1', { scope_note: 'A scope note the gate cannot check under this rule set' });
      await useRuleSet('1.3.0');
      expect(await reformDetailsOpen(client)).toBe(false);
      const id = await submitDraft(client, users.lead_ra1, [row]);
      await expect(gate(id, users.lead_ra1)).rejects.toThrow(/no blocking rule for "reform"/);
      expect(await count(client, "select * from submissions where submission_id = $1 and status = 'draft' and dq_run_id is null", [id])).toBe(1);
      expect(await count(client, 'select * from dq_runs where submission_id = $1', [id])).toBe(0);
    });
  });

  it('propose → gate → approved by someone else → only the changed column is written, with the audit row', async () => {
    await withUsers(client, async (users) => {
      const before = await reform('RA1');
      const row = await reformChange(users.contributor_ra1, 'RA1', { scope_note: 'Agricultural credit, guarantees and warehouse receipt financing.' });
      expect(row.fields).toEqual({ scope_note: 'Agricultural credit, guarantees and warehouse receipt financing.' });

      const id = await submitDraft(client, users.contributor_ra1, [row]);
      const run = await gate(id, users.contributor_ra1);
      expect(run.result).toMatchObject({ outcome: 'pass', blockingFailures: 0, rulesetVersion: '1.6.1', threshold: 80 });
      expect(run.result.checksRun).toMatchObject({ B01: 1, B03: 1, B11: 1, B14: 1, Q08: 1 });
      expect(await count(client, "select * from submissions where submission_id = $1 and status = 'proposed' and reform_ids = '{RA1}' and entities = '{reform}'", [id])).toBe(1);

      // The lead of the reform, who did not send it, sees it in their queue and approves it.
      await actAs(client, users.lead_ra1);
      expect(await count(client, 'select * from approvable_submissions() where submission_id = $1', [id])).toBe(1);
      expect((await client.query<{ status: string }>(APPROVE, [id, null, false])).rows[0]!.status).toBe('applied');

      await actAsServer(client);
      const after = await reform('RA1');
      expect(after['scope_note']).toBe('Agricultural credit, guarantees and warehouse receipt financing.');
      expect(after['updated_by']).toBe(users.contributor_ra1.userId);
      for (const column of ['reform_id', 'name_en', 'name_fr', 'lead_institutions', 'current_stage', 'rag_override', 'rag_override_reason', 'title', 'objective', 'priority', 'created_at']) {
        expect(after[column], column).toEqual(before[column]);
      }
      const audit = await client.query<{ actor_user_id: string; submission_id: string; was: string; now: string; changed: string[] }>(
        `select actor_user_id, submission_id, before ->> 'scope_note' as was, after ->> 'scope_note' as now,
                array(select key from jsonb_each(after) a where a.value is distinct from before -> a.key and key not in ('updated_at', 'updated_by', 'last_confirmed_at') order by key) as changed
           from audit_log where table_name = 'reforms' and record_id = 'RA1' and action = 'update' and submission_id = $1`,
        [id],
      );
      expect(audit.rows).toEqual([{ actor_user_id: users.contributor_ra1.userId, submission_id: id, was: before['scope_note'], now: after['scope_note'], changed: ['scope_note'] }]);
      expect(await count(client, "select * from audit_log where table_name = 'submissions' and record_id = $1 and after ->> 'status' = 'applied' and actor_user_id = $2", [id, users.lead_ra1.userId])).toBe(1);
    });
  });

  it('all four fields can be changed in one go; the names in both languages', async () => {
    await withUsers(client, async (users) => {
      const answers = { name_en: 'Agricultural Finance and Credit', name_fr: 'Finance et crédit agricoles', lead_institutions: 'BCC and the Ministry of Finance', scope_note: 'Credit guarantees and warehouse receipts.' };
      const id = await submitDraft(client, users.lead_ra1, [await reformChange(users.lead_ra1, 'RA1', answers)]);
      expect((await gate(id, users.lead_ra1)).result.outcome).toBe('pass');
      await actAs(client, users.programme_admin);
      await client.query(APPROVE, [id, null, false]);
      await actAsServer(client);
      expect(await reform('RA1')).toMatchObject(answers);
    });
  });

  it('the sender cannot approve their own change (four eyes)', async () => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.lead_ra1, [await reformChange(users.lead_ra1, 'RA1', { scope_note: 'A scope note its own author would like to approve' })]);
      expect((await gate(id, users.lead_ra1)).result.outcome).toBe('pass');
      await actAs(client, users.lead_ra1);
      expect((await expectFailure(client, APPROVE, [id, null, false])).message).toMatch(/^W04/);
      await actAsServer(client);
      expect((await reform('RA1'))['scope_note']).not.toBe('A scope note its own author would like to approve');
    });
  });

  it('a lead of another reform cannot approve it, and does not see it waiting', async () => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.contributor_ra1, [await reformChange(users.contributor_ra1, 'RA1', { scope_note: 'A scope note for the lead of RA1 to approve' })]);
      expect((await gate(id, users.contributor_ra1)).result.outcome).toBe('pass');
      await actAs(client, users.lead_ra2);
      expect(await count(client, 'select * from approvable_submissions() where submission_id = $1', [id])).toBe(0);
      expect((await expectFailure(client, APPROVE, [id, null, false])).message).toMatch(/^W05/);
    });
  });

  it('a contributor outside the reform cannot propose: the gate refuses (B11), and so would approval', async () => {
    await withUsers(client, async (users) => {
      // RA2 is not in this contributor's scope, so the form would not load its record for them;
      // the row is written by hand, as a crafted post would be.
      const row: PayloadRow = { entity: 'reform', op: 'update', id: 'RA2', fields: { scope_note: 'A scope note from outside the reform' } };
      const id = await submitDraft(client, users.contributor_ra1, [row]);
      const run = await gate(id, users.contributor_ra1);
      expect(run.result.outcome).toBe('reject');
      expect(run.result.findings.map((f) => f.ruleId)).toEqual(['B11']);
      expect(await count(client, "select * from submissions where submission_id = $1 and status = 'rejected_by_gate'", [id])).toBe(1);

      // Even with a gate run recorded as passed, approval checks the sender's scope again.
      const forced = await submitDraft(client, users.contributor_ra1, [row]);
      await passGate(client, forced, users.contributor_ra1);
      await actAs(client, users.programme_admin);
      expect((await expectFailure(client, APPROVE, [forced, null, false])).message).toMatch(/^B11/);
    });
  });

  it.each(['counterpart_ra1', 'viewer'] as const)('%s cannot propose a change at all', async (key) => {
    await withUsers(client, async (users) => {
      await actAs(client, users[key]);
      expect(await proposableReforms(db(), { role: FIXTURE_USERS[key].role })).toEqual([]);
      const error = await expectFailure(client, "insert into submissions (route, submitted_by, entity, payload) values ('web_form', $1, 'reform', $2)", [
        users[key].userId,
        JSON.stringify({ rows: [{ entity: 'reform', op: 'update', id: 'RA1', fields: { scope_note: 'From someone who only reads' } }] }),
      ]);
      expect(error.message).toMatch(/row-level security/);
    });
  });

  it.each([
    ['the code', { reform_id: 'RA9' }, 'reform_id'],
    ['the stage, which is worked out from the stage records', { current_stage: 'adopted' }, 'current_stage'],
    ['the rating', { rag_override: 'green', rag_override_reason: 'Looks fine' }, 'rag_override'],
    ['a field kept for the source documents', { name_tor: 'Reform area 1' }, 'name_tor'],
  ])('a submission cannot change %s (W07), whoever sends and approves it', async (_what, fields, field) => {
    await withUsers(client, async (users) => {
      const id = await submitDraft(client, users.programme_admin, [{ entity: 'reform', op: 'update', id: 'RA1', fields: { scope_note: 'A real change beside one that is not allowed', ...fields } }]);
      await passGate(client, id, users.programme_admin);
      await actAs(client, users.programme_admin_2);
      const error = await expectFailure(client, APPROVE, [id, null, false]);
      expect(error.message).toMatch(/^W07: row 1/);
      expect(JSON.parse(error.hint ?? '{}')).toMatchObject({ code: 'W07', field });
      await actAsServer(client);
      expect((await reform('RA1'))['scope_note']).not.toBe('A real change beside one that is not allowed');
    });
  });

  it('a submission cannot add a reform (W07): the scope fixes them', async () => {
    await withUsers(client, async (users) => {
      const reforms = await count(client, 'select * from reforms');
      const id = await submitDraft(client, users.programme_admin, [{ entity: 'reform', op: 'create', id: 'RA9', fields: { name_en: 'Agricultural Mechanisation' } }]);
      await passGate(client, id, users.programme_admin);
      await actAs(client, users.programme_admin_2);
      const error = await expectFailure(client, APPROVE, [id, null, false]);
      expect(error.message).toMatch(/^W07: a reform cannot be added by a submission/);
      await actAsServer(client);
      expect(await count(client, 'select * from reforms')).toBe(reforms);
      // A seed or a migration, which runs outside a submission, can still add one.
      await client.query("insert into reforms (reform_id, name_en) values ('RA9', 'Added by a seed')");
      expect(await count(client, 'select * from reforms')).toBe(reforms + 1);
    });
  });

  it('a change started before someone else changed the reform is refused (W10)', async () => {
    await withUsers(client, async (users) => {
      const row = await reformChange(users.contributor_ra1, 'RA1', { scope_note: 'Written against the earlier version of the reform' });
      const id = await submitDraft(client, users.contributor_ra1, [row]);
      expect((await gate(id, users.contributor_ra1)).result.outcome).toBe('pass');
      await actAsServer(client);
      await client.query("update reforms set lead_institutions = 'Changed in between', updated_at = now() + interval '1 second' where reform_id = 'RA1'");
      await actAs(client, users.lead_ra1);
      expect((await expectFailure(client, APPROVE, [id, null, false])).message).toMatch(/^W10/);
    });
  });
});

describe('row-level security for what is new', () => {
  it.each(ALL)('%s can read what a submission may change on a reform, and cannot change the list', async (key) => {
    await withUsers(client, async (users) => {
      // An account as it is once its owner has been invited and has signed in. The list's read
      // rule counts an account only when every column of it is filled (open question 55).
      await actAsServer(client);
      await client.query('update app_users set invited_at = now(), last_sign_in_at = now() where user_id = $1', [users[key].userId]);
      await actAs(client, users[key]);
      const { rows } = await client.query<{ writable_columns: string[] }>("select writable_columns from submission_entities where entity = 'reform'");
      expect(rows).toEqual([{ writable_columns: ['name_en', 'name_fr', 'scope_note', 'lead_institutions'] }]);
      if (key !== 'super_admin') {
        const changed = await client.query("update submission_entities set writable_columns = writable_columns || array['current_stage'] where entity = 'reform'");
        expect(changed.rowCount).toBe(0);
      }
    });
  });

  it.each(ALL.filter((key) => key !== 'super_admin'))('%s cannot write a reform directly: only a submission does', async (key) => {
    await withUsers(client, async (users) => {
      await actAs(client, users[key]);
      const changed = await client.query("update reforms set scope_note = 'Written straight into the table' where reform_id = 'RA1'");
      expect(changed.rowCount).toBe(0);
      await actAsServer(client);
      expect(await count(client, "select * from reforms where scope_note = 'Written straight into the table'")).toBe(0);
    });
  });

  it.each([
    ['super_admin', ['RA1', 'RA2', 'RA3']],
    ['programme_admin', ['RA1', 'RA2', 'RA3']],
    ['lead_ra1', ['RA1']],
    ['lead_ra2', ['RA2']],
    ['contributor_ra1', ['RA1']],
    ['merl', []],
    ['viewer', []],
    ['counterpart_ra1', []],
  ] as [UserKey, string[]][])('%s is offered the forms for %j', async (key, reforms) => {
    await withUsers(client, async (users) => {
      await addWorkstream(client, 'WS-RA1-80', 'RA1');
      await addWorkstream(client, 'WS-RA2-80', 'RA2');
      await addDeliverable(client, 'DL-RA2-800', 'WS-RA2-80');
      await actAs(client, users[key]);
      const mine = await proposableReforms(db(), { role: FIXTURE_USERS[key].role });
      expect(mine).toEqual(reforms);
      // Where a new record may go follows the same reforms, and nothing outside them is offered.
      const places = [...(await loadParents(db(), 'deliverable', mine, 'en')), ...(await loadParents(db(), 'milestone', mine, 'en'))];
      expect([...new Set(places.map((p) => p.reform))].sort()).toEqual(reforms);
      expect(places.some((p) => p.value === 'workstream:WS-RA1-80')).toBe(reforms.includes('RA1'));
      expect(places.some((p) => p.value === 'deliverable:DL-RA2-800')).toBe(reforms.includes('RA2'));
    });
  });
});

/** The row the add form sends for these answers, placed where this person chose. */
async function newRecord(user: TestUser, role: string, entity: Addable, parent: string, answers: Record<string, string>): Promise<PayloadRow> {
  await actAs(client, user);
  const parents = await loadParents(db(), entity, await proposableReforms(db(), { role }), 'en');
  const placed = parentFields(entity, parent, parents);
  if (placed === null) throw new Error(`${parent} is not offered to this person for a ${entity}`);
  const fields = fieldsOf(ADD_SECTIONS[entity], role !== 'contributor');
  return singleCreateRow(entity, placed, readSingle(fields, (name) => answers[name] ?? '')) as PayloadRow;
}

const PLAN = { status: 'not_started', progress_pct: '0', start_date: '2026-12-01', due_date: '2027-03-31', next_action: 'Agree the work plan with the central bank' };

/** A test workstream and instrument in RA1 to add things under, with an institution so new items have an owner. */
async function structure(): Promise<void> {
  await addWorkstream(client, 'WS-RA1-80', 'RA1', { owner_institution: 'BCC' });
  await addDeliverable(client, 'DL-RA1-800', 'WS-RA1-80');
}

async function sendAndApprove(users: Users, sender: TestUser, row: PayloadRow, approver: TestUser = users.lead_ra1): Promise<string> {
  const id = await submitDraft(client, sender, [row]);
  const run = await gate(id, sender);
  expect(run.result.findings.filter((f) => f.severity === 'error'), JSON.stringify(run.result.findings)).toEqual([]);
  expect(run.result.outcome).toBe('pass');
  await actAs(client, approver);
  expect((await client.query<{ status: string }>(APPROVE, [id, null, false])).rows[0]!.status).toBe('applied');
  await actAsServer(client);
  return id;
}

describe('adding a record on screen', () => {
  it('a workstream in a reform: the system gives the next ID in that reform', async () => {
    await withUsers(client, async (users) => {
      const expected = (await client.query<{ id: string }>("select next_child_id('workstream', 'RA1') as id")).rows[0]!.id;
      const row = await newRecord(users.contributor_ra1, 'contributor', 'workstream', 'reform:RA1', { name: 'Warehouse receipt financing', workstream_type: 'financing_instrument', owner_institution: 'BCC', ...PLAN });
      expect(row.id).toBeUndefined();
      const id = await sendAndApprove(users, users.contributor_ra1, row);
      const { rows } = await client.query<Record<string, unknown>>("select * from workstreams where name = 'Warehouse receipt financing'");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ workstream_id: expected, reform_id: 'RA1', workstream_type: 'financing_instrument', owner_institution: 'BCC', status: 'not_started', progress_pct: 0, updated_by: users.contributor_ra1.userId });
      expect(expected).toMatch(/^WS-RA1-[0-8][0-9]$/);
      expect(await count(client, "select * from audit_log where table_name = 'workstreams' and record_id = $1 and action = 'insert' and submission_id = $2 and actor_user_id = $3", [expected, id, users.contributor_ra1.userId])).toBe(1);
    });
  });

  it('an instrument under a workstream, then a milestone and an activity under the instrument', async () => {
    await withUsers(client, async (users) => {
      await structure();
      const instrument = await newRecord(users.lead_ra1, 'reform_lead', 'deliverable', 'workstream:WS-RA1-80', {
        name: 'Warehouse receipt regulation',
        description: 'Lets banks lend against stored produce',
        instrument_type: 'regulation',
        acceptance_criteria: 'Adopted by the central bank board',
        owner_person_id: users.contributor_ra1.personId,
        ...PLAN,
      });
      await sendAndApprove(users, users.lead_ra1, instrument, users.programme_admin);
      const made = (await client.query<Record<string, unknown>>("select * from deliverables where name = 'Warehouse receipt regulation'")).rows;
      expect(made).toHaveLength(1);
      const instrumentId = String(made[0]!['deliverable_id']);
      expect(instrumentId).toMatch(/^DL-RA1-[0-8][0-9]{2}$/);
      expect(made[0]).toMatchObject({ workstream_id: 'WS-RA1-80', instrument_type: 'regulation', owner_person_id: users.contributor_ra1.personId, description: 'Lets banks lend against stored produce' });

      // The new instrument is now a place this person may put a milestone or an activity.
      const milestone = await newRecord(users.contributor_ra1, 'contributor', 'milestone', `deliverable:${instrumentId}`, {
        name: 'Draft regulation shared with the banks',
        milestone_type: 'consultation',
        pathway_stage: 'consultation',
        is_decision_gate: 'false',
        status: 'not_started',
        planned_date: '2027-02-15',
        next_action: 'Send the draft to the banking association',
      });
      expect(milestone.fields).toMatchObject({ scope: 'reform', reform_id: 'RA1', deliverable_id: instrumentId, is_decision_gate: false });
      await sendAndApprove(users, users.contributor_ra1, milestone);
      const milestones = (await client.query<Record<string, unknown>>("select * from milestones where name = 'Draft regulation shared with the banks'")).rows;
      expect(milestones).toHaveLength(1);
      expect(String(milestones[0]!['milestone_id'])).toMatch(/^MS-[0-9]{3}$/);
      expect(milestones[0]).toMatchObject({ scope: 'reform', reform_id: 'RA1', deliverable_id: instrumentId, milestone_type: 'consultation', pathway_stage: 'consultation', is_decision_gate: false });

      const activity = await newRecord(users.contributor_ra1, 'contributor', 'activity', `deliverable:${instrumentId}`, { name: 'Consult the commercial banks', ...PLAN });
      await sendAndApprove(users, users.contributor_ra1, activity);
      const activities = (await client.query<Record<string, unknown>>("select * from activities where name = 'Consult the commercial banks'")).rows;
      expect(activities).toHaveLength(1);
      expect(String(activities[0]!['activity_id'])).toMatch(/^AC-RA1-[0-8][0-9]{3}$/);
      expect(activities[0]).toMatchObject({ deliverable_id: instrumentId, status: 'not_started' });

      // The instrument's stage is worked out from the new milestone, like any other (decision 142).
      expect(await count(client, 'select * from v_instruments where deliverable_id = $1 and milestones_total = 1 and next_milestone_id = $2', [instrumentId, milestones[0]!['milestone_id']])).toBe(1);
    });
  });

  it('a milestone straight under the reform names no instrument', async () => {
    await withUsers(client, async (users) => {
      const row = await newRecord(users.lead_ra1, 'reform_lead', 'milestone', 'reform:RA1', { name: 'Reform road map agreed with the central bank', owner_institution: 'BCC', status: 'not_started', planned_date: '2027-01-20', next_action: 'Circulate the road map' });
      await sendAndApprove(users, users.lead_ra1, row, users.programme_admin);
      const { rows } = await client.query<Record<string, unknown>>("select * from milestones where name = 'Reform road map agreed with the central bank'");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ scope: 'reform', reform_id: 'RA1', deliverable_id: null, owner_institution: 'BCC' });
    });
  });

  it('a parent in another reform is not offered, and a row that names one anyway is refused by the gate and at approval (B11)', async () => {
    await withUsers(client, async (users) => {
      await addWorkstream(client, 'WS-RA2-80', 'RA2', { owner_institution: 'ARCA' });
      await addDeliverable(client, 'DL-RA2-800', 'WS-RA2-80');
      await expect(newRecord(users.contributor_ra1, 'contributor', 'deliverable', 'workstream:WS-RA2-80', { name: 'An instrument in a reform that is not theirs', ...PLAN })).rejects.toThrow(/not offered/);

      const crafted: [Addable, Record<string, unknown>][] = [
        ['workstream', { reform_id: 'RA2', name: 'A workstream in a reform that is not theirs', workstream_type: 'policy_framework', owner_institution: 'ARCA' }],
        ['deliverable', { workstream_id: 'WS-RA2-80', name: 'An instrument in a reform that is not theirs' }],
        ['activity', { deliverable_id: 'DL-RA2-800', name: 'An activity in a reform that is not theirs' }],
        ['milestone', { scope: 'reform', reform_id: 'RA2', deliverable_id: 'DL-RA2-800', name: 'A milestone in a reform that is not theirs', planned_date: '2027-02-15' }],
        // A milestone that says RA1 but sits under an instrument of RA2 touches both reforms.
        ['milestone', { scope: 'reform', reform_id: 'RA1', deliverable_id: 'DL-RA2-800', name: 'A milestone that claims the wrong reform', planned_date: '2027-02-15' }],
      ];
      for (const [entity, fields] of crafted) {
        const row: PayloadRow = { entity, op: 'create', fields: { status: 'not_started', next_action: 'Nothing, it should not be saved', ...fields } };
        const id = await submitDraft(client, users.contributor_ra1, [row]);
        const run = await gate(id, users.contributor_ra1);
        expect(run.result.outcome, entity).toBe('reject');
        expect(run.result.findings.map((f) => f.ruleId), entity).toContain('B11');

        const forced = await submitDraft(client, users.contributor_ra1, [row]);
        await passGate(client, forced, users.contributor_ra1);
        await actAs(client, users.programme_admin);
        expect((await expectFailure(client, APPROVE, [forced, null, false])).message, entity).toMatch(/^B11/);
      }
      await actAsServer(client);
      expect(await count(client, "select * from v_delivery_items where name like '%that is not theirs' or name like '%claims the wrong reform'")).toBe(0);
    });
  });

  it('a parent that does not exist is refused (B03)', async () => {
    await withUsers(client, async (users) => {
      const row: PayloadRow = { entity: 'deliverable', op: 'create', fields: { workstream_id: 'WS-RA1-89', name: 'An instrument under a workstream nobody has', status: 'not_started' } };
      const id = await submitDraft(client, users.programme_admin, [row]);
      const run = await gate(id, users.programme_admin);
      expect(run.result.findings.filter((f) => f.field === 'workstream_id').map((f) => f.ruleId)).toEqual(['B03']);
      const forced = await submitDraft(client, users.programme_admin, [row]);
      await passGate(client, forced, users.programme_admin);
      await actAs(client, users.programme_admin_2);
      expect((await expectFailure(client, APPROVE, [forced, null, false])).message).toMatch(/^B03/);
    });
  });

  it('the person who added a record cannot approve it', async () => {
    await withUsers(client, async (users) => {
      await structure();
      const row = await newRecord(users.lead_ra1, 'reform_lead', 'activity', 'deliverable:DL-RA1-800', { name: 'An activity its author would like to approve', ...PLAN });
      const id = await submitDraft(client, users.lead_ra1, [row]);
      expect((await gate(id, users.lead_ra1)).result.outcome).toBe('pass');
      await actAs(client, users.lead_ra1);
      expect((await expectFailure(client, APPROVE, [id, null, false])).message).toMatch(/^W04/);
      await actAsServer(client);
      expect(await count(client, "select * from activities where name = 'An activity its author would like to approve'")).toBe(0);
    });
  });
});

/** The row the update card sends when these fields are typed over what is stored. */
async function cardChange(entity: DeliveryEntity, table: string, key: string, id: string, answers: Record<string, string>): Promise<PayloadRow> {
  await actAsServer(client);
  const { rows } = await client.query<{ record: Record<string, unknown>; version: string }>(`select to_jsonb(t) as record, t.updated_at::text as version from ${table} t where ${key} = $1`, [id]);
  const values = Object.fromEntries(Object.entries(answers).map(([field, raw]) => [field, formValue(field, raw)]));
  return buildUpdateRow({ entity, id, record: rows[0]!.record, version: rows[0]!.version }, values, cardFields(entity, true)) as PayloadRow;
}

describe('the fields the update card gained', () => {
  it("a workstream's type, name and start date are written through the gate and approval", async () => {
    await withUsers(client, async (users) => {
      await addWorkstream(client, 'WS-RA1-80', 'RA1', { owner_institution: 'BCC', progress_pct: 20, start_date: '2026-07-01', due_date: '2027-06-30', next_action: 'Agree the note' });
      const row = await cardChange('workstream', 'workstreams', 'workstream_id', 'WS-RA1-80', { workstream_type: 'financing_instrument', name: 'Credit guarantees and risk sharing', start_date: '2026-08-01' });
      expect(row.fields).toEqual({ workstream_type: 'financing_instrument', name: 'Credit guarantees and risk sharing', start_date: '2026-08-01' });
      const id = await sendAndApprove(users, users.contributor_ra1, row);
      const { rows } = await client.query<Record<string, unknown>>("select name, workstream_type, start_date::text, status from workstreams where workstream_id = 'WS-RA1-80'");
      expect(rows[0]).toEqual({ name: 'Credit guarantees and risk sharing', workstream_type: 'financing_instrument', start_date: '2026-08-01', status: 'on_track' });
      expect(await count(client, "select * from audit_log where table_name = 'workstreams' and record_id = 'WS-RA1-80' and submission_id = $1 and before ->> 'workstream_type' = 'regulatory_reform' and after ->> 'workstream_type' = 'financing_instrument'", [id])).toBe(1);
    });
  });

  it('a type of workstream that is not on the list is refused by the gate (B04) and by the table', async () => {
    await withUsers(client, async (users) => {
      await addWorkstream(client, 'WS-RA1-80', 'RA1', { owner_institution: 'BCC' });
      const row = await cardChange('workstream', 'workstreams', 'workstream_id', 'WS-RA1-80', { workstream_type: 'strategy' });
      const id = await submitDraft(client, users.contributor_ra1, [row]);
      const run = await gate(id, users.contributor_ra1);
      expect(run.result.outcome).toBe('reject');
      expect(run.result.findings.filter((f) => f.field === 'workstream_type').map((f) => f.ruleId)).toEqual(['B04']);

      const forced = await submitDraft(client, users.contributor_ra1, [row]);
      await passGate(client, forced, users.contributor_ra1);
      await actAs(client, users.lead_ra1);
      expect((await expectFailure(client, APPROVE, [forced, null, false])).message).toMatch(/workstreams_workstream_type_check/);
      await actAsServer(client);
      expect(await count(client, "select * from workstreams where workstream_id = 'WS-RA1-80' and workstream_type = 'regulatory_reform'")).toBe(1);
    });
  });

  it("an instrument's name, description and start date; an activity's name and start date", async () => {
    await withUsers(client, async (users) => {
      await structure();
      await addActivity(client, 'AC-RA1-8000', 'DL-RA1-800', { progress_pct: 20, start_date: '2026-07-01', due_date: '2027-03-31', next_action: 'Share the draft' });
      await actAsServer(client);
      await client.query("update deliverables set progress_pct = 40, start_date = '2026-07-01', due_date = '2027-06-30', next_action = 'Complete the parameters', acceptance_criteria = 'Validated by the central bank' where deliverable_id = 'DL-RA1-800'");
      await sendAndApprove(users, users.contributor_ra1, await cardChange('deliverable', 'deliverables', 'deliverable_id', 'DL-RA1-800', { name: 'Credit guarantee regulation', description: 'Sets out who guarantees what', start_date: '2026-08-01' }));
      await sendAndApprove(users, users.contributor_ra1, await cardChange('activity', 'activities', 'activity_id', 'AC-RA1-8000', { name: 'Draft and cost the technical note', start_date: '2026-09-01' }));
      expect((await client.query("select name, description, start_date::text from deliverables where deliverable_id = 'DL-RA1-800'")).rows[0]).toEqual({ name: 'Credit guarantee regulation', description: 'Sets out who guarantees what', start_date: '2026-08-01' });
      expect((await client.query("select name, start_date::text from activities where activity_id = 'AC-RA1-8000'")).rows[0]).toEqual({ name: 'Draft and cost the technical note', start_date: '2026-09-01' });
    });
  });

  it("a milestone's name, type, pathway stage and decision gate; a stage that does not exist is refused", async () => {
    await withUsers(client, async (users) => {
      await structure();
      await addMilestone(client, 'MS-880', 'RA1', { deliverable_id: 'DL-RA1-800', planned_date: '2027-02-15', status: 'not_started', next_action: 'Send the draft' });
      const row = await cardChange('milestone', 'milestones', 'milestone_id', 'MS-880', { name: 'Regulation adopted by the board', milestone_type: 'approval', pathway_stage: 'approval', is_decision_gate: 'true' });
      // A decision gate needs acceptance criteria (rule Q25), so the card sends them with it.
      row.fields = { ...row.fields, acceptance_criteria: 'Board minute recording the adoption' };
      await sendAndApprove(users, users.contributor_ra1, row);
      expect((await client.query("select name, milestone_type, pathway_stage, is_decision_gate from milestones where milestone_id = 'MS-880'")).rows[0]).toEqual({ name: 'Regulation adopted by the board', milestone_type: 'approval', pathway_stage: 'approval', is_decision_gate: true });

      const bad = await cardChange('milestone', 'milestones', 'milestone_id', 'MS-880', { pathway_stage: 'somewhere', milestone_type: 'ceremony' });
      const id = await submitDraft(client, users.contributor_ra1, [bad]);
      const run = await gate(id, users.contributor_ra1);
      expect(run.result.outcome).toBe('reject');
      expect(run.result.findings.filter((f) => f.severity === 'error').map((f) => `${f.ruleId} ${f.field}`).sort()).toEqual(['B04 milestone_type', 'B04 pathway_stage']);
    });
  });
});
