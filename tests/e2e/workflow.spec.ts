// The workflow restyle (decisions 78 to 82): the top bar menus, Getting started, and the approvals
// inbox (grouped list, checks box, previews on request and full screen (decision 195), J and K,
// Ctrl + Enter, moving on to the next update). Milestones of this file's own: MS-880 to MS-883,
// programme-wide but for the last.
// Whatever is still waiting on them when a test ends is withdrawn with them, so other tests'
// queues are unchanged.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { png } from '../support/files';
import { addMilestone, chooseApprover, createAccount, query, removeTestRecords, sendForApproval, signIn, signInAdmin } from './helpers';

test.afterEach(removeTestRecords);

async function adminPage(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signInAdmin(page, email);
  return page;
}

const pending = async (milestone: string, email: string) =>
  (
    await query<{ submission_id: string; status: string }>(
      `select s.submission_id, s.status from submissions s join app_users u on u.user_id = s.submitted_by
        where u.email = $2 and s.payload -> 'rows' @> jsonb_build_array(jsonb_build_object('entity', 'milestone', 'id', $1::text))
        order by s.created_at desc limit 1`,
      [milestone, email],
    )
  )[0]!;

test('the top bar: New lists what your role can start, Help explains approval, and Esc closes menus', async ({ page }) => {
  await signIn(page, await createAccount('wfcontrib', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] }));
  await page.goto('/my-items');
  const menu = page.getByTestId('new-menu');
  await menu.locator('summary').click();
  await expect(menu.getByRole('link', { name: /Update an item/ })).toBeVisible();
  await expect(menu.getByRole('link', { name: /Upload a workbook/ })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: /Enter for someone else/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(menu.getByRole('link', { name: /Update an item/ })).toBeHidden();

  await page.getByTestId('help-menu').locator('summary').click();
  await expect(page.getByTestId('help-menu')).toContainText('How an update is approved');
  // A click elsewhere closes it.
  await page.locator('h1').click();
  await expect(page.getByTestId('help-menu').getByText('How an update is approved')).toBeHidden();

  await page.getByTestId('account-menu').locator('summary').click();
  await expect(page.getByTestId('account-menu')).toContainText('Contributor');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  // Getting started: signed in is done; the tour is next (decision 174), then sending and evidence.
  await expect(page.getByTestId('getting-started')).toContainText('1 of 4 done');
  await expect(page.getByTestId('getting-started')).toContainText('Take the tour of the dashboard');
});

test('viewers have nothing to send: no New menu, and Getting started offers only the tour', async ({ page }) => {
  await signIn(page, await createAccount('wfviewer', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.getByTestId('new-menu')).toHaveCount(0);
  await expect(page.getByTestId('getting-started')).toContainText('1 of 2 done');
  await expect(page.getByTestId('getting-started')).toContainText('Take the tour of the dashboard');
  // Putting the tour aside clears the checklist for a viewer.
  await page.goto('/start');
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByTestId('getting-started')).toHaveCount(0);
});

test('the approvals inbox: grouped list, checks box, preview on request and full screen, J and K, Ctrl + Enter moves on', async ({ browser }) => {
  const sender = await createAccount('wfsender', { role: 'programme_admin' });
  const approver = await createAccount('wfapprover', { role: 'programme_admin' });
  // B08 needs a named owner on an open milestone.
  await addMilestone('MS-880', null, sender, { next_action: 'Share the dashboard with the Secretariat', planned_date: '2027-03-31' });
  await addMilestone('MS-881', null, sender, { planned_date: '2027-03-31' });

  const senderPage = await adminPage(browser, sender);
  await expect(senderPage.getByTestId('getting-started')).toContainText('1 of 5 done');
  // A catch-up with a photo as evidence on MS-881, and "nothing changed" on MS-880.
  await senderPage.goto('/items/milestone/MS-881');
  await senderPage.getByLabel('Status').selectOption('delayed');
  await senderPage.getByLabel('New expected date').fill('2027-02-15');
  await senderPage.getByLabel('What is blocking or delaying it').fill('Waiting for the Secretariat');
  await senderPage.getByLabel('Next action').fill('Agree the date with the Secretariat');
  // A fresh image on each run passes the gate's duplicate file check.
  await senderPage.locator('#evidence-file').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png(randomInt(64, 1024), randomInt(48, 1024)) });
  await expect(senderPage.locator('#pending-uploads')).toContainText('is ready');
  await senderPage.getByLabel('Type of evidence').selectOption('screenshot');
  await senderPage.getByLabel('Date of the document').fill('2026-11-03');
  await senderPage.getByLabel('Source institution').fill('Secretariat');
  await chooseApprover(senderPage);
  await sendForApproval(senderPage);
  await expect(senderPage.getByTestId('sent')).toBeVisible();
  await senderPage.goto('/items/milestone/MS-880');
  await chooseApprover(senderPage);
  await senderPage.getByRole('button', { name: 'Nothing changed' }).click();
  await expect(senderPage.getByTestId('sent')).toBeVisible();
  // The update card is a focused page with no sidebar; Getting started shows on My items.
  await senderPage.goto('/my-items');
  await expect(senderPage.getByTestId('getting-started')).toContainText('3 of 5 done');
  const update = (await pending('MS-881', sender)).submission_id;
  const confirmation = (await pending('MS-880', sender)).submission_id;

  const page = await adminPage(browser, approver);
  await page.goto('/approvals');
  await expect(page.getByTestId('approval-list')).toContainText('E2E wfsender');
  await expect(page.getByTestId('overview-confirmations')).toBeVisible();

  // The update: title, checks box, the change rows, the evidence with a preview on request.
  await page.goto(`/approvals/${update}`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Update to Milestone MS-881');
  await expect(page.getByTestId('quality')).toContainText('Quality score');
  await expect(page.locator('.diff tr[data-field="status"] .proposed')).toHaveText('Delayed');
  await expect(page.locator('img.preview')).toHaveCount(0);
  await page.getByRole('link', { name: 'Show preview' }).click();
  const image = page.locator('img.preview');
  await expect(image).toBeVisible();
  const served = await page.request.get((await image.getAttribute('src'))!);
  expect(served.status()).toBe(200);
  expect(served.headers()['content-type']).toMatch(/^image\//);
  // Full screen (decision 195): the preview box fills the screen, the picture scaled to fit, and
  // the button says how to leave. "Open in a new tab" opens the same checked address.
  const box = page.getByTestId('file-preview');
  const newTab = box.getByTestId('open-new-tab');
  await expect(newTab).toHaveAttribute('href', (await image.getAttribute('src'))!);
  await expect(newTab).toHaveAttribute('target', '_blank');
  await box.getByRole('button', { name: 'Full screen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid') ?? null)).toBe('file-preview');
  await expect(box.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  expect(await image.evaluate((img) => getComputedStyle(img).objectFit)).toBe('contain');
  await box.getByRole('button', { name: 'Exit full screen' }).click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  await expect(box.getByRole('button', { name: 'Full screen' })).toBeVisible();

  // J and K move through the list; nothing is decided by them.
  await page.goto(`/approvals/${update}`);
  const before = page.url();
  const hasNext = (await page.locator('[data-key-next]').count()) > 0;
  await page.locator('body').press(hasNext ? 'j' : 'k');
  await expect(page).not.toHaveURL(before);
  await page.locator('body').press(hasNext ? 'k' : 'j');
  await expect(page).toHaveURL(before);
  expect((await pending('MS-881', sender)).status).toBe('proposed');

  // Ctrl + Enter opens the confirmation panel first (decision 225); pressing it again approves and moves on.
  await page.locator('body').press('Control+Enter');
  await expect(page.getByTestId('approve-confirm')).toBeVisible();
  expect((await pending('MS-881', sender)).status).toBe('proposed');
  await page.getByTestId('approve-confirm').press('Control+Enter');
  await expect(page.getByTestId('done')).toContainText('Approved and applied');
  await expect(page).not.toHaveURL(before);
  await expect.poll(async () => (await pending('MS-881', sender)).status).toBe('applied');

  // Typing a return note and pressing Ctrl + Enter returns it; it never approves.
  await page.goto(`/approvals/${confirmation}`);
  await page.getByTestId('decide-bar').getByText('Return for changes').click();
  await page.getByLabel('What needs fixing (required)').fill('Please confirm with the Secretariat first');
  await page.getByLabel('What needs fixing (required)').press('Control+Enter');
  await expect(page.getByTestId('done')).toContainText('Returned');
  await expect.poll(async () => (await pending('MS-880', sender)).status).toBe('returned');
});

// Closed menus, hidden chart tables and long values once made pages wider than a phone, so the
// browser zoomed out and the tab bar and decision bar fell off the screen.
test('on a phone no page is wider than the screen', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await signInAdmin(page, await createAccount('wfwidth', { role: 'programme_admin' }));
  const update = (await query<{ id: string }>("select submission_id as id from submissions where status = 'proposed' order by created_at limit 1"))[0]?.id;
  const paths = ['/my-items', '/approvals', '/approvals?show=confirmations', '/uploads', '/uploads/new', '/executive', '/portfolio', '/pathway', '/risks', '/merl', '/governance', '/reviews', '/notices', '/account', '/my-data-quality', '/guide', '/admin', '/admin/health', '/admin/data-quality', '/admin/users', '/on-behalf', '/search?q=MS', '/items/milestone/MS-002'];
  if (update) paths.push(`/approvals/${update}`);
  for (const path of paths) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
  }
});

test('the item panel: Actions, a warning line, Activity; the update card is a focused page with live chips', async ({ browser }) => {
  const owner = await createAccount('wfowner', { role: 'programme_admin' });
  await addMilestone('MS-882', null, owner, { next_action: 'Share the dashboard with the Secretariat', planned_date: '2027-03-31', last_confirmed_at: new Date(Date.now() - 45 * 86_400_000) });
  const page = await adminPage(browser, owner);
  await page.goto('/my-items?open=milestone/MS-882');
  const panel = page.getByTestId('side-panel');
  // The milestone was last confirmed 45 days ago, so the item is stale.
  await expect(panel.getByTestId('panel-warning')).toContainText('Not confirmed for over 30 days');
  await panel.getByTestId('panel-actions').locator('summary').click();
  await expect(panel.getByRole('link', { name: 'Open the full update card' })).toBeVisible();
  await page.keyboard.press('Escape');

  // The owner may read the Activity tab.
  await panel.getByTestId('tab-activity').click();
  await expect(page).toHaveURL(/panel=activity/);

  // The update card is a focused page: no sidebar, a close button, and chips that follow the checks.
  await page.goto('/items/milestone/MS-882');
  await expect(page.getByTestId('nav-work')).toHaveCount(0);
  await page.getByLabel('Status').selectOption('delayed');
  await expect(page.locator('[data-chip-for="forecast_date"]')).toHaveAttribute('data-state', /error|warning/);
  await page.getByLabel('New expected date').fill('2027-04-30');
  await page.getByLabel('What is blocking or delaying it').fill('Waiting for the Secretariat');
  await expect(page.locator('[data-chip-for="forecast_date"]')).toHaveAttribute('data-state', 'ok');
  await page.locator('h1').click();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/my-items\?open=milestone\/MS-882/);

  // Nothing changed from the panel, then the Activity tab shows who sent it.
  await page.getByTestId('side-panel').getByRole('button', { name: 'Nothing changed' }).click();
  await expect(page.getByTestId('sent')).toBeVisible();
  await page.goto('/my-items?open=milestone/MS-882&panel=activity');
  await expect(page.getByTestId('activity')).toContainText('Sent by E2E wfowner');
});

test('Needs your action on My items, and the rules reference', async ({ browser }) => {
  // Someone confirms an item of theirs is unchanged, so a confirmation waits for an approver.
  const owner = await createAccount('wfconfirms', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] });
  await addMilestone('MS-883', 'RA3', owner, { planned_date: '2027-03-31', next_action: 'Hold the validation workshop' });
  const ownerPage = await (await browser.newContext()).newPage();
  await signIn(ownerPage, owner);
  await ownerPage.goto('/items/milestone/MS-883');
  await chooseApprover(ownerPage);
  await ownerPage.getByRole('button', { name: 'Nothing changed' }).click();
  await expect(ownerPage.getByTestId('sent')).toBeVisible();

  const approver = await createAccount('wfneeds', { role: 'programme_admin' });
  const page = await adminPage(browser, approver);
  await page.goto('/my-items');
  await expect(page.getByTestId('greeting')).toContainText('E2E');
  // The confirmation shows here with one button.
  const confirmations = page.getByTestId('action-confirmations');
  await expect(confirmations).toContainText('Confirmations to approve');
  await confirmations.getByRole('link').click();
  await expect(page).toHaveURL(/\/approvals\?show=confirmations/);
  await page.getByRole('button', { name: 'Approve the selected confirmations' }).click();
  await expect(page.getByTestId('batch-done')).toBeVisible();

  // The rules reference: search, then one rule in the panel, in plain words.
  await page.goto('/rules?q=B08');
  await expect(page.locator('[data-rule="B08"]')).toBeVisible();
  await page.locator('[data-rule="B08"] a').click();
  await expect(page.getByTestId('rule-message')).not.toBeEmpty();
  await expect(page.getByTestId('side-panel')).toContainText('Must pass to send');
});
