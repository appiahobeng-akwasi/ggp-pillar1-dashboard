// Build step 9 acceptance (spec 01 sections 7 and 13.4): an owner sends an update; the approver
// sees it in the queue, reads current and proposed side by side with the score and the evidence,
// and approves; the owner is told and the item has changed. Plus return, confirmations together,
// a refused approval, and approving without JavaScript.
// Milestones of this file's own: MS-810 to MS-815, in RA2 and RA3.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { pdf } from '../support/files';
import { addMilestone, approveSubmission, chooseApprover, createAccount, query, removeTestRecords, RUN, sendForApproval, signIn, signInAdmin } from './helpers';

test.afterEach(removeTestRecords);

async function signedIn(browser: Browser, email: string, javaScriptEnabled = true): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signIn(page, email);
  if (javaScriptEnabled) return page;
  const cookies = await context.cookies();
  const plain = await browser.newContext({ javaScriptEnabled: false });
  await plain.addCookies(cookies);
  return plain.newPage();
}

async function sendCatchUp(page: Page, milestone: string, approver: string, withEvidence = false): Promise<void> {
  await page.goto(`/items/milestone/${milestone}`);
  await page.getByLabel('Status').selectOption('delayed');
  await page.getByLabel('New expected date').fill('2027-01-15');
  await page.getByLabel('What is blocking or delaying it').fill('Waiting for the minister to sign');
  await page.getByLabel('Next action').fill('Send the decree to the minister');
  if (withEvidence) {
    await page.locator('#evidence-file').setInputFiles({ name: 'cover-letter.pdf', mimeType: 'application/pdf', buffer: pdf(`approvals ${RUN} ${milestone}`) });
    await expect(page.locator('#pending-uploads')).toContainText('is ready');
    await page.getByLabel('Type of evidence').selectOption('letter');
    await page.getByLabel('Date of the document').fill('2026-11-02');
    await page.getByLabel('Source institution').fill('MINAGRI');
  }
  await chooseApprover(page, approver);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();
}

const latestSubmission = async (milestone: string, email: string) =>
  (
    await query<{ submission_id: string }>(
      `select s.submission_id from submissions s join app_users u on u.user_id = s.submitted_by
        where u.email = $2 and s.payload -> 'rows' @> jsonb_build_array(jsonb_build_object('entity', 'milestone', 'id', $1::text))
        order by s.created_at desc limit 1`,
      [milestone, email],
    )
  )[0]!.submission_id;

test('the approver reads current and proposed side by side, opens the evidence, approves; the owner is told', async ({ browser }) => {
  const owner = await createAccount('apowner', { role: 'contributor', scope: [{ reformId: 'RA2', canApprove: false }] });
  const lead = await createAccount('aplead', { role: 'reform_lead', scope: [{ reformId: 'RA2', canApprove: true }] });
  await addMilestone('MS-810', 'RA2', owner);
  const ownerPage = await signedIn(browser, owner);
  await sendCatchUp(ownerPage, 'MS-810', lead, true);
  const id = await latestSubmission('MS-810', owner);

  const leadPage = await signedIn(browser, lead);
  await expect(leadPage.getByTestId('nav-approvals')).toContainText(/Approvals\s*\d+/);
  await leadPage.getByTestId('nav-approvals').click();
  await leadPage.locator(`[data-submission="${id}"] a`).click();

  const status = leadPage.locator('.diff tr[data-field="status"]');
  await expect(status.locator('th')).toHaveText('Status');
  await expect(status.locator('.current')).toHaveText('On track');
  await expect(status.locator('.proposed')).toHaveText('Delayed');
  await expect(leadPage.locator('.diff tr[data-field="forecast_date"] .proposed')).toHaveText('15 Jan 2027');
  // Evidence attached without "confidence in the evidence" costs a scored point: the approver sees it.
  await expect(leadPage.getByTestId('quality')).toContainText('Quality score 94.4 (pass mark 80)');
  await leadPage.getByText('Points the checks raised').click();
  await expect(leadPage.locator('.checks details')).toContainText('Rate how confident you are in the evidence.');

  // The file's name opens its preview on this page (decision 214); Download is the signed link, for one minute.
  await expect(leadPage.getByRole('link', { name: 'cover-letter' })).toHaveAttribute('href', /\/approvals\/[^?]+\?.*preview=/);
  const download = leadPage.locator('.file-actions').getByTestId('download-file');
  const file = await leadPage.request.get((await download.getAttribute('href'))!, { maxRedirects: 0 });
  expect(file.status()).toBe(302);
  expect(file.headers()['location']).toContain('X-Amz-Expires=60');

  // Clicking Approve opens a confirmation panel first; pressing Escape cancels without applying.
  await leadPage.getByTestId('approve-trigger').click();
  await expect(leadPage.getByTestId('approve-confirm')).toBeVisible();
  await leadPage.keyboard.press('Escape');
  await expect(leadPage.getByTestId('approve-confirm')).toBeHidden();
  await approveSubmission(leadPage);
  await expect(leadPage.getByTestId('done')).toContainText('Approved and applied');

  await ownerPage.goto('/my-items');
  await expect(ownerPage.getByTestId('nav-notices')).toHaveAccessibleName('Notices (1)');
  await ownerPage.getByTestId('nav-notices').click();
  await expect(ownerPage.locator('[data-kind="submission_approved"]')).toContainText('Your update was approved and applied.');
  await ownerPage.goto('/items/milestone/MS-810');
  await expect(ownerPage.getByLabel('Status')).toHaveValue('delayed');
  await expect(ownerPage.getByTestId('last-update')).toContainText('entered by E2E apowner');
  const evidence = await query<{ n: number }>("select count(*)::int as n from evidence_links where object_type = 'milestone' and object_id = 'MS-810'");
  expect(evidence[0]!.n).toBeGreaterThan(0);
});

test('an approver returns an update with a note; the owner sees the note, fixes it and sends again', async ({ browser }) => {
  const owner = await createAccount('rtowner', { role: 'contributor', scope: [{ reformId: 'RA2', canApprove: false }] });
  const lead = await createAccount('rtlead', { role: 'reform_lead', scope: [{ reformId: 'RA2', canApprove: true }] });
  await addMilestone('MS-811', 'RA2', owner);
  const ownerPage = await signedIn(browser, owner);
  await sendCatchUp(ownerPage, 'MS-811', lead);
  const id = await latestSubmission('MS-811', owner);

  // The sender, who is not in their own queue, sees the same reform on it as the approver does.
  await ownerPage.goto(`/approvals/${id}`);
  await expect(ownerPage.locator('.detail-head .meta-line')).toContainText('RA2');
  await expect(ownerPage.locator('.detail-head .meta-line')).not.toContainText('Programme-wide');

  const leadPage = await signedIn(browser, lead);
  await leadPage.goto(`/approvals/${id}`);
  await expect(leadPage.locator('.detail-head .meta-line')).toContainText('RA2');
  await leadPage.getByTestId('decide-bar').getByText('Return for changes').click();
  await leadPage.getByLabel('What needs fixing (required)').fill('Attach the letter from the minister');
  await leadPage.getByRole('button', { name: 'Return with this note' }).click();
  await expect(leadPage.getByTestId('done')).toContainText('Returned');

  await ownerPage.goto('/notices');
  await expect(ownerPage.locator('[data-kind="submission_returned"]')).toContainText('Attach the letter from the minister');
  await ownerPage.goto('/items/milestone/MS-811');
  await expect(ownerPage.getByRole('alert')).toContainText('Returned for changes: Attach the letter from the minister');
  await chooseApprover(ownerPage, lead);
  await sendForApproval(ownerPage);
  await expect(ownerPage.getByTestId('sent')).toBeVisible();
  const rows = await query<{ status: string }>('select status from submissions where submission_id = $1', [id]);
  expect(rows[0]!.status).toBe('proposed');
});

test('several "nothing changed" confirmations are approved together', async ({ browser }) => {
  const owner = await createAccount('cfowner', { role: 'contributor', scope: [{ reformId: 'RA2', canApprove: false }] });
  const lead = await createAccount('cflead', { role: 'reform_lead', scope: [{ reformId: 'RA2', canApprove: true }] });
  const ownerPage = await signedIn(browser, owner);
  for (const milestone of ['MS-812', 'MS-813']) {
    await addMilestone(milestone, 'RA2', owner, { planned_date: '2027-03-31', next_action: 'Hold the validation workshop' });
    await ownerPage.goto(`/items/milestone/${milestone}`);
    await chooseApprover(ownerPage, lead);
    await ownerPage.getByRole('button', { name: 'Nothing changed' }).click();
    await expect(ownerPage.getByTestId('sent')).toBeVisible();
  }
  const leadPage = await signedIn(browser, lead);
  await leadPage.goto('/approvals?show=confirmations');
  const mine = await query<{ submission_id: string }>(
    "select s.submission_id from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 and s.status = 'proposed'",
    [owner],
  );
  // Leave only this test's confirmations ticked.
  for (const box of await leadPage.locator('input[name="submission_id"]').all()) {
    const value = await box.getAttribute('value');
    if (!mine.some((m) => m.submission_id === value)) await box.uncheck();
  }
  await leadPage.getByRole('button', { name: 'Approve the selected confirmations' }).click();
  await expect(leadPage.getByTestId('batch-done')).toContainText('2 approved. 0 could not');
  const fresh = await query<{ n: number }>("select count(*)::int as n from milestones where milestone_id in ('MS-812', 'MS-813') and last_confirmed_at > now() - interval '5 minutes'");
  expect(fresh[0]!.n).toBe(2);
});

test('an approval refused by the live checks goes back to the sender with the reason (decision 190)', async ({ browser }) => {
  const owner = await createAccount('w10owner', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] });
  const lead = await createAccount('w10lead', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  await addMilestone('MS-814', 'RA3', owner);
  const ownerPage = await signedIn(browser, owner);
  await sendCatchUp(ownerPage, 'MS-814', lead);
  const id = await latestSubmission('MS-814', owner);
  // Someone else's change to the same item lands first.
  await query("update milestones set comments = 'Changed elsewhere' where milestone_id = 'MS-814'");

  const leadPage = await signedIn(browser, lead, false);
  await leadPage.goto(`/approvals/${id}`);
  await approveSubmission(leadPage);
  // Nothing of it is applied; it goes straight back to the sender, who is told why.
  await expect(leadPage.getByTestId('done')).toContainText('it went back to the person who sent it');
  await expect(leadPage.getByTestId('done')).toContainText("Someone else's change to one of these items was approved after you sent this");
  const rows = await query<{ status: string; review_note: string; comments: string }>(
    "select s.status, s.review_note, m.comments from submissions s, milestones m where s.submission_id = $1 and m.milestone_id = 'MS-814'",
    [id],
  );
  expect(rows[0]).toMatchObject({ status: 'returned', comments: 'Changed elsewhere' });
  expect(rows[0]!.review_note).toMatch(/^Returned automatically when E2E w10lead tried to approve it: Someone else's change/);
  const told = await query<{ n: number }>(
    "select count(*)::int as n from notification_log n join app_users u on u.person_id = n.person_id where n.kind = 'submission_returned' and n.object_id = $1 and u.email = $2",
    [id, owner],
  );
  expect(told[0]!.n).toBe(1);
});

test('approving works without JavaScript', async ({ browser }) => {
  const owner = await createAccount('njowner', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] });
  const lead = await createAccount('njlead', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  await addMilestone('MS-815', 'RA3', owner);
  const ownerPage = await signedIn(browser, owner);
  await sendCatchUp(ownerPage, 'MS-815', lead);
  const id = await latestSubmission('MS-815', owner);
  const leadPage = await signedIn(browser, lead, false);
  await leadPage.goto(`/approvals/${id}`);
  await approveSubmission(leadPage, 'Thank you');
  await expect(leadPage.getByTestId('done')).toContainText('Approved and applied');
});

test('the sender chooses who approves: only that person sees it, and the sender is told who it went to', async ({ browser }) => {
  const owner = await createAccount('choowner', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] });
  const chosen = await createAccount('chochosen', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  const other = await createAccount('chother', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  await addMilestone('MS-816', 'RA3', owner);
  const ownerPage = await signedIn(browser, owner);
  await ownerPage.goto('/items/milestone/MS-816');
  const list = ownerPage.getByLabel('Send to', { exact: true });
  const idOf = async (email: string) => (await query<{ user_id: string }>('select user_id from app_users where email = $1', [email]))[0]!.user_id;
  await expect(list.locator(`option[value="${await idOf(chosen)}"]`)).toHaveText('E2E chochosen · Reform lead');
  await expect(list.locator(`option[value="${await idOf(other)}"]`)).toHaveText('E2E chother · Reform lead');
  await expect(list.locator(`option[value="${await idOf(owner)}"]`)).toHaveCount(0);

  // Sending without choosing is refused, and nothing is sent.
  await ownerPage.getByLabel('Status').selectOption('delayed');
  await ownerPage.getByLabel('New expected date').fill('2027-01-15');
  await ownerPage.getByLabel('What is blocking or delaying it').fill('Waiting for the cooperative');
  await ownerPage.getByLabel('Next action').fill('Agree the draft with the cooperative');
  await sendForApproval(ownerPage);
  await expect(ownerPage.getByText('Choose who should approve this update.').first()).toBeVisible();
  expect(await query("select 1 from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 and s.status = 'proposed'", [owner])).toHaveLength(0);

  await chooseApprover(ownerPage, chosen);
  await sendForApproval(ownerPage);
  await expect(ownerPage.getByTestId('sent')).toHaveText('Sent to E2E chochosen for approval. You will be notified when it is approved.');
  const id = await latestSubmission('MS-816', owner);

  // Another lead of the same reform does not see it; the chosen lead does, marked as theirs.
  const otherPage = await signedIn(browser, other);
  await otherPage.goto('/approvals');
  await expect(otherPage.locator(`[data-submission="${id}"]`)).toHaveCount(0);
  // A programme administrator sees it under Backup cover and gets a clear backup notice (decision 227).
  const backupAdmin = await createAccount('chobackup', { role: 'programme_admin' });
  const backupPage = await (await browser.newContext()).newPage();
  await signInAdmin(backupPage, backupAdmin);
  await backupPage.goto('/approvals');
  await expect(backupPage.getByTestId('approvals-sla')).toBeVisible();
  await expect(backupPage.getByTestId('tab-backup')).toBeVisible();
  await backupPage.goto(`/approvals/${id}`);
  await expect(backupPage.getByTestId('backup-cover-note')).toContainText('Sent to E2E chochosen');
  await backupPage.context().close();

  const chosenPage = await signedIn(browser, chosen);
  await chosenPage.goto('/notices');
  await expect(chosenPage.locator('[data-kind="approval_needed"]').first()).toBeVisible();
  await chosenPage.goto('/approvals');
  await expect(chosenPage.getByTestId('approvals-sla')).toBeVisible();
  await chosenPage.goto(`/approvals/${id}`);
  await expect(chosenPage.getByTestId('sent-to')).toHaveText('Sent to you');
  await expect(chosenPage.getByTestId('backup-cover-note')).toHaveCount(0);
  await approveSubmission(chosenPage);
  await expect(chosenPage.getByTestId('done')).toContainText('Approved and applied');
});
