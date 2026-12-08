// On-screen entry for risks and decisions (decision 123): a reform lead records a decision with
// follow-up actions and adds and updates a risk, without the bulk upload template. Each goes
// through the same checks and approval; without JavaScript the forms still work; unsent work
// is kept on the device; people who may not record see no buttons.
import { expect, test, type Page } from '@playwright/test';
import { addRisk, approveAsSecondAdmin, chooseApprover, createAccount, query, removeTestRecords, signIn, signInAdmin } from './helpers';

test.afterEach(removeTestRecords);

const lead = (label: string) => createAccount(label, { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
const latestSubmission = async (email: string) =>
  (
    await query<{ submission_id: string; status: string; payload: { rows: { entity: string; op: string; id?: string | null; fields: Record<string, unknown>; links?: unknown[] }[] } }>(
      `select s.submission_id, s.status, s.payload from submissions s join app_users u on u.user_id = s.submitted_by
        where u.email = $1 order by s.created_at desc limit 1`,
      [email],
    )
  )[0]!;

async function fillDecision(page: Page, summary: string, ownerName: string): Promise<void> {
  await page.getByLabel('Summary').fill(summary);
  await page.getByLabel('Type of decision').selectOption('pause');
  await page.getByLabel('Reason').fill('The land survey is not signed off yet');
  await page.getByLabel('Follow-up action').fill('Ask the cadastre for the sign-off date');
  await page.getByLabel('Follow-up owner').selectOption({ label: ownerName });
  await page.getByLabel('Follow-up due').fill('2026-12-15');
}

test('a reform lead records a decision with two more actions; once approved, all three show on Governance', async ({ page, browser }) => {
  const email = await lead('declead');
  await signIn(page, email);
  await page.goto('/governance');
  await page.getByTestId('record-decision').click();
  await expect(page).toHaveURL(/\/records\/decision\/new$/);
  await expect(page.getByRole('checkbox', { name: /RA1/ })).toBeChecked();

  const summary = `Hold the decree ${Date.now()}`;
  await fillDecision(page, summary, 'E2E declead');
  await page.getByLabel('Description').first().fill('Brief the minister on the delay');
  // Every open action needs a named owner (B08), like any item.
  await page.locator('#f-action_1_owner_person_id').selectOption({ label: 'E2E declead' });
  // Another row appears at once, without reloading.
  await page.getByTestId('add-action').click();
  await expect(page.locator('[data-action-row="2"]')).toBeVisible();
  await page.locator('#f-action_2_description').fill('Update the land law timeline');
  await page.locator('#f-action_2_owner_person_id').selectOption({ label: 'E2E declead' });
  await page.locator('#f-action_2_due_date').fill('2026-12-31');
  await chooseApprover(page);
  await page.getByTestId('record-send').click();

  await expect(page).toHaveURL(/\/governance\?sent=decision&to=[0-9a-f-]{36}&tab=decisions$/);
  await expect(page.getByTestId('sent')).toHaveText(/^Sent to .+ for approval\. You will be notified when it is approved\.$/);

  const sent = await latestSubmission(email);
  expect(sent.status).toBe('proposed');
  const [decision, ...actions] = sent.payload.rows;
  expect(decision).toMatchObject({ entity: 'decision', op: 'create', fields: { summary, decision_type: 'pause', status: 'open' } });
  expect(decision!.id).toMatch(/^DC-\d{3}$/);
  expect(actions.map((a) => [a.entity, a.fields['source_id'], a.fields['description']])).toEqual([
    ['action', decision!.id, 'Brief the minister on the delay'],
    ['action', decision!.id, 'Update the land law timeline'],
  ]);

  // An approver sees the whole package in Approvals.
  const approver = await (await browser.newContext()).newPage();
  await signInAdmin(approver, await createAccount('decapprover', { role: 'programme_admin' }));
  await approver.goto(`/approvals/${sent.submission_id}`);
  await expect(approver.getByText(summary).first()).toBeVisible();
  await expect(approver.getByText('Brief the minister on the delay').first()).toBeVisible();
  // The list names the decision; it used to say "3 items · Update card".
  const listed = approver.locator(`li[data-submission="${sent.submission_id}"]`);
  await expect(listed.locator('.title')).toHaveText(`${decision!.id}: ${summary}`);
  await expect(listed.locator('.meta')).toContainText('Entered on screen');
  await approver.close();

  await approveAsSecondAdmin(sent.submission_id);
  try {
    await page.goto('/governance?tab=decisions');
    await expect(page.getByText(summary)).toBeVisible();
    await page.goto('/governance?tab=actions');
    await expect(page.getByText('Brief the minister on the delay')).toBeVisible();
    await expect(page.getByText('Update the land law timeline')).toBeVisible();
  } finally {
    // Other tests count the seeded decisions, so take this one away again.
    await query("delete from actions where source_type = 'decision' and source_id = $1", [decision!.id]);
    await query('delete from decision_links where decision_id = $1', [decision!.id]);
    await query('delete from decisions where decision_id = $1', [decision!.id]);
  }
});

test('the decision form shows the same checks as you type, and keeps unsent work on the device', async ({ page }) => {
  await signIn(page, await lead('declive'));
  await page.goto('/records/decision/new');
  await page.getByLabel('Summary').fill('Pause the decree');
  // No follow-up yet: the score check says so beside the field.
  await expect(page.locator('[data-hint-for="follow_up_action"]')).toContainText('follow-up');
  await page.getByLabel('Reason').fill('Waiting for the survey');
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.getByTestId('draft-restored')).toBeVisible();
  await expect(page.getByLabel('Reason')).toHaveValue('Waiting for the survey');
  await expect(page.getByLabel('Summary')).toHaveValue('Pause the decree');
});

test('without JavaScript a reform lead adds a risk: a reform must be ticked, then it goes for approval', async ({ browser }) => {
  const email = await lead('risklead');
  const withJs = await (await browser.newContext()).newPage();
  await signIn(withJs, email);
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.addCookies(await withJs.context().cookies());
  const page = await context.newPage();

  await page.goto('/risks');
  await page.getByTestId('add-risk').click();
  await expect(page).toHaveURL(/\/records\/risk\/new$/);
  await page.getByRole('checkbox', { name: /RA1/ }).uncheck();
  await page.getByLabel('Description').fill('A ministerial reshuffle delays the land decree');
  await page.getByLabel('Category').selectOption('political');
  await chooseApprover(page);
  await page.getByTestId('record-send').click();
  await expect(page.getByTestId('record-notice')).toHaveText('Tick at least one reform, then send again.');
  // What was typed is still there.
  await expect(page.getByLabel('Description')).toHaveValue('A ministerial reshuffle delays the land decree');

  await page.getByRole('checkbox', { name: /RA1/ }).check();
  await page.getByLabel('Owner').selectOption({ label: 'E2E risklead' });
  await page.getByLabel('Likelihood (1 to 5)').selectOption('4');
  await page.getByLabel('Impact (1 to 5)').selectOption('4');
  await page.getByLabel('Likelihood after mitigation').selectOption('3');
  await page.getByLabel('Impact after mitigation').selectOption('3');
  await page.getByLabel('Mitigation', { exact: true }).fill('Brief the incoming minister within a week');
  await page.getByLabel('Trigger').fill('A reshuffle is announced');
  await page.getByLabel('Review date').fill('2026-12-15');
  await chooseApprover(page);
  await page.getByTestId('record-send').click();
  await expect(page).toHaveURL(/\/risks\?sent=risk&to=[0-9a-f-]{36}$/);
  await expect(page.getByTestId('sent')).toHaveText(/^Sent to .+ for approval\. You will be notified when it is approved\.$/);

  const sent = await latestSubmission(email);
  expect(sent.status).toBe('proposed');
  expect(sent.payload.rows[0]).toMatchObject({ entity: 'risk', op: 'create', fields: { category: 'political', likelihood: 4 }, links: [{ object_type: 'reform', object_id: 'RA1' }] });

  // Without JavaScript, "Add another action" on the decision form adds a row through the server.
  await page.goto('/records/decision/new');
  await expect(page.locator('[data-action-row]')).toHaveCount(1);
  await page.getByTestId('add-action').click();
  await expect(page.locator('[data-action-row]')).toHaveCount(2);
  await context.close();
  await withJs.close();
});

test('a new risk worded like one already recorded shows a warning with a link to it (decision 180)', async ({ page }) => {
  const [risk] = await query<{ risk_id: string; description: string }>("select risk_id, description from risks where status <> 'closed' order by risk_id limit 1");
  await signIn(page, await lead('similar'));
  await page.goto('/records/risk/new');
  const warning = page.getByTestId('similar-records');
  await expect(warning).toBeHidden();
  // The same risk in other case and with a word dropped is still found.
  await page.locator('#f-description').fill(risk!.description.toUpperCase().replace(/\b(the|may|and)\b /i, ''));
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('This looks like a risk already recorded');
  await expect(warning.getByRole('link', { name: `Open ${risk!.risk_id}` })).toHaveAttribute('href', `/records/risk/${risk!.risk_id}`);
  // Different wording: the warning goes.
  await page.locator('#f-description').fill('Exchange rate swings raise the cost of imported seed for growers');
  await expect(warning).toBeHidden();
});

test('a reform lead updates a risk: only the change is sent', async ({ page }) => {
  const email = await lead('riskedit');
  const [risk] = await query<{ risk_id: string }>(
    "select r.risk_id from risks r join risk_links l on l.risk_id = r.risk_id and l.object_type = 'reform' where l.object_id = 'RA1' and r.status <> 'closed' order by r.risk_id limit 1",
  );
  await signIn(page, email);
  await page.goto(`/risks?risk=${risk!.risk_id}`);
  await page.getByTestId('update-risk').click();
  await expect(page).toHaveURL(new RegExp(`/records/risk/${risk!.risk_id}$`));
  const mitigation = `Brief the cabinet office ${Date.now()}`;
  await page.getByLabel('Mitigation', { exact: true }).fill(mitigation);
  await chooseApprover(page);
  await page.getByTestId('record-send').click();
  // An old seeded risk may still miss things the checks want; then the card says what.
  const sentOrProblem = await Promise.race([
    page.waitForURL(/\/risks\?sent=risk_update&to=[0-9a-f-]{36}$/).then(() => 'sent'),
    page.getByText('Not sent yet', { exact: false }).first().waitFor().then(() => 'problem'),
  ]);
  const submission = await latestSubmission(email);
  expect(submission.payload.rows[0]).toMatchObject({ entity: 'risk', op: 'update', id: risk!.risk_id, fields: { mitigation } });
  expect(Object.keys(submission.payload.rows[0]!.fields)).toEqual(['mitigation']);
  if (sentOrProblem === 'sent') await expect(page.getByTestId('sent')).toHaveText(/^Sent to .+ for approval\. You will be notified when it is approved\.$/);
});

test('people who may not record see no buttons, and the form says why', async ({ page }) => {
  await signIn(page, await createAccount('reccontrib', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/risks');
  await expect(page.getByTestId('add-risk')).toHaveCount(0);
  await page.goto('/records/risk/new');
  await expect(page.getByTestId('record-not-allowed')).toBeVisible();
  await expect(page.locator('#record-form')).toHaveCount(0);
});

test('a second change to a risk replaces the one still waiting: one request, nothing dropped (decision 208)', async ({ page }) => {
  const email = await lead('riskagain');
  // A risk needs a named owner to pass the checks (B08).
  const [me] = await query<{ person_id: string }>('select person_id from app_users where email = $1', [email]);
  const risk = await addRisk('RK-840', ['RA1'], { owner_person_id: me!.person_id });
  await signIn(page, email);

  await page.goto(`/records/risk/${risk.id}`);
  await page.getByLabel('Mitigation', { exact: true }).fill('Brief the cabinet office');
  await page.getByLabel('Trigger', { exact: true }).fill('The decree is not on the agenda by March');
  await chooseApprover(page);
  await page.getByTestId('record-send').click();
  await page.waitForURL(/\/risks\?sent=risk_update/);
  await expect(page.getByTestId('sent')).not.toContainText('replaces');

  // The form shows the risk as stored, so only the corrected mitigation is typed again.
  await page.goto(`/records/risk/${risk.id}`);
  await page.getByLabel('Mitigation', { exact: true }).fill('Brief the cabinet office and the ministry of finance');
  await chooseApprover(page);
  await page.getByTestId('record-send').click();
  await page.waitForURL(/\/risks\?sent=risk_update.*replaced=1/);
  await expect(page.getByTestId('sent')).toContainText('It replaces your earlier change that was still waiting.');

  const sent = await query<{ status: string; fields: Record<string, unknown> }>(
    `select s.status, s.payload -> 'rows' -> 0 -> 'fields' as fields from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.payload -> 'rows' -> 0 ->> 'id' = $2 order by s.created_at`,
    [email, risk.id],
  );
  expect(sent.map((s) => s.status)).toEqual(['withdrawn', 'proposed']);
  expect(sent[1]!.fields).toMatchObject({ mitigation: 'Brief the cabinet office and the ministry of finance', trigger: 'The decree is not on the agenda by March' });
});
