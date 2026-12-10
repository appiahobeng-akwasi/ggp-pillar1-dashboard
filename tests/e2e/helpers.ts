import { createHmac, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { expect, type Locator, type Page, type Response } from '@playwright/test';
import { connect, databaseUrl, loadEnv } from '../../scripts/lib/db';
import { addUser, type NewUser } from '../../scripts/lib/users';

loadEnv();

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
/** Unique per test run, so data and files from earlier runs never collide. */
export const RUN = Date.now().toString(36);

/** A new account for this test run. Emails are unique per run, so runs do not collide. */
export async function createAccount(label: string, user: Omit<NewUser, 'email' | 'name'>): Promise<string> {
  const email = `e2e-${RUN}-${label}@example.com`;
  const client = await connect(databaseUrl());
  try {
    await addUser(client, { ...user, email, name: `E2E ${label}` });
  } finally {
    await client.end();
  }
  return email;
}

export function unlistedEmail(label: string): string {
  return `e2e-${RUN}-${label}-unlisted@example.com`;
}

type MailSummary = { ID: string; Created: string; Subject: string };

/** Sign-in emails only: a new user's inbox also holds their invitation, which has no link. */
const isSignInEmail = (m: MailSummary) => m.Subject.includes('sign-in link');

async function messagesTo(email: string): Promise<MailSummary[]> {
  const response = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  if (!response.ok) throw new Error(`Mailpit search failed: ${response.status}`);
  const body = (await response.json()) as { messages: MailSummary[] };
  return body.messages;
}

export async function countEmailsTo(email: string): Promise<number> {
  return (await messagesTo(email)).length;
}

export async function countSignInEmailsTo(email: string): Promise<number> {
  return (await messagesTo(email)).filter(isSignInEmail).length;
}

/** The subjects of every email sent to this address, newest first. */
export async function emailSubjectsTo(email: string): Promise<string[]> {
  return (await messagesTo(email)).sort((a, b) => b.Created.localeCompare(a.Created)).map((m) => m.Subject);
}

/** Waits for a new sign-in email (beyond `alreadySeen` sign-in emails) and returns its link. */
export async function signInLinkFor(email: string, alreadySeen = 0): Promise<string> {
  let messages: MailSummary[] = [];
  await expect.poll(async () => (messages = (await messagesTo(email)).filter(isSignInEmail)).length, { timeout: 15_000 }).toBeGreaterThan(alreadySeen);
  const newest = messages.sort((a, b) => b.Created.localeCompare(a.Created))[0]!;
  const response = await fetch(`${MAILPIT}/api/v1/message/${newest.ID}`);
  const message = (await response.json()) as { HTML: string };
  const href = /href="([^"]*\/auth\/confirm\?token_hash=[^"]+)"/.exec(message.HTML)?.[1];
  if (!href) throw new Error('No sign-in link in the email');
  // The email links to the app's public address; open it on the test server instead (same path).
  const link = new URL(href.replace(/&amp;/g, '&'));
  return link.pathname + link.search;
}

/**
 * Requests a link on the sign-in page, opens it from the email and confirms. Every sign-in opens
 * the dashboard full screen with the left menu hidden (decision 161); the tests then choose to show
 * the menu, as a person would, because most of them go to pages from it. A test of the full-screen
 * start itself uses signInFullScreen.
 */
export async function signIn(page: Page, email: string): Promise<void> {
  await signInFullScreen(page, email);
  // After the landing page has loaded, so the server's own cookie from sign-in is already set,
  // then reloaded so the page on screen shows the menu too.
  await page.context().addCookies([{ name: 'sidebar_hidden', value: '0', url: new URL(page.url()).origin }]);
  await page.reload();
}

/** Signs in and leaves the menu as sign-in left it: hidden. */
export async function signInFullScreen(page: Page, email: string): Promise<void> {
  const before = await countSignInEmailsTo(email);
  // Supabase refuses a second link to the same address within max_frequency (1 s locally).
  if (before > 0) await page.waitForTimeout(1500);
  await page.goto('/sign-in');
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send me a sign-in link' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await page.goto(await signInLinkFor(email, before));
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Wait for the page sign-in leads to, so what follows sees the finished sign-in.
  await page.waitForURL((url) => url.pathname !== '/auth/confirm');
  await page.waitForLoadState('domcontentloaded');
}

// RFC 6238 time-based code, as an authenticator app would show it.
function base32Decode(text: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of text.replace(/=+$/, '').toUpperCase()) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error(`Not base32: ${char}`);
    bits += index.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function totp(secret: string, at = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const value = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return value.toString().padStart(6, '0');
}

/** A code from a later 30-second window than `used`, so no code is entered twice. */
export async function freshTotp(secret: string, used?: string): Promise<string> {
  let code = totp(secret);
  while (code === used) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    code = totp(secret);
  }
  return code;
}

export async function query<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = await connect(databaseUrl());
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

/** Signs in an admin, setting up the authenticator app on the way (MFA is required for admins). */
export async function signInAdmin(page: Page, email: string): Promise<string> {
  await signIn(page, email);
  await page.getByRole('button', { name: 'Start set-up' }).click();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('6-digit code').fill(await freshTotp(secret));
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByTestId('account-menu')).toBeVisible();
  return secret;
}

/** Adds a person who will not sign in (decision 24), with an email so tests can find them. */
export async function createPerson(label: string): Promise<{ personId: string; name: string; email: string }> {
  const email = `e2e-${RUN}-${label}@example.com`;
  const name = `E2E person ${label}`;
  const rows = await query<{ person_id: string }>('insert into people (full_name, email) values ($1, $2) returning person_id', [name, email]);
  return { personId: rows[0]!.person_id, name, email };
}

/**
 * Approves a submission as a second programme admin, through approve_submission() exactly as the
 * approvals screen will (build step 9): signed-in claims, MFA done, row-level security on.
 */
export async function approveAsSecondAdmin(submissionId: string): Promise<void> {
  const client = await connect(databaseUrl());
  try {
    const authId = randomUUID();
    const label = `approver-${randomUUID().slice(0, 8)}`;
    const person = await client.query<{ person_id: string }>('insert into people (full_name, email) values ($1, $2) returning person_id', [`E2E ${label}`, `e2e-${RUN}-${label}@example.com`]);
    await client.query("insert into app_users (auth_user_id, person_id, email, app_role) values ($1, $2, $3, 'programme_admin')", [authId, person.rows[0]!.person_id, `e2e-${RUN}-${label}@example.com`]);
    await client.query('begin');
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: authId, role: 'authenticated', aal: 'aal2', amr: [{ method: 'otp', timestamp: 1 }] })]);
    await client.query('set local role authenticated');
    await client.query('select approve_submission($1)', [submissionId]);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

/** Loads or removes the sample RA1 structure (decision 39), each in its own transaction. */
export async function sampleData(action: 'load' | 'remove'): Promise<void> {
  const { loadSample, removeSample } = await import('../../scripts/lib/sample');
  const client = await connect(databaseUrl());
  try {
    await client.query('begin');
    await (action === 'load' ? loadSample(client) : removeSample(client));
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    await client.end();
  }
}

// ---------------------------------------------------------------------------
// Records a test adds for itself
//
// A test never relies on the programme's own records being in a particular state (overdue, stale,
// no owner, programme-wide, a high risk, a decision waiting, a readiness assessment): the
// programme's data changes, as it did on 18 Nov 2026. A test that needs such a record adds it
// here and it is taken away again after the test. Every spec file that adds records has
//
//   test.afterEach(removeTestRecords);
//
// which also runs when the test fails or times out. A record left behind by a run that was killed
// is removed before it is added again, so the IDs can be fixed ones.
//
// IDs are valid for the rule set and outside anything the seed or the sample uses: 800 to 899 for
// risks (RK-), decisions (DC-), adaptations (AD-) and readiness assessments (RD-), 700 to 899
// for milestones (MS-), and 8000 to 8999 for actions (AN-). Each spec file keeps to its own block of milestone numbers, listed at the
// top of the file. Workstreams, reform instruments (deliverables) and activities a test adds are
// numbered 80 to 89, 800 to 899 and 8000 to 8999 within their reform (WS-RA3-80, DL-RA3-800,
// AC-RA3-8000): above what the programme uses and below the sample's range (decision 139).
// ---------------------------------------------------------------------------

type Fields = Record<string, unknown>;
const cleanups: (() => Promise<void>)[] = [];

/** Takes away everything the test added, newest first. Use as `test.afterEach(removeTestRecords)`. */
export async function removeTestRecords(): Promise<void> {
  const errors: unknown[] = [];
  while (cleanups.length > 0) {
    try {
      await cleanups.pop()!();
    } catch (error) {
      errors.push(error);
    }
  }
  if (errors.length > 0) throw errors[0];
}

/** Something else to put back after the test, such as a seeded row it had to change. */
export function afterTest(cleanup: () => Promise<void>): void {
  cleanups.push(cleanup);
}

const DELIVERY_TEST_IDS: Record<string, RegExp> = { WS: /^WS-RA[0-9]-8[0-9]$/, DL: /^DL-RA[0-9]-8[0-9]{2}$/, AC: /^AC-RA[0-9]-8[0-9]{3}$/ };

function assertTestId(id: string, prefix: string): void {
  const delivery = DELIVERY_TEST_IDS[prefix];
  if (delivery) {
    if (!delivery.test(id)) throw new Error(`${id} is not in the range kept for test records (${prefix}- numbers starting with 8, in a reform)`);
    return;
  }
  if (prefix === 'AN') {
    if (!/^AN-8[0-9]{3}$/.test(id)) throw new Error(`${id} is not in the range kept for test records (AN-8000 to AN-8999)`);
    return;
  }
  // Milestones have 700 to 899: two tests fill a page of a table with them.
  const first = prefix === 'MS' ? 7 : 8;
  if (!new RegExp(`^${prefix}-[${first}-8][0-9]{2}$`).test(id)) throw new Error(`${id} is not in the range kept for test records (${prefix}-${first}00 to ${prefix}-899)`);
}

async function insertRecord(table: string, record: Fields): Promise<void> {
  const columns = Object.keys(record);
  await query(`insert into ${table} (${columns.join(', ')}) select ${columns.join(', ')} from jsonb_populate_record(null::${table}, $1)`, [JSON.stringify(record)]);
}

const POINT_AT_ITEMS = ['evidence_links', 'risk_links', 'decision_links', 'adaptation_links', 'escalations', 'notification_log', 'schedule_changes'];

/**
 * Removes milestones a test added, with what points at them. Updates still waiting on them are
 * withdrawn, as the revised seed does for the records it replaces, so no queue is left holding an
 * update to an item that is gone.
 */
export async function removeMilestones(...ids: string[]): Promise<void> {
  await removeItems('milestone', ids);
}

const ITEM_TABLES = {
  workstream: { table: 'workstreams', key: 'workstream_id', prefix: 'WS' },
  deliverable: { table: 'deliverables', key: 'deliverable_id', prefix: 'DL' },
  activity: { table: 'activities', key: 'activity_id', prefix: 'AC' },
  milestone: { table: 'milestones', key: 'milestone_id', prefix: 'MS' },
} as const;
type ItemEntity = keyof typeof ITEM_TABLES;

/** Removes delivery items a test added, each with what points at it, in one transaction. */
async function removeItems(entity: ItemEntity, ids: string[]): Promise<void> {
  const { table, key, prefix } = ITEM_TABLES[entity];
  for (const id of ids) assertTestId(id, prefix);
  const client = await connect(databaseUrl());
  try {
    await client.query('begin');
    for (const id of ids) {
      await client.query(
        `update submissions set status = 'withdrawn'
          where status in ('draft', 'proposed', 'returned')
            and payload -> 'rows' @> jsonb_build_array(jsonb_build_object('entity', $2::text, 'id', $1::text))`,
        [id, entity],
      );
      for (const pointing of POINT_AT_ITEMS) await client.query(`delete from ${pointing} where object_type = $2 and object_id = $1`, [id, entity]);
      await client.query('delete from dependencies where (from_type = $2 and from_id = $1) or (to_type = $2 and to_id = $1)', [id, entity]);
      await client.query(`delete from ${table} where ${key} = $1`, [id]);
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

/** Opens the Approve confirmation popover on an approval page, optionally adds a note, and confirms. */
export async function approveSubmission(page: Page, note?: string): Promise<void> {
  await page.getByTestId('approve-trigger').click();
  if (note) await page.locator('#approve-note').fill(note);
  await page.getByTestId('approve-confirm').click();
}

/**
 * Removes reform instruments (deliverables) a test added, with the activities and milestones under
 * them. Everything under a test instrument must itself be a test record, or this refuses.
 */
export async function removeInstruments(...ids: string[]): Promise<void> {
  for (const id of ids) assertTestId(id, 'DL');
  const under = async (table: string, key: string) => (await query<{ id: string }>(`select ${key} as id from ${table} where deliverable_id = any($1::text[])`, [ids])).map((r) => r.id);
  await removeItems('milestone', await under('milestones', 'milestone_id'));
  await removeItems('activity', await under('activities', 'activity_id'));
  await removeItems('deliverable', ids);
}

/** Removes workstreams a test added, with the instruments under them. */
export async function removeWorkstreams(...ids: string[]): Promise<void> {
  for (const id of ids) assertTestId(id, 'WS');
  await removeInstruments(...(await query<{ id: string }>('select deliverable_id as id from deliverables where workstream_id = any($1::text[])', [ids])).map((r) => r.id));
  await removeItems('workstream', ids);
}

/**
 * Adds a workstream for this test (WS-RAn-80 to 89), on track, confirmed today, with no
 * institution and no named person unless `fields` gives them. It is removed after the test, with
 * what the test put under it.
 */
export async function addWorkstream(id: string, reformId: string, fields: Fields = {}): Promise<{ id: string; name: string }> {
  assertTestId(id, 'WS');
  await removeWorkstreams(id);
  const name = `Test workstream ${id} (${RUN})`;
  await insertRecord('workstreams', { workstream_id: id, reform_id: reformId, name, workstream_type: 'regulatory_reform', status: 'on_track', start_date: '2026-07-01', due_date: '2027-06-30', last_confirmed_at: new Date().toISOString(), ...fields });
  afterTest(() => removeWorkstreams(id));
  return { id, name };
}

/**
 * Adds a reform instrument (a deliverable, DL-RAn-800 to 899) under a workstream: on track,
 * confirmed today, with no institution, no kind of instrument and no named person unless `fields`
 * gives them. It is removed after the test, with the milestones and activities under it.
 */
export async function addInstrument(id: string, workstreamId: string, fields: Fields = {}): Promise<{ id: string; name: string }> {
  assertTestId(id, 'DL');
  await removeInstruments(id);
  const name = `Test instrument ${id} (${RUN})`;
  await insertRecord('deliverables', { deliverable_id: id, workstream_id: workstreamId, name, status: 'on_track', progress_pct: 40, start_date: '2026-07-01', due_date: '2027-06-30', last_confirmed_at: new Date().toISOString(), ...fields });
  afterTest(() => removeInstruments(id));
  return { id, name };
}

/**
 * Adds a milestone for this test: in a reform, or programme-wide when `reformId` is null. Unless
 * the test says otherwise it is like a record nobody has touched for months: on track on paper,
 * its planned date passed (15 Sept 2026), last confirmed on 29 Jul 2026, with the owner only as
 * free text. Pass `fields` for any other state. It is removed after the test.
 */
export async function addMilestone(id: string, reformId: string | null, ownerEmail: string | null, fields: Fields = {}): Promise<{ id: string; name: string }> {
  assertTestId(id, 'MS');
  await removeMilestones(id);
  const owner = ownerEmail === null ? null : (await query<{ person_id: string }>('select person_id from people where email = $1', [ownerEmail]))[0]?.person_id;
  if (owner === undefined) throw new Error(`addMilestone: nobody has the email ${ownerEmail}`);
  const name = `Test milestone ${id} (${RUN})`;
  await insertRecord('milestones', {
    milestone_id: id,
    scope: reformId === null ? 'programme' : 'reform',
    reform_id: reformId,
    name,
    owner_person_id: owner,
    owner_text: 'MINAGRI',
    planned_date: '2026-09-15',
    status: 'on_track',
    last_confirmed_at: '2026-07-29T00:00:00Z',
    ...fields,
  });
  afterTest(() => removeMilestones(id));
  return { id, name };
}

async function removeLinked(table: string, key: string, links: string, prefix: string, ids: string[]): Promise<void> {
  for (const id of ids) assertTestId(id, prefix);
  await query(`delete from ${links} where ${key} = any($1::text[])`, [ids]);
  await query(`delete from ${table} where ${key} = any($1::text[])`, [ids]);
}

/** Adds an open risk linked to these reforms (likelihood 5 by impact 4, so a high risk, unless `fields` says otherwise). */
export async function addRisk(id: string, reformIds: string[], fields: Fields = {}): Promise<{ id: string; description: string }> {
  assertTestId(id, 'RK');
  await removeRisks(id);
  const description = `Test risk ${id} (${RUN})`;
  const record = { risk_id: id, category: 'institutional', description, likelihood: 5, impact: 4, mitigation: 'Test mitigation', trigger: 'Test trigger', review_date: '2027-06-30', status: 'open', ...fields };
  await insertRecord('risks', record);
  for (const reformId of reformIds) await insertRecord('risk_links', { risk_id: id, object_type: 'reform', object_id: reformId });
  afterTest(() => removeRisks(id));
  return { id, description: String(record.description) };
}

export async function removeRisks(...ids: string[]): Promise<void> {
  await removeLinked('risks', 'risk_id', 'risk_links', 'RK', ids);
}

/** Adds a decision linked to these reforms: open, with a follow-up due in 2027, unless `fields` says otherwise. */
export async function addDecision(id: string, reformIds: string[], fields: Fields = {}): Promise<{ id: string; summary: string }> {
  assertTestId(id, 'DC');
  await removeDecisions(id);
  const summary = `Test decision ${id} (${RUN})`;
  const record = { decision_id: id, decision_date: '2026-11-02', decision_type: 'continue', summary, reason: 'Test reason', follow_up_action: 'Test follow-up', follow_up_due: '2027-06-30', status: 'open', ...fields };
  await insertRecord('decisions', record);
  for (const reformId of reformIds) await insertRecord('decision_links', { decision_id: id, object_type: 'reform', object_id: reformId });
  afterTest(() => removeDecisions(id));
  return { id, summary: String(record.summary) };
}

export async function removeDecisions(...ids: string[]): Promise<void> {
  for (const id of ids) assertTestId(id, 'DC');
  await query("delete from actions where source_type = 'decision' and source_id = any($1::text[])", [ids]);
  await removeLinked('decisions', 'decision_id', 'decision_links', 'DC', ids);
}

/**
 * Adds an action for this test (AN-8000 to AN-8999): open, with no source record, no institution
 * and no due date unless `fields` gives them. It is removed after the test.
 */
export async function addAction(id: string, fields: Fields = {}): Promise<{ id: string; description: string }> {
  assertTestId(id, 'AN');
  const remove = () => query('delete from actions where action_id = $1', [id]).then(() => undefined);
  await remove();
  const record = { action_id: id, source_type: 'other', description: `Test action ${id} (${RUN})`, status: 'open', ...fields };
  await insertRecord('actions', record);
  afterTest(remove);
  return { id, description: String(record.description) };
}

/** Adds an adaptation linked to these reforms. */
export async function addAdaptation(id: string, reformIds: string[], fields: Fields = {}): Promise<{ id: string }> {
  assertTestId(id, 'AD');
  await removeLinked('adaptations', 'adaptation_id', 'adaptation_links', 'AD', [id]);
  await insertRecord('adaptations', { adaptation_id: id, trigger_event: `Test trigger ${id} (${RUN})`, trigger_type: 'delay', original_plan: 'Test original plan', change_requested: 'Test change', ...fields });
  for (const reformId of reformIds) await insertRecord('adaptation_links', { adaptation_id: id, object_type: 'reform', object_id: reformId });
  afterTest(() => removeLinked('adaptations', 'adaptation_id', 'adaptation_links', 'AD', [id]));
  return { id };
}

/** Adds a readiness assessment for a reform, dated today unless `fields` says otherwise. */
export async function addReadiness(id: string, reformId: string, fields: Fields = {}): Promise<{ id: string }> {
  assertTestId(id, 'RD');
  await query('delete from readiness_assessments where readiness_id = $1', [id]);
  await insertRecord('readiness_assessments', { readiness_id: id, reform_id: reformId, assessment_date: new Date().toISOString().slice(0, 10), assessor: 'Test assessor', ...fields });
  afterTest(() => query('delete from readiness_assessments where readiness_id = $1', [id]).then(() => undefined));
  return { id };
}

/**
 * Remembers rows of a table as they are now and puts them back after the test, for the few tests
 * that must change a seeded record (a reform's stage records, for one). Generated columns are left
 * to the database.
 */
export async function keepRows(table: string, key: string, ids: string[]): Promise<void> {
  const columns = (
    await query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER' and column_name <> $2 order by ordinal_position",
      [table, key],
    )
  ).map((c) => c.column_name);
  const before = await query<{ id: string; row: unknown }>(`select t.${key}::text as id, to_jsonb(t) as row from ${table} t where t.${key}::text = any($1::text[])`, [ids]);
  if (before.length !== ids.length) throw new Error(`keepRows: not every one of ${ids.join(', ')} is in ${table}`);
  afterTest(async () => {
    for (const b of before) {
      await query(`update ${table} set (${columns.join(', ')}) = (select ${columns.join(', ')} from jsonb_populate_record(null::${table}, $2)) where ${key}::text = $1`, [b.id, JSON.stringify(b.row)]);
    }
  });
}

/**
 * Adds an outcome indicator for this test, linked to these reforms, with an approved programme
 * value when one is given. Codes O9.1 to O9.9 are kept for tests: the programme's own run from O1.
 */
export async function addIndicator(code: string, reformIds: string[], fields: Fields = {}, programmeValue?: number): Promise<{ code: string; name: string }> {
  if (!/^O9\.[1-9]$/.test(code)) throw new Error(`${code} is not in the range kept for test indicators (O9.1 to O9.9)`);
  const remove = async () => {
    await query('delete from indicator_values where indicator_code = $1', [code]);
    await query('delete from indicators where indicator_code = $1', [code]);
  };
  await remove();
  const name = `Test outcome ${code} (${RUN})`;
  await insertRecord('indicators', { indicator_code: code, result_level: 'outcome', name_en: name, programme_area: 'pillar_1', unit: 'count', target_y1: 2, ...fields });
  if (programmeValue !== undefined) {
    await insertRecord('indicator_values', { indicator_code: code, reform_id: null, period_end: '2026-10-31', snapshot_type: 'Monthly', value: programmeValue, approval_status: 'approved' });
  }
  for (const reformId of reformIds) await insertRecord('indicator_reform_links', { indicator_code: code, reform_id: reformId });
  afterTest(remove);
  return { code, name };
}

/** Adds rows to a reference table for this test (who-does-what rows, for one) and removes them afterwards. */
export async function addRows(table: string, key: string, rows: Fields[]): Promise<void> {
  const ids = rows.map((row) => String(row[key]));
  const remove = () => query(`delete from ${table} where ${key}::text = any($1::text[])`, [ids]).then(() => undefined);
  await remove();
  for (const row of rows) await insertRecord(table, row);
  afterTest(remove);
}

/**
 * Takes every row of a table away for the length of the test and puts them back afterwards, for
 * a test of what a page says when there is nothing to show. Tables whose rows other tables point
 * at go last (their links first), so the rows come back in the right order.
 */
export async function setAside(table: string, where = 'true'): Promise<number> {
  const before = await query<{ row: unknown }>(`select to_jsonb(t) as row from ${table} t where ${where}`);
  if (before.length === 0) return 0;
  const columns = (
    await query<{ column_name: string }>("select column_name from information_schema.columns where table_schema = 'public' and table_name = $1 and is_generated = 'NEVER' order by ordinal_position", [table])
  ).map((c) => c.column_name);
  await query(`delete from ${table} t where ${where}`);
  afterTest(async () => {
    for (const b of before) await query(`insert into ${table} (${columns.join(', ')}) select ${columns.join(', ')} from jsonb_populate_record(null::${table}, $1)`, [JSON.stringify(b.row)]);
  });
  return before.length;
}

/**
 * Picks who approves an update on a send form (decision 168): the account with this email, or the
 * first person offered. Does nothing on a form with no list (nobody to choose).
 */
/**
 * Presses Send for approval on the update card. When fields the checks need are still empty, the
 * card warns first (decision 207): this answers "Send anyway", so the server's check has its say as
 * before. The warning opens while the click is handled, so it is either open now or not coming.
 */
export async function sendForApproval(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Send for approval' }).click();
  const warning = page.getByTestId('gaps-dialog');
  if (await warning.isVisible()) await warning.getByRole('button', { name: 'Send anyway' }).click();
}

export async function chooseApprover(scope: Page | Locator, approverEmail?: string): Promise<void> {
  const list = scope.getByLabel(/^(Send to|Envoyer à)$/);
  if ((await list.count()) === 0) return;
  if (approverEmail) {
    const found = await query<{ user_id: string }>('select user_id from app_users where email = $1', [approverEmail]);
    if (!found[0]) throw new Error(`No account for ${approverEmail}`);
    await list.selectOption(found[0].user_id);
    return;
  }
  const first = await list.locator('option:not([value=""])').first().getAttribute('value');
  if (first) await list.selectOption(first);
}

export type PageWeight = {
  /** Until the load event, on the line the test set up. */
  loadMs: number;
  /** What a phone downloads from a host that compresses text (decisions 41 and 212). */
  bytes: number;
  /** The same page as this server sends it: nothing compressed. */
  rawBytes: number;
  /** Scripts in the page, not counting data blocks. */
  scripts: number;
  /** Script files downloaded, as this server sends them. */
  scriptBytes: number;
};

/** The kinds of file a web host compresses on the way out. Images and fonts are compressed already. */
const COMPRESSIBLE = /^text\/|javascript|json|xml|manifest/;

/**
 * What a page costs a phone on a slow line (decision 41). Call it before `page.goto()`, then await
 * what it returns once the page has loaded.
 *
 * The budget counts the bytes that travel (decision 212). The server the tests run against sends
 * everything uncompressed; the hosted site compresses text. So each HTML, CSS, script, JSON or SVG
 * response is counted at its gzip size, and everything else, and every response's headers, as
 * measured. gzip at its default level is a cautious stand-in: a host that uses Brotli sends less.
 * `loadMs` is still timed on the uncompressed page, the worst case.
 */
export function weighPage(page: Page): () => Promise<PageWeight> {
  const responses = new Map<string, Response>();
  page.on('response', (response) => responses.set(response.url(), response));
  return async () => {
    const seen = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      return {
        loadMs: nav.loadEventEnd - nav.startTime,
        scripts: [...document.scripts].filter((s) => s.type !== 'application/json').length,
        entries: [nav, ...resources].map((e) => ({ url: e.name, transfer: e.transferSize, body: e.encodedBodySize, script: e.initiatorType === 'script' })),
      };
    });
    let bytes = 0;
    for (const entry of seen.entries) {
      const response = responses.get(entry.url);
      const headers = response ? await response.allHeaders() : {};
      let body = entry.body;
      if (response && !headers['content-encoding'] && COMPRESSIBLE.test(headers['content-type'] ?? '')) {
        const content = await response.body().catch(() => null);
        if (content) body = Math.min(body, gzipSync(content).length);
      }
      bytes += Math.max(0, entry.transfer - entry.body) + body;
    }
    return {
      loadMs: seen.loadMs,
      bytes,
      rawBytes: seen.entries.reduce((sum, e) => sum + e.transfer, 0),
      scripts: seen.scripts,
      scriptBytes: seen.entries.filter((e) => e.script).reduce((sum, e) => sum + e.transfer, 0),
    };
  };
}
