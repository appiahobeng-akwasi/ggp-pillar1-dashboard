// Build step 6 acceptance: My items, the update card with live hints, the gate's answer next to
// each field, drafts on the device, "nothing changed", evidence upload, and the form without JavaScript.
import { expect, test } from '@playwright/test';
import { docx, pdf, png } from '../support/files';
import { addMilestone, chooseApprover, createAccount, query, removeTestRecords, RUN, sendForApproval, signIn } from './helpers';

// Milestones of this file's own: MS-850 to MS-858, all in RA1.
test.afterEach(removeTestRecords);

const latestStatus = async (milestone: string, email: string) =>
  (
    await query<{ status: string }>(
      `select s.status from submissions s join app_users u on u.user_id = s.submitted_by
        where u.email = $2 and s.payload -> 'rows' @> jsonb_build_array(jsonb_build_object('entity', 'milestone', 'id', $1::text))
        order by s.created_at desc limit 1`,
      [milestone, email],
    )
  )[0]?.status;

test('an owner finds their item, is told what to fix next to each field, fixes it and sends it for approval', async ({ page }) => {
  const email = await createAccount('owner', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  // Like a record nobody has touched: planned for 15 Sept 2026, still "on track".
  const { name } = await addMilestone('MS-850', 'RA1', email);
  await signIn(page, email);

  // The menu's link: the home page, where sign-in lands, names My items too (decision 193).
  await page.getByTestId('nav-work').getByRole('link', { name: 'My items' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'MS-850' })).toContainText('days overdue');
  // The row opens the side panel; Update opens the full card (decision 69).
  await page.getByRole('link', { name }).click();
  await page.getByTestId('panel-update').click();

  // The milestone is overdue but still says "on track": sending only a next action is refused.
  await page.getByLabel('Next action').fill('Send the draft decree to the minister');
  await chooseApprover(page);
  // A field the checks need is still empty, so the card says so first (decision 207); the person sends anyway.
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByTestId('gaps-dialog')).toContainText('New expected date');
  await page.getByTestId('gaps-dialog').getByRole('button', { name: 'Send anyway' }).click();
  await expect(page.locator('#card-status')).toContainText('Not sent yet');
  await expect(page.locator('#card-status')).toContainText('Quality score: 50');
  await expect(page.locator('[data-hint-for="status"]')).toContainText('The due date has passed but the status says on track');
  expect(await latestStatus('MS-850', email)).toBe('rejected_by_gate');

  // Live hints, from the same engine, as the person fixes it.
  await page.getByLabel('Status').selectOption('delayed');
  await expect(page.locator('[data-hint-for="forecast_date"]')).toContainText('Give a new expected date');
  await page.getByLabel('New expected date').fill('2026-12-15');
  await page.getByLabel('What is blocking or delaying it').fill('Waiting for the minister to sign');
  await expect(page.locator('[data-hint-for="forecast_date"]')).toBeEmpty();
  await expect(page.locator('#card-status')).toContainText('Quality score so far: 100');

  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();
  expect(await latestStatus('MS-850', email)).toBe('proposed');
  const attempts = await query<{ n: number }>(
    'select count(*)::int as n from dq_runs r join submissions s using (submission_id) join app_users u on u.user_id = s.submitted_by where u.email = $1',
    [email],
  );
  expect(attempts[0]!.n).toBe(2);
});

test('"nothing changed" confirms an item that is still accurate', async ({ page }) => {
  const email = await createAccount('confirm', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  const { name } = await addMilestone('MS-851', 'RA1', email, { planned_date: '2027-03-31', next_action: 'Hold the validation workshop' });
  await signIn(page, email);
  await page.goto('/my-items');
  await page.getByRole('link', { name }).click();
  await chooseApprover(page);
  await page.getByRole('button', { name: 'Nothing changed' }).click();
  await expect(page.getByTestId('sent')).toBeVisible();
  const rows = await query<{ fields: Record<string, unknown> }>(
    `select s.payload -> 'rows' -> 0 -> 'fields' as fields from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 and s.status = 'proposed'`,
    [email],
  );
  expect(rows[0]!.fields).toEqual({});
});

test('unsent changes are kept on the device and come back after a reload', async ({ page }) => {
  const email = await createAccount('draft', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await addMilestone('MS-852', 'RA1', email);
  await signIn(page, email);
  await page.goto('/items/milestone/MS-852');
  await page.getByLabel('Next action').fill('Phone the director before Friday');
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.getByLabel('Next action')).toHaveValue('Phone the director before Friday');
  await expect(page.getByTestId('draft-restored')).toBeVisible();
});

// Decision 91: drafts belong to one person. Signing out clears them, and another account on
// the same browser never sees someone else's unsent words.
test('a draft is not shown to the next person on a shared browser, and sign-out clears it', async ({ page }) => {
  const first = await createAccount('draftfirst', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  const second = await createAccount('draftsecond', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await addMilestone('MS-853', 'RA1', first);
  await signIn(page, first);
  await page.goto('/items/milestone/MS-853');
  await page.getByLabel('Next action').fill('Private note for the director');
  await page.waitForTimeout(800);
  const keys = () =>
    page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const open = indexedDB.open('ggp-dashboard', 1);
          open.onupgradeneeded = () => open.result.createObjectStore('drafts');
          open.onsuccess = () => {
            const request = open.result.transaction('drafts').objectStore('drafts').getAllKeys();
            request.onsuccess = () => {
              resolve(request.result.map(String));
              open.result.close();
            };
          };
        }),
    );
  // The draft is kept under the person's account, not just the item.
  const saved = await keys();
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatch(/^[0-9a-f-]{36}:milestone:MS-853$/);

  // The update card is a focus page (decision 84): sign out from the normal shell.
  await page.goto('/my-items');
  await page.getByTestId('account-menu').locator('summary').click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/(sign-in)?(\?.*)?$/);
  await page.goto('/sign-in');
  expect(await keys()).toEqual([]);

  await signIn(page, second);
  await page.goto('/items/milestone/MS-853');
  await expect(page.getByLabel('Next action')).not.toHaveValue('Private note for the director');
  await expect(page.getByTestId('draft-restored')).toHaveCount(0);
});

test('a photo is made smaller, sent with a resumable upload, and attached as evidence', async ({ page }) => {
  const email = await createAccount('photo', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await addMilestone('MS-854', 'RA1', email);
  await signIn(page, email);
  await page.goto('/items/milestone/MS-854');

  const photo = png(3200, 2400);
  await page.locator('#evidence-file').setInputFiles({ name: 'site-visit-photo.png', mimeType: 'image/png', buffer: photo });
  await expect(page.locator('#pending-uploads')).toContainText('is ready', { timeout: 30_000 });
  const uploads = await query<{ file_mime: string; file_bytes: string; file_path: string }>(
    'select e.file_mime, e.file_bytes, e.file_path from evidence_uploads e join app_users u on u.user_id = e.uploaded_by where u.email = $1',
    [email],
  );
  expect(uploads[0]).toMatchObject({ file_mime: 'image/jpeg' });
  expect(Number(uploads[0]!.file_bytes)).toBeLessThan(photo.length);
  expect(uploads[0]!.file_path).toMatch(/^evidence\/\d{4}\/[0-9a-f]{64}\.jpg$/);

  await page.getByLabel('Type of evidence').selectOption('screenshot');
  const evidenceDate = page.getByLabel('Date of the document');
  await evidenceDate.fill('2025-12-31');
  await page.getByLabel('Source institution').fill('MINAGRI');
  await page.getByLabel('Status').selectOption('complete');
  // The photo is attached, so the card asks only for the date, next to it (rule set 1.6.1, decision 211).
  const dateHint = page.locator('[data-hint-for="actual_date"]');
  await expect(dateHint).toContainText('Marked complete with no completion date. Give the date it was completed.');
  await expect(page.locator('#update-card')).not.toContainText('no evidence');
  await page.getByLabel('Date completed').fill('2026-11-02');
  await expect(dateHint).toBeEmpty();
  await page.getByLabel('Confidence in the evidence').selectOption('high');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.locator('#card-status')).toContainText('Not sent yet');
  await expect(page.locator('[data-hint-for="_other"]')).toContainText('is not a valid date between 2026 and 2031');
  await evidenceDate.fill('2026-11-02');
  await expect(page.locator('#card-status')).toContainText('Quality score so far: 100');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();

  // What the approver reads about the new file: its details and a size in words. Where it is
  // stored, its fingerprint and its technical type stay out of the comparison; the file itself
  // opens from the list beside it.
  const sent = await query<{ id: string }>(
    "select s.submission_id::text as id from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 and s.status = 'proposed'",
    [email],
  );
  await page.goto(`/approvals/${sent[0]!.id}`);
  const file = page.locator('section.row', { has: page.locator('tr[data-field="evidence_type"]') });
  await expect(file.locator('h3')).toHaveText(/^Evidence: /);
  await expect(file.locator('tr[data-field="file_bytes"] .proposed')).toHaveText(/^\d+(\.\d)? (KB|MB)$/);
  for (const field of ['file_path', 'file_sha256', 'file_mime']) await expect(file.locator(`tr[data-field="${field}"]`)).toHaveCount(0);
  await expect(page.locator('.evidence-pane .files a').first()).toBeVisible();
});

test('uploads resume after a break, and files are checked by their contents', async ({ page }) => {
  const email = await createAccount('resume', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await signIn(page, email);
  const file = Buffer.concat([pdf(), Buffer.alloc(2_500_000, 0x20)]);
  const tus = { 'tus-resumable': '1.0.0' };

  const created = await page.request.post('/api/uploads', { headers: { ...tus, 'upload-length': String(file.length) } });
  expect(created.status()).toBe(201);
  const url = created.headers()['location']!;

  // The connection drops after the first megabyte...
  const first = await page.request.patch(url, { headers: { ...tus, 'upload-offset': '0', 'content-type': 'application/offset+octet-stream' }, data: file.subarray(0, 1_048_576) });
  expect(first.status()).toBe(204);
  // ...and later the client asks where to carry on from.
  const head = await page.request.head(url, { headers: tus });
  expect(head.headers()['upload-offset']).toBe('1048576');
  const rest = await page.request.patch(url, { headers: { ...tus, 'upload-offset': '1048576', 'content-type': 'application/offset+octet-stream' }, data: file.subarray(1_048_576) });
  expect(rest.status()).toBe(204);
  const received = await page.request.post('/api/evidence/receive', { data: { uploadUrl: url, fileName: 'report.pdf' } });
  expect(await received.json()).toMatchObject({ ok: true, mime: 'application/pdf', bytes: file.length });

  // A Word file with macros is refused, whatever it is called.
  const macro = docx(true);
  const createdMacro = await page.request.post('/api/uploads', { headers: { ...tus, 'upload-length': String(macro.length) } });
  const macroUrl = createdMacro.headers()['location']!;
  await page.request.patch(macroUrl, { headers: { ...tus, 'upload-offset': '0', 'content-type': 'application/offset+octet-stream' }, data: macro });
  const refused = await page.request.post('/api/evidence/receive', { data: { uploadUrl: macroUrl, fileName: 'minutes.docx' } });
  expect(refused.status()).toBe(422);
  expect(await refused.json()).toEqual({ ok: false, reason: 'macro' });
});

test('someone else cannot carry on or claim your upload', async ({ page, browser }) => {
  const owner = await createAccount('upowner', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  const other = await createAccount('uother', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await signIn(page, owner);
  const tus = { 'tus-resumable': '1.0.0' };
  const created = await page.request.post('/api/uploads', { headers: { ...tus, 'upload-length': '10' } });
  const url = created.headers()['location']!;

  const context = await browser.newContext();
  const intruder = await context.newPage();
  await signIn(intruder, other);
  expect((await intruder.request.head(url, { headers: tus })).status()).toBe(403);
  expect((await intruder.request.post('/api/evidence/receive', { data: { uploadUrl: url, fileName: 'x.pdf' } })).status()).toBe(404);
  await context.close();
});

test('the update card works with JavaScript switched off', async ({ browser }) => {
  const email = await createAccount('nojs', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await addMilestone('MS-855', 'RA1', email);
  const withJs = await browser.newContext();
  const signInPage = await withJs.newPage();
  await signIn(signInPage, email);
  const cookies = await withJs.cookies();
  await withJs.close();

  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto('/items/milestone/MS-855');
  await page.getByLabel('Status').selectOption('delayed');
  await page.getByLabel('New expected date').fill('2027-01-31');
  await page.getByLabel('What is blocking or delaying it').fill('Budget line not yet released');
  await page.getByLabel('Next action').fill('Ask the finance director for the release date');
  await page.locator('#evidence-file').setInputFiles({ name: 'letter.pdf', mimeType: 'application/pdf', buffer: pdf(`${RUN} ${test.info().title}`) });
  await chooseApprover(page);
  await sendForApproval(page);

  // The file is attached, but its details could not be filled in yet: the gate says what is missing.
  await expect(page.locator('#card-status')).toContainText('Not sent yet');
  await expect(page.getByText('Add the source institution, date and type of this evidence.')).toBeVisible();
  await page.getByLabel('Title').fill('Letter from the finance director');
  await page.getByLabel('Type of evidence').selectOption('letter');
  await page.getByLabel('Date of the document').fill('2026-11-01');
  await page.getByLabel('Source institution').fill('Ministry of Finance');
  await page.getByLabel('Confidence in the evidence').selectOption('medium');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();
  const rows = await query<{ n: number }>(
    `select jsonb_array_length(s.payload -> 'rows')::int as n from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 and s.status = 'proposed'`,
    [email],
  );
  expect(rows[0]!.n).toBe(2);
  await context.close();
});

test('a reform lead sees items with no owner and can assign one', async ({ page }) => {
  const lead = await createAccount('lead', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  await addMilestone('MS-856', 'RA1', null);
  await signIn(page, lead);
  await page.goto('/my-items?tab=reforms&no_owner=1');
  await expect(page.getByRole('row').filter({ hasText: 'MS-856' })).toContainText('No owner');
  await page.goto('/items/milestone/MS-856');
  await expect(page.getByLabel('Person who updates this')).toBeVisible();
});

test('a file over 5 MB and under the 10 MB limit arrives and can be attached', async ({ page }) => {
  // It used to restart from nothing for ever once 5 MB had been sent ("Connection lost").
  const email = await createAccount('sixmb', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await addMilestone('MS-857', 'RA1', email);
  await signIn(page, email);
  await page.goto('/items/milestone/MS-857');
  const report = Buffer.concat([pdf(`six megabytes ${RUN}`).subarray(0, -6), Buffer.alloc(6 * 1024 * 1024, '% padding\n'), Buffer.from('%%EOF\n')]);
  await page.locator('#evidence-file').setInputFiles({ name: 'annual-report.pdf', mimeType: 'application/pdf', buffer: report });
  await expect(page.locator('#pending-uploads')).toContainText('is ready', { timeout: 60_000 });
  const uploads = await query<{ file_bytes: string }>(
    'select e.file_bytes from evidence_uploads e join app_users u on u.user_id = e.uploaded_by where u.email = $1',
    [email],
  );
  expect(Number(uploads[0]!.file_bytes)).toBe(report.length);
});

test('a file over the 10 MB limit is refused at once, with the reason', async ({ page }) => {
  const email = await createAccount('toobig', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await addMilestone('MS-858', 'RA1', email);
  await signIn(page, email);
  await page.goto('/items/milestone/MS-858');
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/uploads')) sent.push(request.method());
  });
  const huge = Buffer.concat([pdf(`too big ${RUN}`), Buffer.alloc(10 * 1024 * 1024, '% padding\n')]);
  await page.locator('#evidence-file').setInputFiles({ name: 'scan.pdf', mimeType: 'application/pdf', buffer: huge });
  await expect(page.locator('#upload-status')).toContainText('This file is larger than 10 MB');
  expect(sent).toEqual([]);
});
