// Bulk upload after the Revised Scope of Work (decisions 147 and 148), on the real gate: a
// workbook is read, mapped and checked on the database exactly as an upload is, and every attempt
// is logged with the rule set and threshold it ran under.
//
//   1. What the gate says about the revised records (seed/revised_2026_11), put back into an
//      upload workbook, and about the workbook as the programme issued it: under rule set 1.3.0
//      and under 1.4.0, in template 1.1.0 and 1.2.0. The figures here are the ones recorded in
//      docs/06 section 4. They state what the source data is missing; no rule is bent to pass it.
//   2. The acceptance case on records of the test's own: a 1.2.0 file with an institution and no
//      named person passes, goes to someone else to approve, and is applied; the same rows with
//      neither are refused; a 1.1.0 file still works; approval checks live data again.
//
// Everything runs inside a transaction that is rolled back. The gate's clock is set to 25 Nov 2026,
// before the records' first due dates, so the figures stay those of the workbook as issued: from
// 30 Nov onwards the date checks (overdue, a new date) apply to more rows and the score drifts by day.
import { createHash } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { mapSheets, type Lookups } from '../../src/lib/bulk/map';
import { cellFor, fileColumns, loadLookupsWith, mapOptionsFor } from '../../src/lib/bulk/process';
import { readUpload } from '../../src/lib/bulk/read';
import { runGateForSubmission } from '../../src/lib/gate-server/run';
import { RULE_SET_V1 } from '../../src/lib/gate/rules';
import type { GateResult, GateRow } from '../../src/lib/gate/types';
import { issuedWorkbook, revisedWorkbook } from '../support/revised-workbook';
import { workbook, type BookSpec } from '../support/workbooks';
import { actAs, actAsServer, addDeliverable, addWorkstream, APPROVE, count, expectFailure, FIXTURE_USERS, type TestUser, type Users, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  // Only Date is faked, so the database client's timers run as usual.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-25T09:00:00Z'));
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
  vi.useRealTimers();
});

/** A first upload into an empty programme: no record of the file is stored yet, and nobody is named. */
const NOTHING_STORED: Lookups = { idPatterns: RULE_SET_V1.idPatterns, personByEmail: () => undefined, stored: () => undefined, indicatorValue: () => undefined };

/**
 * Takes the programme's records away for the length of the test, as seed 0120 does before it
 * loads the revised ones, so the workbook is checked as the first upload it would have been. The
 * transaction is rolled back, so nothing is lost.
 */
async function emptyProgramme(): Promise<void> {
  await actAsServer(client);
  await client.query("select set_config('app.actor_user_id', '', true)");
  for (const sql of [
    "update submissions set status = 'withdrawn' where status in ('draft', 'proposed', 'returned')",
    'delete from escalations',
    'delete from notification_log where object_id is not null',
    'delete from schedule_changes',
    'delete from dependencies',
    'delete from actions',
    'delete from adaptation_links',
    'delete from adaptations',
    'delete from risks',
    'delete from decisions',
    'update reviews set minutes_evidence_id = null where minutes_evidence_id is not null',
    'delete from evidence_items',
    'delete from milestones',
    'delete from activities',
    'delete from deliverables',
    'delete from workstreams',
    'delete from reform_stages',
  ]) {
    await client.query(sql);
  }
}

/** Makes an earlier rule set the current one for this test. The database keeps every version it was given. */
async function useRuleSet(version: string): Promise<void> {
  await actAsServer(client);
  await client.query('update dq_rulesets set is_current = false where is_current');
  const { rowCount } = await client.query('update dq_rulesets set is_current = true where ruleset_version = $1', [version]);
  expect(rowCount, `rule set ${version} is stored`).toBe(1);
}

type Uploaded = { submissionId: string; dqRunId: string; rows: GateRow[]; result: GateResult };

/** An upload as the server handles it (src/lib/bulk/process.ts), on this test's connection. */
async function upload(user: TestUser, bytes: Buffer, fileName: string, lookups?: Lookups): Promise<Uploaded> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const read = readUpload(new Uint8Array(bytes), fileName, sha256);
  const role = FIXTURE_USERS[user.key].role;
  let found = lookups;
  if (found === undefined) {
    await actAs(client, user);
    found = await loadLookupsWith(client, read.sheets);
  }
  const rows = mapSheets(read.sheets, found, mapOptionsFor({ role }));
  await actAsServer(client);
  const batch = await client.query<{ batch_id: string }>(
    `insert into upload_batches (file_name, file_path, file_sha256, file_bytes, template_version, sheets_found, uploaded_by, workbook_info)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning batch_id`,
    [fileName, `uploads/test/${sha256}.xlsx`, sha256, bytes.length, read.workbook.templateVersion, read.workbook.sheets.map((s) => s.name), user.userId, JSON.stringify(read.workbook)],
  );
  const created = await client.query<{ submission_id: string }>(
    "insert into submissions (route, batch_id, submitted_by, payload) values ('bulk_upload', $1, $2, $3) returning submission_id",
    [batch.rows[0]!.batch_id, user.userId, JSON.stringify({ rows })],
  );
  const submissionId = created.rows[0]!.submission_id;
  const columns = fileColumns(read.workbook);
  const run = await runGateForSubmission(client, { submissionId, actingUserId: user.userId, workbook: read.workbook, cellFor: (finding) => cellFor(finding, columns) });
  return { submissionId, dqRunId: run.dqRunId, rows, result: run.result };
}

/** Failures and warnings by rule and kind of record, e.g. { 'B08 error': { workstream: 3 } }. */
function byRule(result: GateResult): Record<string, Record<string, number>> {
  const counts: Record<string, Record<string, number>> = {};
  for (const finding of result.findings) {
    const rule = (counts[`${finding.ruleId} ${finding.severity}`] ??= {});
    const kind = finding.entity ?? 'file';
    rule[kind] = (rule[kind] ?? 0) + 1;
  }
  return counts;
}

/** The IDs of the rows a rule flagged, in file order. */
const flagged = (uploaded: Uploaded, ruleId: string, field?: string): string[] =>
  uploaded.result.findings
    .filter((f) => f.ruleId === ruleId && (field === undefined || f.field === field))
    .map((f) => uploaded.rows.find((r) => r.ref?.sheet === f.sheet && r.ref?.row === f.rowRef)?.id ?? '');

// Amber findings are the same in every run below: they come from the data, not from the owner rule.
const AMBER = {
  'Q01 warning': { activity: 4, milestone: 9 },
  'Q05 warning': { workstream: 3, deliverable: 6, activity: 3 },
  'Q25 warning': { milestone: 9 },
};
const SCORE = { qualityScore: 81.2, scoredApplicable: 430, scoredPassed: 349, threshold: 80, fileFailures: 0 };
const NO_PERSON = { workstream: 6, deliverable: 11, activity: 11, milestone: 11, risk: 5, action: 7 };
const NO_EVIDENCE = { 'B09 error': { activity: 3 } };
// The source has a record for an eighth stage, Institutionalised, for each reform. Since 30 Nov 2026
// the pathway has seven stages (decision 184), so those three rows name a stage that is not on the list.
const RETIRED_STAGE = { 'B04 error': { reform_stage: 3 } };

describe('the revised records as a first upload (docs/06 section 4)', () => {
  const firstUpload = async (users: Users, bytes: Buffer, ruleSet: string): Promise<Uploaded> => {
    await emptyProgramme();
    await useRuleSet(ruleSet);
    return upload(users.programme_admin, bytes, 'revised-records.xlsx', NOTHING_STORED);
  };

  it.each([
    ['template 1.1.0, rule set 1.3.0', '1.1.0', '1.3.0'],
    // Rule set 1.4.0 accepts an institution, but a 1.1.0 file has no column to carry one.
    ['template 1.1.0, rule set 1.4.0', '1.1.0', '1.4.0'],
    // The 1.2.0 file carries the institutions, but rule set 1.3.0 asks for a named person.
    ['template 1.2.0, rule set 1.3.0', '1.2.0', '1.3.0'],
  ] as const)('%s: refused, every open item has no owner (51 rows), three complete activities have no evidence and three stage rows name the retired eighth stage', async (_label, template, ruleSet) => {
    await withUsers(client, async (users) => {
      const uploaded = await firstUpload(users, revisedWorkbook(template), ruleSet);
      expect(uploaded.result).toMatchObject({ rulesetVersion: ruleSet, outcome: 'reject', rejectReason: 'blocking_rules', rowsTotal: 93, blockingFailures: 57, rowsWithBlocking: 57, ...SCORE });
      expect(byRule(uploaded.result)).toEqual({ 'B08 error': NO_PERSON, ...NO_EVIDENCE, ...RETIRED_STAGE, ...AMBER });
    });
  });

  it('template 1.2.0, rule set 1.4.0: still refused, on 30 rows instead of 57, and the list says exactly what the source does not give', async () => {
    await withUsers(client, async (users) => {
      const uploaded = await firstUpload(users, revisedWorkbook('1.2.0'), '1.4.0');
      expect(uploaded.result).toMatchObject({ rulesetVersion: '1.4.0', outcome: 'reject', rejectReason: 'blocking_rules', rowsTotal: 93, blockingFailures: 30, rowsWithBlocking: 30, ...SCORE });
      expect(byRule(uploaded.result)).toEqual({ 'B08 error': { workstream: 3, deliverable: 3, activity: 3, milestone: 3, risk: 5, action: 7 }, ...NO_EVIDENCE, ...RETIRED_STAGE, ...AMBER });
      // No institution is named for Cassava, Rice and Coffee (open question 50), so nothing under them has one.
      expect(flagged(uploaded, 'B08', 'owner_institution')).toEqual(['WS-RA3-02', 'WS-RA3-03', 'WS-RA3-04', 'DL-RA3-003', 'DL-RA3-004', 'DL-RA3-005', 'AC-RA3-0004', 'AC-RA3-0005', 'AC-RA3-0006', 'MS-012', 'MS-013', 'MS-014']);
      // Risks and actions carry no institution in an upload, and the source names no person.
      expect(flagged(uploaded, 'B08', 'owner_person_id')).toEqual(['RK-001', 'RK-002', 'RK-003', 'RK-004', 'RK-005', 'AN-0001', 'AN-0002', 'AN-0003', 'AN-0004', 'AN-0005', 'AN-0006', 'AN-0007']);
      expect(flagged(uploaded, 'B09')).toEqual(['AC-RA1-0001', 'AC-RA2-0001', 'AC-RA3-0001']);
      expect(flagged(uploaded, 'B04', 'stage')).toEqual(['PT-008', 'PT-016', 'PT-024']);
      expect(flagged(uploaded, 'Q25')).toEqual(['MS-003', 'MS-004', 'MS-007', 'MS-008', 'MS-009', 'MS-011', 'MS-012', 'MS-013', 'MS-014']);
    });
  });

  it('logs each attempt with the rule set and the threshold it ran under, and an earlier run keeps its version', async () => {
    await withUsers(client, async (users) => {
      const earlier = await firstUpload(users, revisedWorkbook('1.1.0'), '1.3.0');
      await useRuleSet('1.4.0');
      const later = await upload(users.programme_admin, revisedWorkbook('1.2.0'), 'revised-records-1-2-0.xlsx', NOTHING_STORED);
      const { rows } = await client.query<{ ruleset_version: string; threshold: string; outcome: string; blocking_failures: number; quality_score: string; findings: string }>(
        `select r.ruleset_version, r.threshold, r.outcome, r.blocking_failures, r.quality_score,
                (select count(*) from dq_findings f where f.dq_run_id = r.dq_run_id and f.severity = 'error') as findings
           from dq_runs r where r.dq_run_id = any ($1) order by r.started_at, r.ruleset_version`,
        [[earlier.dqRunId, later.dqRunId]],
      );
      expect(rows).toEqual([
        { ruleset_version: '1.3.0', threshold: '80.0', outcome: 'reject', blocking_failures: 57, quality_score: '81.2', findings: '57' },
        { ruleset_version: '1.4.0', threshold: '80.0', outcome: 'reject', blocking_failures: 30, quality_score: '81.2', findings: '30' },
      ]);
      // The message stored with each run is the one its rule set gave.
      const message = async (run: string) => (await client.query<{ message_en: string }>("select message_en from dq_findings where dq_run_id = $1 and rule_id = 'B08' order by finding_id limit 1", [run])).rows[0]!.message_en;
      expect(await message(earlier.dqRunId)).toBe('Row 2: no owner. Every open item needs a named person responsible.');
      expect(await message(later.dqRunId)).toBe('Row 5: no owner. Give the institution that owns this item, or a named person. A risk or an action needs a named person.');
      expect(await count(client, "select 1 from submissions where submission_id = any ($1) and status = 'rejected_by_gate'", [[earlier.submissionId, later.submissionId]])).toBe(2);
    });
  });
});

// The workbook is Restricted and not in git: these run where it is (source/, or REVISED_SEED_WORKBOOK).
describe.skipIf(issuedWorkbook() === null)('the revised seed workbook as issued (docs/06 section 4)', () => {
  it.each(['1.3.0', '1.4.0'])('rule set %s: refused on 67 of 75 rows; its IDs are provisional and its institutions sit in the comments', async (ruleSet) => {
    await withUsers(client, async (users) => {
      await emptyProgramme();
      await useRuleSet(ruleSet);
      const uploaded = await upload(users.programme_admin, issuedWorkbook()!, 'revised-seed-as-issued.xlsx', NOTHING_STORED);
      expect(uploaded.result).toMatchObject({ rulesetVersion: ruleSet, outcome: 'reject', rejectReason: 'blocking_rules', rowsTotal: 75, blockingFailures: 116, rowsWithBlocking: 67, ...SCORE });
      expect(byRule(uploaded.result)).toEqual({
        // WS-001, DL-001, AC-001, ST-001, AT-001: not the system's ID format.
        'B01 error': { workstream: 6, deliverable: 11, activity: 14, reform_stage: 6, action: 7 },
        // The evidence register links to those provisional IDs, which name no kind of record.
        'B03 error': { evidence_item: 18 },
        // "Institutional owner: BCC." is in the comments column: the 1.1.0 template has no column for it.
        'B08 error': NO_PERSON,
        ...NO_EVIDENCE,
        ...AMBER,
      });
      // The file is a 1.1.0 template and passes every file rule; its six newer workstream types are accepted.
      expect(uploaded.result.findings.filter((f) => f.tier === 'file' || f.ruleId === 'B04')).toEqual([]);
    });
  });
});

// --- Records of the test's own: WS-RA3-80, DL-RA3-800, AC-RA3-8000, MS-800 to MS-803 -------------
const INSTITUTION = 'Test institution (bulk upload test)';

function newInstrument(owner: { institution?: string; email?: string }): BookSpec['sheets'] {
  const email = owner.email ? { owner_email: owner.email } : {};
  return {
    Workstreams: [
      { workstream_id: 'WS-RA3-80', reform_id: 'RA3', name: 'Test workstream WS-RA3-80 from an upload', workstream_type: 'regulatory_reform', start_date: new Date(Date.UTC(2026, 10, 1)), due_date: new Date(Date.UTC(2027, 5, 30)), status: 'on_track', progress_pct: 20, next_action: 'Agree the drafting plan', owner_institution: owner.institution ?? null, ...email },
    ],
    Deliverables: [
      { deliverable_id: 'DL-RA3-800', workstream_id: 'WS-RA3-80', name: 'Test instrument DL-RA3-800 from an upload', description: 'A ministerial order used only by this test', start_date: new Date(Date.UTC(2026, 10, 1)), due_date: new Date(Date.UTC(2027, 4, 31)), status: 'on_track', progress_pct: 30, next_action: 'Draft the order', acceptance_criteria: 'Order signed and published', instrument_type: 'ministerial_order', ...email },
    ],
    Activities: [
      { activity_id: 'AC-RA3-8000', deliverable_id: 'DL-RA3-800', name: 'Test activity AC-RA3-8000 from an upload', start_date: new Date(Date.UTC(2026, 10, 1)), due_date: new Date(Date.UTC(2027, 0, 31)), status: 'on_track', progress_pct: 10, next_action: 'Collect the existing texts', ...email },
    ],
    Milestones: [
      { milestone_id: 'MS-800', reform_id: 'RA3', deliverable_id: 'DL-RA3-800', name: 'Test milestone MS-800 from an upload', milestone_type: 'legal', pathway_stage: 'technical_design', is_decision_gate: 'no', planned_date: new Date(Date.UTC(2027, 1, 15)), status: 'on_track', next_action: 'Send the draft for comment', ...email },
    ],
  };
}

const approveAs = async (user: TestUser, submissionId: string) => {
  await actAs(client, user);
  await client.query(APPROVE, [submissionId, null, false]);
  await actAsServer(client);
};

describe('the acceptance case: a 1.2.0 file with an institution and no named person', () => {
  it('passes with no blocking failure and a score of at least 80, goes to someone else to approve, and the instrument then shows the institution and the kind', async () => {
    await withUsers(client, async (users) => {
      const uploaded = await upload(users.programme_admin, workbook({ template: '1.2.0', sheets: newInstrument({ institution: INSTITUTION }) }), 'new-instrument.xlsx');
      expect(uploaded.rows.map((r) => [r.entity, r.op, r.id, r.fields?.['owner_person_id'] ?? null])).toEqual([
        ['workstream', 'create', 'WS-RA3-80', null],
        ['deliverable', 'create', 'DL-RA3-800', null],
        ['activity', 'create', 'AC-RA3-8000', null],
        ['milestone', 'create', 'MS-800', null],
      ]);
      expect(uploaded.result).toMatchObject({ rulesetVersion: '1.4.0', threshold: 80, outcome: 'pass', rejectReason: null, fileFailures: 0, blockingFailures: 0, qualityScore: 100 });
      expect(uploaded.result.qualityScore).toBeGreaterThanOrEqual(80);
      // Only the workstream names the institution; the three rows under it take it from above.
      expect(uploaded.result.checksRun['B08']).toBe(4);
      const run = await client.query('select ruleset_version, threshold, outcome, blocking_failures, quality_score, route from dq_runs where dq_run_id = $1', [uploaded.dqRunId]);
      expect(run.rows[0]).toEqual({ ruleset_version: '1.4.0', threshold: '80.0', outcome: 'pass', blocking_failures: 0, quality_score: '100.0', route: 'bulk_upload' });
      expect(await count(client, "select 1 from submissions where submission_id = $1 and status = 'proposed'", [uploaded.submissionId])).toBe(1);
      // Nothing is live until it is approved.
      expect(await count(client, "select 1 from workstreams where workstream_id = 'WS-RA3-80'")).toBe(0);

      // The approver is not the submitter.
      await actAs(client, users.programme_admin);
      expect((await expectFailure(client, APPROVE, [uploaded.submissionId, null, false])).message).toMatch(/^W04/);
      await approveAs(users.programme_admin_2, uploaded.submissionId);

      const instrument = await client.query('select owner_institution, institution, institution_from, instrument_type, workstream_id from v_instruments where deliverable_id = $1', ['DL-RA3-800']);
      expect(instrument.rows).toEqual([{ owner_institution: null, institution: INSTITUTION, institution_from: 'workstream', instrument_type: 'ministerial_order', workstream_id: 'WS-RA3-80' }]);
      const items = await client.query("select object_type, object_id, institution, institution_from from v_delivery_items where object_id in ('WS-RA3-80', 'AC-RA3-8000', 'MS-800') order by object_type");
      expect(items.rows).toEqual([
        { object_type: 'activity', object_id: 'AC-RA3-8000', institution: INSTITUTION, institution_from: 'workstream' },
        { object_type: 'milestone', object_id: 'MS-800', institution: INSTITUTION, institution_from: 'workstream' },
        { object_type: 'workstream', object_id: 'WS-RA3-80', institution: INSTITUTION, institution_from: 'own' },
      ]);
      expect(await count(client, 'select 1 from workstreams w join deliverables d using (workstream_id) where w.workstream_id = $1 and w.owner_person_id is null and d.owner_person_id is null', ['WS-RA3-80'])).toBe(1);
      expect((await client.query('select status, reviewer, submitted_by from submissions where submission_id = $1', [uploaded.submissionId])).rows).toEqual([
        { status: 'applied', reviewer: users.programme_admin_2.userId, submitted_by: users.programme_admin.userId },
      ]);
      expect(await count(client, 'select 1 from audit_log where submission_id = $1', [uploaded.submissionId])).toBeGreaterThanOrEqual(4);
    });
  });

  it('the same rows with neither an institution nor a person are refused, and each message says what to give, in English and French', async () => {
    await withUsers(client, async (users) => {
      const uploaded = await upload(users.programme_admin, workbook({ template: '1.2.0', sheets: newInstrument({}) }), 'new-instrument-no-owner.xlsx');
      expect(uploaded.result).toMatchObject({ outcome: 'reject', rejectReason: 'blocking_rules', blockingFailures: 4, rowsWithBlocking: 4, qualityScore: 100 });
      const stored = await client.query('select rule_id, severity, sheet, row_ref, field, cell, message_en, message_fr from dq_findings where dq_run_id = $1 order by finding_id', [uploaded.dqRunId]);
      const b08 = (sheet: string, cell: string) => ({
        rule_id: 'B08',
        severity: 'error',
        sheet,
        row_ref: 2,
        field: 'owner_institution',
        cell,
        message_en: 'Row 2: no owner. Give the institution that owns this item, or a named person. A risk or an action needs a named person.',
        message_fr: "Ligne 2 : aucun responsable. Indiquez l'institution responsable de cet élément, ou une personne nommée. Un risque ou une action doit avoir une personne nommée.",
      });
      expect(stored.rows).toEqual([b08('Workstreams', 'P2'), b08('Deliverables', 'T2'), b08('Activities', 'P2'), b08('Milestones', 'T2')]);
      expect(await count(client, "select 1 from submissions where submission_id = $1 and status = 'rejected_by_gate'", [uploaded.submissionId])).toBe(1);
      expect(await count(client, "select 1 from workstreams where workstream_id = 'WS-RA3-80'")).toBe(0);
    });
  });

  it('a 1.2.0 file may name a person instead, or both', async () => {
    await withUsers(client, async (users) => {
      const person = await upload(users.programme_admin, workbook({ template: '1.2.0', sheets: newInstrument({ email: 'lead_ra2@test.invalid' }) }), 'new-instrument-person.xlsx');
      expect(person.result).toMatchObject({ outcome: 'pass', blockingFailures: 0 });
      expect(person.rows.every((r) => r.fields?.['owner_person_id'] === users.lead_ra2.personId)).toBe(true);
    });
  });
});

describe('a 1.1.0 file still works as before', () => {
  it('uploads, passes with a named person on each row, and goes to approval', async () => {
    await withUsers(client, async (users) => {
      const uploaded = await upload(users.programme_admin, workbook({ sheets: newInstrument({ institution: INSTITUTION, email: 'lead_ra2@test.invalid' }) }), 'new-instrument-1-1-0.xlsx');
      // The file has no column for the institution or the kind of instrument, so neither is sent.
      for (const row of uploaded.rows) {
        expect(row.fields).not.toHaveProperty('owner_institution');
        expect(row.fields).not.toHaveProperty('instrument_type');
      }
      expect(uploaded.result).toMatchObject({ rulesetVersion: '1.4.0', outcome: 'pass', blockingFailures: 0, qualityScore: 100 });
      expect((await client.query('select template_version from upload_batches b join submissions s using (batch_id) where s.submission_id = $1', [uploaded.submissionId])).rows[0]).toEqual({ template_version: '1.1.0' });
      await approveAs(users.programme_admin_2, uploaded.submissionId);
      expect((await client.query('select institution, instrument_type from v_instruments where deliverable_id = $1', ['DL-RA3-800'])).rows).toEqual([{ institution: null, instrument_type: null }]);
      expect(await count(client, 'select 1 from milestones where milestone_id = $1 and owner_person_id = $2', ['MS-800', users.lead_ra2.personId])).toBe(1);
    });
  });

  it('with no person and no column for an institution it is refused, on the owner email cell', async () => {
    await withUsers(client, async (users) => {
      const uploaded = await upload(users.programme_admin, workbook({ sheets: newInstrument({ institution: INSTITUTION }) }), 'new-instrument-1-1-0-no-owner.xlsx');
      expect(uploaded.result).toMatchObject({ outcome: 'reject', blockingFailures: 4 });
      const cells = await client.query<{ sheet: string; cell: string }>("select sheet, cell from dq_findings where dq_run_id = $1 and rule_id = 'B08' order by finding_id", [uploaded.dqRunId]);
      expect(cells.rows).toEqual([
        { sheet: 'Workstreams', cell: 'E2' },
        { sheet: 'Deliverables', cell: 'E2' },
        { sheet: 'Activities', cell: 'D2' },
        { sheet: 'Milestones', cell: 'H2' },
      ]);
    });
  });

  it('a new milestone under a stored instrument takes the institution stored above it, in either template', async () => {
    await withUsers(client, async (users) => {
      await addWorkstream(client, 'WS-RA3-80', 'RA3', { owner_institution: INSTITUTION });
      await addDeliverable(client, 'DL-RA3-800', 'WS-RA3-80');
      await addWorkstream(client, 'WS-RA3-81', 'RA3');
      await addDeliverable(client, 'DL-RA3-801', 'WS-RA3-81');
      const milestone = (id: string, instrument: string) => ({ ...newInstrument({}).Milestones![0]!, milestone_id: id, deliverable_id: instrument, name: `Test milestone ${id} from an upload` });
      const covered = await upload(users.programme_admin, workbook({ sheets: { Milestones: [milestone('MS-801', 'DL-RA3-800')] } }), 'milestone-under-stored-instrument.xlsx');
      expect(covered.result).toMatchObject({ outcome: 'pass', blockingFailures: 0 });
      const bare = await upload(users.programme_admin, workbook({ template: '1.2.0', sheets: { Milestones: [milestone('MS-802', 'DL-RA3-801')] } }), 'milestone-under-bare-instrument.xlsx');
      expect(bare.result).toMatchObject({ outcome: 'reject', blockingFailures: 1 });
      expect(bare.result.findings.map((f) => [f.ruleId, f.field])).toEqual([['B08', 'owner_institution']]);
    });
  });
});

describe('approval checks live data again after the gate (B03, B11, B12)', () => {
  const milestoneFile = (id: string, reform: string, instrument: string) =>
    workbook({ template: '1.2.0', sheets: { Milestones: [{ ...newInstrument({}).Milestones![0]!, milestone_id: id, reform_id: reform, deliverable_id: instrument, owner_institution: INSTITUTION }] } });

  const refusal = async (approver: TestUser, submissionId: string) => {
    await actAs(client, approver);
    return (await expectFailure(client, APPROVE, [submissionId, null, false])).message;
  };

  it('B03: the instrument a new milestone sits under was removed after the gate passed', async () => {
    await withUsers(client, async (users) => {
      await addWorkstream(client, 'WS-RA3-80', 'RA3');
      await addDeliverable(client, 'DL-RA3-800', 'WS-RA3-80');
      const uploaded = await upload(users.programme_admin, milestoneFile('MS-803', 'RA3', 'DL-RA3-800'), 'b03.xlsx');
      expect(uploaded.result.outcome).toBe('pass');
      await actAsServer(client);
      await client.query("delete from deliverables where deliverable_id = 'DL-RA3-800'");
      expect(await refusal(users.programme_admin_2, uploaded.submissionId)).toMatch(/^B03/);
    });
  });

  it('B11: the uploader lost the reform after the gate passed', async () => {
    await withUsers(client, async (users) => {
      await addWorkstream(client, 'WS-RA1-80', 'RA1');
      await addDeliverable(client, 'DL-RA1-800', 'WS-RA1-80');
      const uploaded = await upload(users.lead_ra1, milestoneFile('MS-803', 'RA1', 'DL-RA1-800'), 'b11.xlsx');
      expect(uploaded.result.outcome).toBe('pass');
      await actAsServer(client);
      await client.query('delete from user_reform_scope where user_id = $1', [users.lead_ra1.userId]);
      expect(await refusal(users.programme_admin, uploaded.submissionId)).toMatch(/^B11/);
    });
  });

  it('B12: the reporting period was closed after the gate passed', async () => {
    await withUsers(client, async (users) => {
      await actAsServer(client);
      await client.query("insert into indicators (indicator_code, result_level, name_en, programme_area, unit, target_y1) values ('O9.9', 'outcome', 'Test outcome O9.9 for the upload test', 'pillar_1', 'count', 2)");
      await client.query("insert into reporting_periods (period_end, frequency, label) values ('2027-03-31', 'monthly', 'Test period') on conflict (period_end) do update set is_locked = false");
      const file = workbook({ sheets: { Indicator_Values: [{ indicator_code: 'O9.9', period_end: new Date(Date.UTC(2027, 2, 31)), value: 1, confidence: 'medium', evidence_basis: 'Count made for this test' }] } });
      const uploaded = await upload(users.merl, file, 'b12.xlsx');
      expect(uploaded.result.outcome).toBe('pass');
      await actAsServer(client);
      await client.query("update reporting_periods set is_locked = true where period_end = '2027-03-31'");
      expect(await refusal(users.programme_admin, uploaded.submissionId)).toMatch(/^B12/);
    });
  });
});
