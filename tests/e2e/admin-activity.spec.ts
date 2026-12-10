// End-to-end acceptance for /admin/activity and /admin/activity.csv (decision 217).
// Runs in CI against local Supabase only.
import { expect, test } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { png } from '../support/files';
import { chooseApprover, createAccount, query, removeTestRecords, RUN, signIn, signInAdmin } from './helpers';

const EVIDENCE_TITLE = `Activity E2E Evidence (${RUN})`;

test.afterEach(removeTestRecords);

test.afterAll(async () => {
  const rows = await query<{ id: string }>('select evidence_id as id from evidence_items where title = $1', [EVIDENCE_TITLE]);
  const ids = rows.map((r) => r.id);
  if (ids.length > 0) {
    await query('delete from evidence_links where evidence_id = any($1::text[])', [ids]);
    await query('delete from evidence_items where evidence_id = any($1::text[])', [ids]);
  }
});

test('admin opens an evidence file, sees file_open on Activity, exports CSV and sees the export event', async ({ browser }) => {
  test.setTimeout(90_000);
  const lead = await createAccount('actlead', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: false }] });
  const admin = await createAccount('actadmin', { role: 'programme_admin' });

  // Attach and approve a small PNG evidence item so there is a real stored file to open.
  const leadPage = await (await browser.newContext()).newPage();
  await signIn(leadPage, lead);
  await leadPage.goto('/pathway?reform=RA1&stage=PT-002');
  const section = leadPage.getByTestId('stage-evidence');
  await section.locator('details summary').click();
  const form = leadPage.getByTestId('stage-evidence-form');
  await form.locator('input[name="evidence_file"]').setInputFiles({
    name: 'activity-proof.png',
    mimeType: 'image/png',
    buffer: png(randomInt(150, 450), randomInt(150, 450)),
  });
  await form.locator('input[name="evidence_title"]').fill(EVIDENCE_TITLE);
  await form.locator('select[name="evidence_type"]').selectOption('signed_agreement');
  await form.locator('input[name="evidence_date"]').fill('2026-12-01');
  await form.locator('input[name="evidence_source"]').fill('MINAGRI');
  await chooseApprover(form, admin);
  await form.getByTestId('stage-evidence-send').click();
  await expect(leadPage.getByTestId('stage-evidence-sent')).toBeVisible();

  const [submission] = await query<{ id: string }>(
    `select s.submission_id::text as id from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.status = 'proposed' order by s.created_at desc limit 1`,
    [lead],
  );
  expect(submission).toBeTruthy();

  const adminPage = await (await browser.newContext()).newPage();
  await signInAdmin(adminPage, admin);
  await adminPage.goto(`/approvals/${submission!.id}`);
  await adminPage.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(adminPage.getByTestId('done')).toContainText('Approved');

  const [evidence] = await query<{ id: string }>('select evidence_id as id from evidence_items where title = $1', [EVIDENCE_TITLE]);
  expect(evidence).toBeTruthy();
  const evidenceId = evidence!.id;

  // Open the evidence file (download mode) so a file_open event is recorded.
  const openRes = await adminPage.request.get(`/evidence/${encodeURIComponent(evidenceId)}`);
  expect(openRes.status()).toBe(200);

  // Reach Activity from the Admin hub and inspect the Files and exports tab.
  await adminPage.goto('/admin');
  await adminPage.locator('#main').getByRole('link', { name: 'Activity', exact: true }).click();
  await expect(adminPage).toHaveURL(/\/admin\/activity/);
  await expect(adminPage.getByRole('heading', { name: 'Activity' })).toBeVisible();

  await adminPage.locator('.tabs').getByRole('link', { name: /Files and exports/ }).click();
  await expect(adminPage).toHaveURL(/tab=files/);
  const filesTable = adminPage.getByTestId('activity-files');
  const openRow = filesTable.locator('tr[data-event-type="file_open"]', { hasText: evidenceId }).first();
  await expect(openRow).toBeVisible();

  // Export the activity CSV and verify UTF-8 BOM + headers, then confirm the export itself is logged.
  const csvHref = await adminPage.getByTestId('export-csv').getAttribute('href');
  expect(csvHref).toContain('/admin/activity.csv');
  const csvRes = await adminPage.request.get(csvHref!);
  expect(csvRes.status()).toBe(200);
  expect(csvRes.headers()['content-type']).toContain('text/csv');
  const csvBytes = await csvRes.body();
  // UTF-8 BOM (EF BB BF) so Excel opens French accents properly.
  expect(csvBytes[0]).toBe(0xef);
  expect(csvBytes[1]).toBe(0xbb);
  expect(csvBytes[2]).toBe(0xbf);
  expect(csvBytes.toString('utf8')).toContain(evidenceId);

  await adminPage.reload();
  const exportRow = adminPage.getByTestId('activity-files').locator('tr[data-event-type="export"]').first();
  await expect(exportRow).toBeVisible();
  await expect(exportRow).toContainText('Exported the activity list');

  // Verify the link from a user's admin page pre-filters /admin/activity by person.
  const [adminRow] = await query<{ user_id: string }>('select user_id from app_users where email = $1', [admin]);
  await adminPage.goto(`/admin/users/${adminRow!.user_id}`);
  await adminPage.getByTestId('see-all-activity').click();
  await expect(adminPage).toHaveURL(new RegExp(`/admin/activity\\?person=${adminRow!.user_id}`));
});

test('a contributor gets 403 and the not-allowed notice on Activity and its CSV export', async ({ browser }) => {
  const contributor = await createAccount('actcontrib', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  const page = await (await browser.newContext()).newPage();
  await signIn(page, contributor);

  const pageRes = await page.goto('/admin/activity');
  expect(pageRes?.status()).toBe(403);
  await expect(page.getByTestId('not-allowed')).toContainText('This page is for programme administrators.');

  const csvRes = await page.request.get('/admin/activity.csv');
  expect(csvRes.status()).toBe(403);
});

test('Activity renders in French with DRC terms and never scrolls sideways at 320 px', async ({ browser }) => {
  const admin = await createAccount('actfr', { role: 'programme_admin' });
  const page = await (await browser.newContext()).newPage();
  await signInAdmin(page, admin);

  await page.request.post('/api/lang', { form: { lang: 'fr', return_to: '/admin/activity' } });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/admin/activity');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('heading', { name: "Journal d'activité" })).toBeVisible();
  const tabs = page.locator('.tabs');
  await expect(tabs.getByRole('link', { name: /Modifications/ })).toBeVisible();
  await expect(tabs.getByRole('link', { name: /Connexions/ })).toBeVisible();
  await expect(tabs.getByRole('link', { name: /Fichiers et exports/ })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
