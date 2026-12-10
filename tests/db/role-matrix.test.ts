// The role and access matrix of docs/manuals/admin-guide.md section 5 (deliverable D6), proved
// cell by cell: what each of the seven roles reads and changes, table by table. The database is
// the gatekeeper (CLAUDE.md rule 1), so every test acts as the role through the same database
// role and sign-in claims the app uses, and never trusts a page.
//
// The second half proves the PROPOSED widening for institutional viewers (migration 0038, open
// question 51, decision 149): the risks, decisions, actions and evidence entries of their own
// reforms, with no person's name, no internal note and no file they may not open.
//
// Every record is the test's own, added inside a transaction that is rolled back (decision 141).
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { actAs, actAsServer, addActivity, addDecision, addDeliverable, addMilestone, addRisk, addWorkstream, count, expectFailure, type TestUser, type UserKey, withUsers } from './harness';

let client: pg.Client;
let firstColumn: Record<string, string>;

beforeAll(async () => {
  client = await connect(databaseUrl());
  const { rows } = await client.query<{ table_name: string; column_name: string }>(
    "select table_name, column_name from information_schema.columns where table_schema = 'public' and ordinal_position = 1",
  );
  firstColumn = Object.fromEntries(rows.map((r) => [r.table_name, r.column_name]));
});

afterAll(async () => {
  await client?.end();
});

const STAFF: UserKey[] = ['super_admin', 'programme_admin', 'lead_ra1', 'contributor_ra1', 'merl', 'viewer'];
const ADMINS: UserKey[] = ['super_admin', 'programme_admin'];
const EVERYONE: UserKey[] = [...STAFF, 'counterpart_ra1'];
const NOT_SUPER: UserKey[] = EVERYONE.filter((key) => key !== 'super_admin');

// Tables and views every member of programme staff reads in full.
const STAFF_READS = [
  'reforms', 'workstreams', 'deliverables', 'activities', 'milestones', 'reform_stages', 'schedule_changes',
  'risks', 'risk_links', 'decisions', 'decision_links', 'actions', 'evidence_items', 'evidence_links',
  'adaptations', 'adaptation_links', 'readiness_assessments', 'governance_raci', 'reviews', 'escalations', 'dependencies',
  'indicators', 'indicator_reform_links', 'indicator_values', 'disaggregation_facts', 'learning_log',
  'reform_status_snapshots', 'publications', 'reporting_periods', 'institutions', 'people', 'review_packs',
  'v_delivery_items', 'v_delivery_flags', 'v_instruments', 'v_reform_summary', 'v_readiness', 'v_stage_gates',
  'v_risk_register', 'v_decision_log', 'v_action_list', 'v_evidence_register',
];
// Of those, the ones this file adds a row to, so "reads them all" never passes on an empty table.
const HAS_TEST_ROWS = [
  'workstreams', 'deliverables', 'activities', 'milestones', 'risks', 'risk_links', 'decisions', 'decision_links', 'actions',
  'evidence_items', 'evidence_links', 'adaptations', 'adaptation_links', 'readiness_assessments', 'governance_raci', 'reviews',
  'escalations', 'dependencies', 'people', 'v_risk_register', 'v_decision_log', 'v_action_list', 'v_evidence_register',
];
// Closed to an institutional viewer, whatever their scope.
const CLOSED_TO_COUNTERPARTS = [
  'risks', 'decisions', 'actions', 'adaptations', 'adaptation_links', 'readiness_assessments', 'governance_raci', 'reviews',
  'escalations', 'dependencies', 'indicators', 'indicator_reform_links', 'indicator_values', 'disaggregation_facts', 'learning_log',
  'reform_status_snapshots', 'publications', 'reporting_periods', 'institutions', 'people', 'review_packs', 'v_readiness',
  'submissions', 'dq_runs', 'dq_findings', 'upload_batches', 'evidence_uploads', 'audit_log', 'access_events', 'log_retention', 'error_log', 'job_runs', 'job_schedules',
  'rate_limit_counters',
];
// Business tables only a super administrator writes directly (everyone else sends an update).
const DIRECT_WRITE_SUPER_ONLY = [
  'reforms', 'workstreams', 'deliverables', 'activities', 'milestones', 'reform_stages', 'risks', 'risk_links', 'decisions',
  'decision_links', 'actions', 'adaptations', 'adaptation_links', 'evidence_items', 'evidence_links', 'indicators',
  'indicator_reform_links', 'indicator_values', 'readiness_assessments', 'governance_raci', 'reviews', 'escalations',
  'dependencies', 'lookup_values', 'pathway_stages', 'institutions', 'reporting_periods', 'dq_rulesets', 'submission_entities',
];
// Written by nobody through the API, not even a super administrator: the server only.
const SERVER_ONLY_WRITES = ['audit_log', 'access_events', 'error_log', 'job_runs', 'job_schedules', 'notification_log', 'dq_runs', 'dq_findings', 'upload_batches', 'evidence_uploads', 'schedule_changes', 'rate_limit_counters'];

const insert = (table: string, record: Record<string, unknown>) => {
  const columns = Object.keys(record);
  return client.query(`insert into ${table} (${columns.join(', ')}) select ${columns.join(', ')} from jsonb_populate_record(null::${table}, $1)`, [JSON.stringify(record)]);
};

/**
 * The same records in RA1 and in RA2, so "their own reform" and "another reform" are both there:
 * delivery items, risks, decisions, actions and evidence, each with the fields an institutional
 * viewer must not read filled in. Leaves the connection acting as the server.
 */
async function addRecords(): Promise<void> {
  for (const reform of ['RA1', 'RA2']) {
    await addWorkstream(client, `WS-${reform}-80`, reform, { owner_institution: `Test institution ${reform}` });
    await addDeliverable(client, `DL-${reform}-800`, `WS-${reform}-80`);
    await addActivity(client, `AC-${reform}-8000`, `DL-${reform}-800`);
  }
  await addMilestone(client, 'MS-801', 'RA1');
  await addMilestone(client, 'MS-802', 'RA2');
  await addMilestone(client, 'MS-803', null);

  const riskSecrets = { owner_text: 'Named Risk Owner', source: 'Internal source note', mitigation: 'Shared mitigation', likelihood: 5, impact: 4 };
  await addRisk(client, 'RK-811', ['RA1'], riskSecrets);
  await addRisk(client, 'RK-812', ['RA2'], riskSecrets);
  await addRisk(client, 'RK-813', ['RA1', 'RA2'], riskSecrets);
  await addRisk(client, 'RK-814', [], riskSecrets);
  // Linked to an item in RA1, not to the reform itself.
  await addRisk(client, 'RK-815', [], riskSecrets);
  await insert('risk_links', { risk_id: 'RK-815', object_type: 'milestone', object_id: 'MS-801' });

  const decisionSecrets = { decision_maker: 'Named Decision Maker', follow_up_owner_text: 'Named Follow-up Owner', decision_body: 'Test steering committee', reason: 'Shared reason' };
  await addDecision(client, 'DC-811', ['RA1'], decisionSecrets);
  await addDecision(client, 'DC-812', ['RA2'], decisionSecrets);
  await addDecision(client, 'DC-814', [], decisionSecrets);

  const action = (id: string, sourceType: string, sourceId: string | null) =>
    insert('actions', { action_id: id, source_type: sourceType, source_id: sourceId, description: `Test action ${id}`, owner_institution: 'Test ministry', comments: 'Internal comment', due_date: '2027-01-05', status: 'open' });
  await action('AN-8811', 'decision', 'DC-811');
  await action('AN-8812', 'decision', 'DC-812');
  await action('AN-8813', 'risk', 'RK-811');
  // A review's action that names an instrument, as six of the seeded actions do (open question 61).
  await action('AN-8814', 'review', 'DL-RA1-800');
  await action('AN-8815', 'review', 'DL-RA2-800');
  await action('AN-8816', 'other', null);
  await action('AN-8817', 'decision', 'DC-814');

  const evidence = async (id: string, access: string, objectType: string, objectId: string, fields: Record<string, unknown> = {}) => {
    await insert('evidence_items', {
      evidence_id: id, title: `Test evidence ${id}`, evidence_type: 'report', evidence_date: '2026-11-02', source_institution: 'Test ministry', access_level: access,
      file_path: `evidence/2026/${id}.pdf`, external_url: 'https://example.org/internal', reference_text: 'Internal reference', uploaded_by_text: 'Named Uploader', ...fields,
    });
    await insert('evidence_links', { evidence_id: id, object_type: objectType, object_id: objectId });
  };
  await evidence('EV-9811', 'restricted', 'milestone', 'MS-801');
  await evidence('EV-9812', 'restricted', 'milestone', 'MS-802');
  await evidence('EV-9813', 'external', 'milestone', 'MS-801');
  await evidence('EV-9814', 'public', 'milestone', 'MS-802');
  await evidence('EV-9815', 'internal', 'milestone', 'MS-801');
  await evidence('EV-9816', 'restricted', 'milestone', 'MS-801', { validation_status: 'rejected', rejection_reason: 'Internal reason' });
  await evidence('EV-9817', 'restricted', 'decision', 'DC-811');
  await evidence('EV-9818', 'restricted', 'risk', 'RK-812');
  await evidence('EV-9819', 'external', 'milestone', 'MS-802');

  // One row in each table that stays with programme staff.
  await insert('adaptations', { adaptation_id: 'AD-811', trigger_event: 'Test trigger', change_requested: 'Test change' });
  await insert('adaptation_links', { adaptation_id: 'AD-811', object_type: 'reform', object_id: 'RA1' });
  await insert('readiness_assessments', { readiness_id: 'RD-811', reform_id: 'RA1', assessment_date: '2026-11-02', assessor: 'Test assessor' });
  await insert('governance_raci', { raci_id: 'T-811', reform_id: 'RA1', activity: 'Test activity' });
  await insert('reviews', { review_type: 'monthly_pillar_review', review_date: '2026-12-01', title: 'Test review' });
  await insert('escalations', { object_type: 'milestone', object_id: 'MS-801', level: 3, reason: 'Test escalation' });
  await insert('dependencies', { from_type: 'milestone', from_id: 'MS-801', to_type: 'milestone', to_id: 'MS-802', dependency_type: 'informs' });
}

/** Another account, beside the nine fixtures: a counterpart of another reform, or of none. */
async function addCounterpart(reformIds: string[]): Promise<TestUser> {
  await actAsServer(client);
  const authId = randomUUID();
  const email = `counterpart-${authId.slice(0, 8)}@test.invalid`;
  const person = await client.query<{ person_id: string }>('insert into people (full_name, email) values ($1, $2) returning person_id', ['Test counterpart', email]);
  const personId = person.rows[0]!.person_id;
  const user = await client.query<{ user_id: string }>("insert into app_users (auth_user_id, person_id, email, app_role) values ($1, $2, $3, 'viewer_counterpart') returning user_id", [authId, personId, email]);
  const userId = user.rows[0]!.user_id;
  for (const reformId of reformIds) await client.query('insert into user_reform_scope (user_id, reform_id) values ($1, $2)', [userId, reformId]);
  return { key: 'counterpart_ra1', userId, personId, authId };
}

/** How many rows a statement changed; none when the database refuses it outright. */
async function rowsChanged(sql: string): Promise<number> {
  await client.query('savepoint rows_changed');
  try {
    const result = await client.query(sql);
    await client.query('release savepoint rows_changed');
    return result.rowCount ?? 0;
  } catch {
    await client.query('rollback to savepoint rows_changed');
    return 0;
  }
}

const ids = async (sql: string, params: unknown[] = []) => (await client.query<{ id: string }>(sql, params)).rows.map((r) => r.id).sort();
const serverCounts = async (tables: string[]) => {
  await actAsServer(client);
  const counts: Record<string, number> = {};
  for (const table of tables) counts[table] = await count(client, `select 1 from ${table}`);
  return counts;
};

describe('programme staff read everything (six roles)', () => {
  it.each(STAFF)('%s reads every row of every programme table and view', async (key) => {
    await withUsers(client, async (users) => {
      await addRecords();
      const all = await serverCounts(STAFF_READS);
      for (const table of HAS_TEST_ROWS) expect(all[table], table).toBeGreaterThan(0);
      await actAs(client, users[key]);
      for (const table of STAFF_READS) expect(await count(client, `select 1 from ${table}`), `${key} ${table}`).toBe(all[table]);
      // Including what belongs to another reform than theirs, and to none.
      expect(await ids("select risk_id as id from risks where risk_id like 'RK-81_'")).toEqual(['RK-811', 'RK-812', 'RK-813', 'RK-814', 'RK-815']);
      expect(await ids("select action_id as id from actions where action_id like 'AN-881_'")).toHaveLength(7);
      expect(await ids("select evidence_id as id from evidence_items where evidence_id like 'EV-981_'")).toHaveLength(9);
    });
  });

  it.each(STAFF)('%s reads the named person and the file path, which institutional viewers do not', async (key) => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users[key]);
      const risk = await client.query("select owner_text from v_risk_register where risk_id = 'RK-812'");
      expect(risk.rows).toEqual([{ owner_text: 'Named Risk Owner' }]);
      const decision = await client.query("select decision_maker, follow_up_owner_text from v_decision_log where decision_id = 'DC-812'");
      expect(decision.rows).toEqual([{ decision_maker: 'Named Decision Maker', follow_up_owner_text: 'Named Follow-up Owner' }]);
      const evidence = await client.query("select has_file from v_evidence_register where evidence_id = 'EV-9812'");
      expect(evidence.rows).toEqual([{ has_file: true }]);
      expect(await count(client, "select 1 from evidence_items where evidence_id = 'EV-9812' and file_path is not null")).toBe(1);
      // The counterpart functions give staff nothing: they read the tables themselves.
      for (const fn of ['counterpart_risks', 'counterpart_decisions', 'counterpart_actions', 'counterpart_evidence']) expect(await count(client, `select 1 from ${fn}()`), fn).toBe(0);
    });
  });
});

describe('administrators only: the audit log, errors and jobs', () => {
  it.each(EVERYONE)('%s reads them only if an administrator', async (key) => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await insert('error_log', { reference: 'E-TEST01', source: 'request', message: 'Test error' });
      await insert('job_runs', { job: 'nightly', run_for: '2026-11-02', triggered_by: 'admin', status: 'succeeded' });
      await client.query("select log_access_event('sign_in', $1)", [users.contributor_ra1.userId]);
      const all = await serverCounts(['audit_log', 'access_events', 'log_retention', 'error_log', 'job_runs', 'job_schedules']);
      for (const table of Object.keys(all)) expect(all[table], table).toBeGreaterThan(0);
      await actAs(client, users[key]);
      for (const table of Object.keys(all)) expect(await count(client, `select 1 from ${table}`), `${key} ${table}`).toBe(ADMINS.includes(key) ? all[table] : 0);
    });
  });
});

describe('notices: each person their own, administrators everyone\'s', () => {
  it.each(EVERYONE)('%s reads their own notices only, unless an administrator', async (key) => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      // A notice about a milestone, not a risk: no notice about a risk is ever recorded for a counterpart (decision 91).
      for (const personId of new Set([users[key].personId, users.contributor_ra1.personId, users.viewer.personId])) {
        await insert('notification_log', { kind: 'due_soon', person_id: personId, channel: 'in_app', object_type: 'milestone', object_id: 'MS-801', subject: 'Matrix notice' });
      }
      const all = await count(client, "select 1 from notification_log where subject = 'Matrix notice'");
      const own = await count(client, "select 1 from notification_log where subject = 'Matrix notice' and person_id = $1", [users[key].personId]);
      await actAs(client, users[key]);
      expect(await count(client, "select 1 from notification_log where subject = 'Matrix notice'"), key).toBe(ADMINS.includes(key) ? all : own);
      expect(own).toBeGreaterThan(0);
    });
  });
});

describe('everyone with an account reads the lists of labels, stage names, rule sets and entity list', () => {
  const OPEN_TO_ALL = ['lookup_values', 'pathway_stages', 'dq_rulesets', 'submission_entities'];

  // The fixture accounts have no invited_at and no last_sign_in_at. Before migration 0037 the
  // rule "me() is not null" counted such an account as nobody (open question 55).
  it.each(EVERYONE)('%s reads all four, also with the optional account columns empty', async (key) => {
    await withUsers(client, async (users) => {
      const all = await serverCounts(OPEN_TO_ALL);
      const account = await client.query<{ invited_at: string | null; last_sign_in_at: string | null }>('select invited_at, last_sign_in_at from app_users where user_id = $1', [users[key].userId]);
      expect(account.rows).toEqual([{ invited_at: null, last_sign_in_at: null }]);
      await actAs(client, users[key]);
      for (const table of OPEN_TO_ALL) {
        expect(all[table], table).toBeGreaterThan(0);
        expect(await count(client, `select 1 from ${table}`), `${key} ${table}`).toBe(all[table]);
      }
    });
  });

  it('nobody else does: no account, or an account that is turned off', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, randomUUID());
      for (const table of OPEN_TO_ALL) expect(await count(client, `select 1 from ${table}`), `stranger ${table}`).toBe(0);
      await actAsServer(client);
      await client.query('update app_users set is_active = false where user_id = $1', [users.counterpart_ra1.userId]);
      await actAs(client, users.counterpart_ra1);
      for (const table of OPEN_TO_ALL) expect(await count(client, `select 1 from ${table}`), `turned off ${table}`).toBe(0);
    });
  });
});

describe('an institutional viewer reads their own reforms only', () => {
  it('delivery items: their reform and programme-wide milestones, not another reform', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      expect(await ids('select reform_id as id from reforms')).toEqual(['RA1']);
      expect(await ids("select workstream_id as id from workstreams where workstream_id like 'WS-RA_-80'")).toEqual(['WS-RA1-80']);
      expect(await ids("select deliverable_id as id from deliverables where deliverable_id like 'DL-RA_-800'")).toEqual(['DL-RA1-800']);
      expect(await ids("select activity_id as id from activities where activity_id like 'AC-RA_-8000'")).toEqual(['AC-RA1-8000']);
      expect(await ids("select milestone_id as id from milestones where milestone_id in ('MS-801', 'MS-802', 'MS-803')")).toEqual(['MS-801', 'MS-803']);
      expect(await count(client, "select 1 from reform_stages where reform_id <> 'RA1'")).toBe(0);
      expect(await count(client, "select 1 from v_delivery_flags where reform_id is distinct from 'RA1' and reform_id is not null")).toBe(0);
      expect(await ids("select deliverable_id as id from v_instruments where deliverable_id like 'DL-RA_-800'")).toEqual(['DL-RA1-800']);
    });
  });

  it('nothing at all from the tables kept for programme staff and for each person', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      for (const table of CLOSED_TO_COUNTERPARTS) expect(await count(client, `select 1 from ${table}`), table).toBe(0);
    });
  });

  it('the same closed tables for a counterpart of another reform and of none', async () => {
    await withUsers(client, async () => {
      await addRecords();
      for (const scope of [['RA2'], []]) {
        await actAs(client, await addCounterpart(scope));
        for (const table of CLOSED_TO_COUNTERPARTS) expect(await count(client, `select 1 from ${table}`), `${scope.join()} ${table}`).toBe(0);
      }
    });
  });
});

describe('PROPOSED (migration 0038): risks, decisions, actions and evidence entries of their own reforms', () => {
  const RISKS = "select risk_id as id from v_risk_register where risk_id like 'RK-81_'";
  const DECISIONS = "select decision_id as id from v_decision_log where decision_id like 'DC-81_'";
  const ACTIONS = "select action_id as id from v_action_list where action_id like 'AN-881_'";
  const EVIDENCE = "select evidence_id as id from v_evidence_register where evidence_id like 'EV-981_'";

  it('a counterpart of RA1 reads what is linked to RA1, and nothing linked only to RA2 or to no reform', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      // RK-813 is linked to both reforms; RK-815 to a milestone of RA1.
      expect(await ids(RISKS)).toEqual(['RK-811', 'RK-813', 'RK-815']);
      expect(await ids(DECISIONS)).toEqual(['DC-811']);
      // From their decision, their risk and their instrument; not from RA2's, a decision of no reform, or nothing.
      expect(await ids(ACTIONS)).toEqual(['AN-8811', 'AN-8813', 'AN-8814']);
      // Restricted on their milestone and on their decision (entries), external on their milestone
      // and public anywhere (as before). Not: RA2's restricted or external, anything marked
      // internal, anything rejected, or evidence of an RA2 risk.
      expect(await ids(EVIDENCE)).toEqual(['EV-9811', 'EV-9813', 'EV-9814', 'EV-9817']);
    });
  });

  it('the evidence helper a signed-in person can call answers only about links in their own reforms', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      const shared = async (type: string, id: string, evidence: string) =>
        (await client.query<{ ok: boolean }>('select evidence_shared_in_my_reforms($1, $2, $3) as ok', [type, id, evidence])).rows[0]!.ok;
      // Their own milestone's restricted entry.
      expect(await shared('milestone', 'MS-801', 'EV-9811')).toBe(true);
      // Another reform's link, and their own milestone paired with another reform's entry: the
      // same "no" as for an entry that does not exist, so nothing is learnt about what exists.
      expect(await shared('milestone', 'MS-802', 'EV-9812')).toBe(false);
      expect(await shared('milestone', 'MS-801', 'EV-9812')).toBe(false);
      expect(await shared('milestone', 'MS-801', 'EV-0000')).toBe(false);
      // Internal, and rejected restricted, evidence on their own milestone.
      expect(await shared('milestone', 'MS-801', 'EV-9815')).toBe(false);
      expect(await shared('milestone', 'MS-801', 'EV-9816')).toBe(false);
      // No helper is left that answers about an entry by its ID alone.
      expect(await count(client, "select 1 from pg_proc where proname = 'evidence_entry_shared'")).toBe(0);
    });
  });

  it('a counterpart of RA2 reads the mirror image', async () => {
    await withUsers(client, async () => {
      await addRecords();
      await actAs(client, await addCounterpart(['RA2']));
      expect(await ids(RISKS)).toEqual(['RK-812', 'RK-813']);
      expect(await ids(DECISIONS)).toEqual(['DC-812']);
      expect(await ids(ACTIONS)).toEqual(['AN-8812', 'AN-8815']);
      expect(await ids(EVIDENCE)).toEqual(['EV-9812', 'EV-9814', 'EV-9818', 'EV-9819']);
    });
  });

  it('a counterpart with no reform reads none of them (public evidence apart, as before)', async () => {
    await withUsers(client, async () => {
      await addRecords();
      await actAs(client, await addCounterpart([]));
      expect(await ids(RISKS)).toEqual([]);
      expect(await ids(DECISIONS)).toEqual([]);
      expect(await ids(ACTIONS)).toEqual([]);
      expect(await ids(EVIDENCE)).toEqual(['EV-9814']);
      for (const table of ['risk_links', 'decision_links', 'evidence_links', 'reforms', 'v_reform_summary']) expect(await count(client, `select 1 from ${table}`), table).toBe(0);
    });
  });

  it('the scope decides, not the role: taking the reform away takes the records away', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAsServer(client);
      await client.query('delete from user_reform_scope where user_id = $1', [users.counterpart_ra1.userId]);
      await actAs(client, users.counterpart_ra1);
      expect(await ids(RISKS)).toEqual([]);
      expect(await ids(DECISIONS)).toEqual([]);
      expect(await ids(ACTIONS)).toEqual([]);
    });
  });

  it('links: only those that point into their reforms, so another reform is never named', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      const riskLinks = await client.query<{ risk_id: string; object_id: string }>("select risk_id, object_id from risk_links where risk_id like 'RK-81_' order by 1, 2");
      expect(riskLinks.rows).toEqual([
        { risk_id: 'RK-811', object_id: 'RA1' },
        { risk_id: 'RK-813', object_id: 'RA1' },
        { risk_id: 'RK-815', object_id: 'MS-801' },
      ]);
      expect(await count(client, "select 1 from risk_links where object_id = 'RA2'")).toBe(0);
      expect(await ids("select decision_id as id from decision_links where decision_id like 'DC-81_'")).toEqual(['DC-811']);
      expect(await count(client, "select 1 from decision_links where object_id = 'RA2'")).toBe(0);
      // Not the links of evidence marked internal (EV-9815) or rejected (EV-9816): they would say such a document exists.
      expect(await ids("select evidence_id as id from evidence_links where evidence_id like 'EV-981_'")).toEqual(['EV-9811', 'EV-9813', 'EV-9817']);
    });
  });

  it('no person, no internal note: the tables stay closed and the views hold the shared columns only', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      for (const table of ['risks', 'decisions', 'actions']) expect(await count(client, `select 1 from ${table}`), table).toBe(0);
      const text = async (sql: string) => JSON.stringify((await client.query(sql)).rows);
      const everything = [
        await text("select * from v_risk_register where risk_id like 'RK-81_'"),
        await text("select * from v_decision_log where decision_id like 'DC-81_'"),
        await text("select * from v_action_list where action_id like 'AN-881_'"),
        await text("select * from v_evidence_register where evidence_id like 'EV-981_'"),
        await text('select * from counterpart_risks()'),
        await text('select * from counterpart_decisions()'),
        await text('select * from counterpart_actions()'),
        await text('select * from counterpart_evidence()'),
      ].join('\n');
      for (const secret of ['Named Risk Owner', 'Internal source note', 'Named Decision Maker', 'Named Follow-up Owner', 'Internal comment', 'Named Uploader', 'Internal reference', 'example.org', 'evidence/2026', 'Internal reason']) {
        expect(everything, secret).not.toContain(secret);
      }
      // What they do get: the content, the institution and the body that decided.
      for (const shared of ['Shared mitigation', 'Shared reason', 'Test steering committee', 'Test ministry', 'Test evidence EV-9811']) expect(everything, shared).toContain(shared);
      const risk = await client.query("select owner_person_id, owner_text from v_risk_register where risk_id = 'RK-811'");
      expect(risk.rows).toEqual([{ owner_person_id: null, owner_text: null }]);
      expect(await count(client, 'select 1 from people')).toBe(0);
    });
  });

  it('a file is opened only where its access level allows: restricted evidence gives the entry and no path', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      const register = await client.query<{ id: string; has_file: boolean; access_level: string }>(
        "select evidence_id as id, has_file, access_level from v_evidence_register where evidence_id like 'EV-981_' order by 1",
      );
      expect(register.rows).toEqual([
        { id: 'EV-9811', has_file: false, access_level: 'restricted' },
        { id: 'EV-9813', has_file: true, access_level: 'external' },
        { id: 'EV-9814', has_file: true, access_level: 'public' },
        { id: 'EV-9817', has_file: false, access_level: 'restricted' },
      ]);
      // The query the file link runs (src/pages/evidence/[id].ts): no row, so no signed link.
      for (const id of ['EV-9811', 'EV-9817', 'EV-9812', 'EV-9815', 'EV-9816']) {
        expect(await count(client, 'select file_path, title from evidence_items where evidence_id = $1', [id]), id).toBe(0);
      }
      expect(await count(client, "select file_path from evidence_items where evidence_id = 'EV-9813'")).toBe(1);
    });
  });

  it('the reform summary counts the risks and decisions they can read', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAsServer(client);
      const all = await client.query<{ risks_open: string; risks_high: string; decisions_open: string }>("select risks_open, risks_high, decisions_open from v_reform_summary where reform_id = 'RA1'");
      await actAs(client, users.counterpart_ra1);
      const theirs = await client.query<{ reform_id: string; risks_open: string; risks_high: string; decisions_open: string }>('select reform_id, risks_open, risks_high, decisions_open from v_reform_summary');
      expect(theirs.rows).toEqual([{ reform_id: 'RA1', ...all.rows[0] }]);
      // Two of this test's risks are linked to the reform RA1 and score 20; one decision is open.
      expect(Number(theirs.rows[0]!.risks_high)).toBeGreaterThanOrEqual(2);
      expect(Number(theirs.rows[0]!.decisions_open)).toBeGreaterThanOrEqual(1);
    });
  });

  it('a closed risk and an implemented decision are read too, as records, with their status', async () => {
    await withUsers(client, async (users) => {
      await addRisk(client, 'RK-821', ['RA1'], { status: 'closed' });
      await addDecision(client, 'DC-821', ['RA1'], { status: 'implemented' });
      await actAs(client, users.counterpart_ra1);
      expect((await client.query("select status from v_risk_register where risk_id = 'RK-821'")).rows).toEqual([{ status: 'closed' }]);
      expect((await client.query("select status from v_decision_log where decision_id = 'DC-821'")).rows).toEqual([{ status: 'implemented' }]);
    });
  });

  it('the pages\' own queries run for a counterpart: owner and people joins give nothing, never an error', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      const risks = await client.query<{ risk_id: string; owner: string | null; reforms: string[] }>(
        `select k.risk_id, coalesce(p.full_name, k.owner_text) as owner,
                coalesce((select array_agg(l.object_id order by l.object_id) from risk_links l where l.risk_id = k.risk_id and l.object_type = 'reform'), '{}') as reforms
           from v_risk_register k left join people p on p.person_id = k.owner_person_id
          where k.status <> 'closed' and k.inherent_score >= 15 and k.risk_id like 'RK-81_' order by k.risk_id`,
      );
      expect(risks.rows).toEqual([
        { risk_id: 'RK-811', owner: null, reforms: ['RA1'] },
        { risk_id: 'RK-813', owner: null, reforms: ['RA1'] },
        { risk_id: 'RK-815', owner: null, reforms: [] },
      ]);
      const decisions = await client.query<{ decision_id: string; owner: string | null; decision_maker: string | null; decision_body: string | null }>(
        `select x.decision_id, coalesce(p.full_name, x.follow_up_owner_text) as owner, x.decision_maker, x.decision_body
           from v_decision_log x left join people p on p.person_id = x.follow_up_owner_person_id where x.decision_id like 'DC-81_'`,
      );
      expect(decisions.rows).toEqual([{ decision_id: 'DC-811', owner: null, decision_maker: null, decision_body: 'Test steering committee' }]);
      const actions = await client.query<{ action_id: string; owner: string | null; institution: string | null }>(
        `select a.action_id, p.full_name as owner, nullif(btrim(a.owner_institution), '') as institution
           from v_action_list a left join people p on p.person_id = a.owner_person_id where a.action_id like 'AN-881_' order by 1`,
      );
      expect(actions.rows.map((a) => [a.action_id, a.owner, a.institution])).toEqual([
        ['AN-8811', null, 'Test ministry'],
        ['AN-8813', null, 'Test ministry'],
        ['AN-8814', null, 'Test ministry'],
      ]);
      const evidence = await client.query<{ evidence_id: string; has_file: boolean }>(
        `select e.evidence_id, e.has_file from evidence_links l join v_evidence_register e on e.evidence_id = l.evidence_id
          where l.object_type = 'milestone' and l.object_id = 'MS-801' order by 1`,
      );
      expect(evidence.rows).toEqual([
        { evidence_id: 'EV-9811', has_file: false },
        { evidence_id: 'EV-9813', has_file: true },
      ]);
      // Staff-only parts of the same pages come back empty, not as an error.
      for (const sql of ['select 1 from adaptations', 'select 1 from governance_raci', 'select 1 from reviews', 'select 1 from escalations where level >= 3']) expect(await count(client, sql), sql).toBe(0);
      expect((await client.query("select max(updated_at) is not null as dated from v_risk_register where status <> 'closed'")).rows).toEqual([{ dated: true }]);
    });
  });
});

describe('writing: nobody but a super administrator changes a record directly', () => {
  it.each(NOT_SUPER)('%s cannot insert, update or delete in any business table', async (key) => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users[key]);
      for (const table of DIRECT_WRITE_SUPER_ONLY) {
        const error = await expectFailure(client, `insert into ${table} default values`);
        expect(error.code, `${key} insert ${table}`).toBe('42501');
        const column = firstColumn[table]!;
        expect((await client.query(`update ${table} set ${column} = ${column}`)).rowCount, `${key} update ${table}`).toBe(0);
        expect((await client.query(`delete from ${table}`)).rowCount, `${key} delete ${table}`).toBe(0);
      }
    });
  });

  it.each(EVERYONE)('%s cannot write the tables the server keeps (audit log, gate runs, notices, jobs)', async (key) => {
    await withUsers(client, async (users) => {
      await actAs(client, users[key]);
      for (const table of SERVER_ONLY_WRITES) {
        const error = await expectFailure(client, `insert into ${table} default values`);
        expect(error.code, `${key} insert ${table}`).toBe('42501');
        const column = firstColumn[table]!;
        // Reading may be allowed (an administrator reads the audit log); changing never is.
        expect(await rowsChanged(`update ${table} set ${column} = ${column}`), `${key} update ${table}`).toBe(0);
        expect(await rowsChanged(`delete from ${table}`), `${key} delete ${table}`).toBe(0);
      }
    });
  });

  it('an institutional viewer changes nothing they can now read, through the views or the functions', async () => {
    await withUsers(client, async (users) => {
      await addRecords();
      await actAs(client, users.counterpart_ra1);
      for (const view of ['v_risk_register', 'v_decision_log', 'v_action_list', 'v_evidence_register']) {
        await expectFailure(client, `update ${view} set status = status`);
        await expectFailure(client, `delete from ${view}`);
      }
      for (const table of ['risks', 'decisions', 'actions', 'evidence_items', 'risk_links', 'decision_links', 'evidence_links']) {
        expect((await client.query(`delete from ${table}`)).rowCount, table).toBe(0);
      }
      await actAsServer(client);
      expect(await count(client, "select 1 from risks where risk_id like 'RK-81_'")).toBe(5);
      expect(await count(client, "select 1 from risk_links where risk_id like 'RK-81_'")).toBe(5);
    });
  });

  it('only administrators add people and accounts; a programme administrator cannot make a super administrator', async () => {
    // One role at a time, each in its own transaction, so a refused insert cannot hide a later one.
    for (const key of EVERYONE) {
      await withUsers(client, async (users) => {
        // Two people with no account yet, for the accounts tried below.
        await actAsServer(client);
        const spare = await client.query<{ person_id: string }>("insert into people (full_name) values ('Matrix spare one'), ('Matrix spare two') returning person_id");
        const [one, two] = spare.rows.map((r) => r.person_id);
        await actAs(client, users[key]);
        const person = "insert into people (full_name, email) values ('Matrix person', 'matrix-person@test.invalid')";
        const account = 'insert into app_users (person_id, email, app_role) values ($1, $2, $3)';
        if (ADMINS.includes(key)) {
          expect((await client.query(person)).rowCount, key).toBe(1);
          expect((await client.query(account, [one, 'matrix-account@test.invalid', 'viewer_counterpart'])).rowCount, key).toBe(1);
        } else {
          expect((await expectFailure(client, person)).code, key).toBe('42501');
          expect((await expectFailure(client, account, [one, 'matrix-account@test.invalid', 'viewer_counterpart'])).code, key).toBe('42501');
        }
        // U02: only a super administrator makes a super administrator.
        if (key === 'super_admin') expect((await client.query(account, [two, 'matrix-super@test.invalid', 'super_admin'])).rowCount).toBe(1);
        else await expectFailure(client, account, [two, 'matrix-super@test.invalid', 'super_admin']);
      });
    }
  });
});

describe('sending and approving updates, role by role', () => {
  const answer = async (fn: string, user: TestUser, entity: string, reforms: string[]) => {
    await actAsServer(client);
    const { rows } = await client.query<{ ok: boolean }>(`select ${fn}($1, $2, $3) as ok`, [user.userId, entity, reforms]);
    return rows[0]!.ok;
  };

  it('who may send an update for a milestone, an indicator value and evidence', async () => {
    await withUsers(client, async (users) => {
      const send = async (key: UserKey) => ({
        ra1: await answer('user_can_submit', users[key], 'milestone', ['RA1']),
        ra2: await answer('user_can_submit', users[key], 'milestone', ['RA2']),
        programme: await answer('user_can_submit', users[key], 'milestone', []),
        indicator: await answer('user_can_submit', users[key], 'indicator_value', ['RA2']),
      });
      expect(await send('super_admin')).toEqual({ ra1: true, ra2: true, programme: true, indicator: true });
      expect(await send('programme_admin')).toEqual({ ra1: true, ra2: true, programme: true, indicator: true });
      expect(await send('lead_ra1')).toEqual({ ra1: true, ra2: false, programme: false, indicator: false });
      expect(await send('contributor_ra1')).toEqual({ ra1: true, ra2: false, programme: false, indicator: false });
      expect(await send('merl')).toEqual({ ra1: false, ra2: false, programme: false, indicator: true });
      expect(await send('viewer')).toEqual({ ra1: false, ra2: false, programme: false, indicator: false });
      expect(await send('counterpart_ra1')).toEqual({ ra1: false, ra2: false, programme: false, indicator: false });
      expect(await answer('user_can_submit', users.merl, 'evidence_item', ['RA1'])).toBe(true);
    });
  });

  it('who may approve one', async () => {
    await withUsers(client, async (users) => {
      const approve = async (key: UserKey) => ({
        ra1: await answer('user_can_approve_row', users[key], 'milestone', ['RA1']),
        ra2: await answer('user_can_approve_row', users[key], 'milestone', ['RA2']),
        programme: await answer('user_can_approve_row', users[key], 'milestone', []),
        indicator: await answer('user_can_approve_row', users[key], 'indicator_value', ['RA2']),
      });
      expect(await approve('programme_admin')).toEqual({ ra1: true, ra2: true, programme: true, indicator: true });
      expect(await approve('lead_ra1')).toEqual({ ra1: true, ra2: false, programme: false, indicator: false });
      expect(await approve('contributor_ra1')).toEqual({ ra1: false, ra2: false, programme: false, indicator: false });
      expect(await approve('merl')).toEqual({ ra1: false, ra2: false, programme: false, indicator: true });
      expect(await approve('viewer')).toEqual({ ra1: false, ra2: false, programme: false, indicator: false });
      expect(await approve('counterpart_ra1')).toEqual({ ra1: false, ra2: false, programme: false, indicator: false });
    });
  });

  it('an institutional viewer cannot send an update, withdraw one, approve one or enter for someone else', async () => {
    await withUsers(client, async (users) => {
      await actAs(client, users.counterpart_ra1);
      for (const route of ['web_form', 'on_behalf']) {
        const error = await expectFailure(client, "insert into submissions (route, submitted_by, payload) values ($1, $2, '{\"rows\": []}')", [route, users.counterpart_ra1.userId]);
        expect(error.code, route).toBe('42501');
      }
      expect((await client.query("update submissions set status = 'withdrawn'")).rowCount).toBe(0);
      expect((await expectFailure(client, 'select approve_submission($1)', [randomUUID()])).message).toMatch(/^W0[15]/);
      expect(await count(client, 'select 1 from approvable_submissions()')).toBe(0);
    });
  });
});

describe('sign-in rules are unchanged', () => {
  it('administrators need the second step; an institutional viewer does not', async () => {
    await withUsers(client, async (users) => {
      for (const key of ADMINS) {
        await actAs(client, users[key], { aal: 'aal1' });
        expect(await count(client, 'select 1 from reforms'), key).toBe(0);
      }
      await actAs(client, users.counterpart_ra1, { aal: 'aal1' });
      expect(await ids('select reform_id as id from reforms')).toEqual(['RA1']);
      await actAsServer(client);
      const flags = await client.query<{ app_role: string; mfa_required: boolean }>('select app_role, mfa_required from app_users where user_id = any ($1) order by 1', [
        [users.super_admin.userId, users.programme_admin.userId, users.counterpart_ra1.userId],
      ]);
      expect(flags.rows).toEqual([
        { app_role: 'programme_admin', mfa_required: true },
        { app_role: 'super_admin', mfa_required: true },
        { app_role: 'viewer_counterpart', mfa_required: false },
      ]);
    });
  });

  it('only a listed, active email may sign in', async () => {
    await withUsers(client, async () => {
      await actAsServer(client);
      const listed = await client.query<{ yes: boolean; no: boolean }>("select is_allowed_email('counterpart_ra1@test.invalid') as yes, is_allowed_email('nobody@test.invalid') as no");
      expect(listed.rows).toEqual([{ yes: true, no: false }]);
    });
  });

  // The emailed-link rule belongs to the Supabase platform file (decision 127): on plain Postgres
  // any sign-in method counts, so this case is for Supabase only, as in security-hardening.test.ts.
  it('only a session started by an emailed link counts, for a counterpart as for anyone (Supabase)', async (ctx) => {
    const supabase = ((await client.query("select 1 from pg_roles where rolname = 'supabase_auth_admin'")).rowCount ?? 0) > 0;
    if (!supabase) ctx.skip();
    await withUsers(client, async (users) => {
      // A password session (no "otp" step) is nobody.
      await actAs(client, users.counterpart_ra1, { amr: [{ method: 'password', timestamp: 1 }] });
      expect(await count(client, 'select 1 from reforms')).toBe(0);
      expect(await count(client, 'select 1 from v_risk_register')).toBe(0);
    });
  });
});
