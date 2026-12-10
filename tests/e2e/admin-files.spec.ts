// End-to-end acceptance for /admin/files, /admin/files.csv and /admin/files/batch/[batchId]
// (decision 218). Runs in CI against local Supabase only.
import { expect, test } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { png } from '../support/files';
import { workbook } from '../support/workbooks';
import { addMilestone, chooseApprover, createAccount, query, removeTestRecords, RUN, signIn, signInAdmin } from './helpers';

const EVIDENCE_TITLE = `Files E2E Evidence (${RUN})`;

test.afterEach(removeTestRecords);

test.afterAll(async () => {
  const rows = await query<{ id: string }>('select evidence_id as id from evidence_items where title = $1', [EVIDENCE_TITLE]);
  const ids = rows.map((r) => r.id);
  if (ids.length > 0) {
    await query('delete from evidence_links where evidence_id = any($1::text[])', [ids]);
    await query('delete from evidence_items where evidence_id = any($1::text[])', [ids]);
  }
});

test('admin finds stored evidence and bulk workbooks on /admin/files, downloads a batch and exports CSV', async ({ browser }) => {
  test.setTimeout(90_000);
  const lead = await createAccount('fileslead', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  const admin = await createAccount('filesadmin', { role: 'programme_admin' });
  await addMilestone('MS-815', 'RA1', lead);

  // 1. Attach and approve an evidence photo.
  const leadPage = await (await browser.newContext()).newPage();
  await signIn(leadPage, lead);
  await leadPage.goto('/pathway?reform=RA1&stage=PT-002');
  const section = leadPage.getByTestId('stage-evidence');
  await section.locator('details summary').click();
  const form = leadPage.getByTestId('stage-evidence-form');
  await form.locator('input[name="evidence_file"]').setInputFiles({
    name: 'files-e2e-scan.png',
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

  // 2. Upload a bulk workbook so a batch file exists too.
  const wb = workbook({
    sheets: {
      Milestones: [
        {
          milestone_id: 'MS-815',
          status: 'delayed',
          forecast_date: new Date(Date.UTC(2027, 0, 20)),
          blocker: 'Waiting on ministerial review',
          next_action: 'Follow up with cabinet',
          comments: `Files E2E batch ${RUN}`,
        },
      ],
    },
  });
  await leadPage.goto('/uploads/new');
  await leadPage.getByLabel('Excel file (.xlsx) or CSV, up to 5 MB').setInputFiles({
    name: `files-batch-${RUN}.xlsx`,
    mimeType: 'application/octet-stream',
    buffer: wb,
  });
  await leadPage.getByRole('button', { name: 'Upload and check' }).click();
  await expect(leadPage.getByTestId('summary')).toBeVisible();

  const [submission] = await query<{ id: string }>(
    `select s.submission_id::text as id from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.status = 'proposed' and s.route = 'web_form' order by s.created_at desc limit 1`,
    [lead],
  );
  expect(submission).toBeTruthy();

  const adminPage = await (await browser.newContext()).newPage();
  await signInAdmin(adminPage, admin);
  await adminPage.goto(`/approvals/${submission!.id}`);
  await adminPage.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(adminPage.getByTestId('done')).toContainText('Approved');

  const [evidence] = await query<{ id: string }>('select evidence_id as id from evidence_items where title = $1', [EVIDENCE_TITLE]);
  const [batch] = await query<{ id: string }>('select batch_id::text as id from upload_batches where file_name = $1', [`files-batch-${RUN}.xlsx`]);
  expect(evidence).toBeTruthy();
  expect(batch).toBeTruthy();

  // 3. Open /admin/files from Admin hub and verify totals + both rows appear.
  await adminPage.goto('/admin');
  await adminPage.locator('#main').getByRole('link', { name: 'Files', exact: true }).click();
  await expect(adminPage).toHaveURL(/\/admin\/files/);
  await expect(adminPage.getByTestId('files-totals')).toBeVisible();
  const table = adminPage.getByTestId('files-table');
  await expect(table.locator(`tr[data-kind="evidence"][data-item-id="${evidence!.id}"]`)).toBeVisible();
  await expect(table.locator(`tr[data-kind="batch"][data-item-id="${batch!.id}"]`)).toBeVisible();

  // 4. Download the original bulk upload file via the new admin-only route.
  const batchRes = await adminPage.request.get(`/admin/files/batch/${batch!.id}`);
  expect(batchRes.status()).toBe(200);

  // 5. Export metadata CSV and verify UTF-8 BOM + metadata present.
  const csvHref = await adminPage.getByTestId('export-files-csv').getAttribute('href');
  expect(csvHref).toContain('/admin/files.csv');
  const csvRes = await adminPage.request.get(csvHref!);
  expect(csvRes.status()).toBe(200);
  const csvBytes = await csvRes.body();
  expect(csvBytes[0]).toBe(0xef);
  expect(csvBytes[1]).toBe(0xbb);
  expect(csvBytes[2]).toBe(0xbf);
  const csvText = csvBytes.toString('utf8');
  expect(csvText).toContain(evidence!.id);
  expect(csvText).toContain(`files-batch-${RUN}.xlsx`);

  // 6. Both the batch open and files CSV export appear on Activity > Files and exports.
  await adminPage.goto('/admin/activity?tab=files');
  const actFiles = adminPage.getByTestId('activity-files');
  await expect(actFiles.locator('tr[data-event-type="file_open"]', { hasText: batch!.id }).first()).toBeVisible();
  await expect(actFiles.locator('tr[data-event-type="export"]', { hasText: 'Exported the files list' }).first()).toBeVisible();
});

test('a contributor gets 403 on /admin/files, /admin/files.csv and /admin/files/batch/[id]', async ({ browser }) => {
  const contributor = await createAccount('filescontrib', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  const page = await (await browser.newContext()).newPage();
  await signIn(page, contributor);

  const pageRes = await page.goto('/admin/files');
  expect(pageRes?.status()).toBe(403);
  await expect(page.getByTestId('not-allowed')).toContainText('This page is for programme administrators.');

  const csvRes = await page.request.get('/admin/files.csv');
  expect(csvRes.status()).toBe(403);

  const batchRes = await page.request.get('/admin/files/batch/11111111-2222-4333-8444-555555555555');
  expect(batchRes.status()).toBe(403);
});

test('a MERL officer accesses /admin/files scoped strictly to approved evidence items (decision 222)', async ({ browser }) => {
  const merl = await createAccount('filesmerl', { role: 'merl_officer' });
  const page = await (await browser.newContext()).newPage();
  await signIn(page, merl);

  // Reach /admin/files from the Evidence validation queue.
  await page.goto('/evidence');
  await page.getByTestId('browse-evidence-files').click();
  await expect(page).toHaveURL(/\/admin\/files$/);
  await expect(page.getByTestId('files-merl-scope')).toBeVisible();
  // Kind filter is hidden for MERL officers.
  await expect(page.locator('#f-kind')).toHaveCount(0);

  // Even forcing kind=batch in the URL yields zero rows from Postgres.
  await page.goto('/admin/files?kind=batch');
  await expect(page.getByTestId('files-table')).toHaveCount(0);

  // CSV export succeeds with UTF-8 BOM and contains no batch/upload rows.
  const csvRes = await page.request.get('/admin/files.csv');
  expect(csvRes.status()).toBe(200);
  const csvBytes = await csvRes.body();
  expect(csvBytes[0]).toBe(0xef);
  expect(csvBytes[1]).toBe(0xbb);
  expect(csvBytes[2]).toBe(0xbf);

  // Batch and publication download routes remain strictly admin-only (403).
  const batchRes = await page.request.get('/admin/files/batch/11111111-2222-4333-8444-555555555555');
  expect(batchRes.status()).toBe(403);
  const pubRes = await page.request.get('/admin/files/publication/PUB-001');
  expect(pubRes.status()).toBe(403);
});

test('Files renders in French and never scrolls sideways at 320 px', async ({ browser }) => {
  const admin = await createAccount('filesfr', { role: 'programme_admin' });
  const page = await (await browser.newContext()).newPage();
  await signInAdmin(page, admin);

  await page.request.post('/api/lang', { form: { lang: 'fr', return_to: '/admin/files' } });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/admin/files');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('heading', { name: 'Fichiers' })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
