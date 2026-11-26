// The executive report (decision 175): an internal viewer opens it from the menu and from
// Executive, prints it, downloads it as a file and as PowerPoint; a government counterpart cannot.
import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './helpers';

test('an internal viewer opens the executive report, prints it and downloads it', async ({ browser }) => {
  const viewer = await createAccount('xrviewer', { role: 'viewer_internal' });
  const page = await (await browser.newContext()).newPage();
  await signIn(page, viewer);
  await page.goto('/executive');
  await page.getByTestId('executive-report-link').click();
  await expect(page).toHaveURL(/\/reports\/executive$/);
  // The cover of the user guides (decision 171): running header, kicker, title with the date.
  await expect(page.locator('.pack-run')).toContainText('GGP Component 1');
  await expect(page.locator('.pack-kicker')).toHaveText('Executive report');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Executive report, ');
  for (const heading of ['1. Overview', '2. Each reform', '3. Requires management attention', '4. Milestones overdue and due in the next 30 days', '5. Key management actions']) {
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  }
  await expect(page.getByTestId('report-overall')).toContainText('milestones completed');
  await expect(page.locator('.xr-reform[data-reform="RA1"]')).toBeVisible();
  await expect(page.locator('a.btn-cta')).toHaveCount(3);

  const download = await page.request.get('/reports/executive/download');
  expect(download.status()).toBe(200);
  expect(download.headers()['content-disposition']).toMatch(/attachment; filename="component1-executive-report-\d{4}-\d{2}-\d{2}-en\.html"/);
  const file = await download.text();
  expect(file.startsWith('<!doctype html>')).toBe(true);
  expect(file).not.toContain('<script');

  const pptx = await page.request.get('/reports/executive/pptx');
  expect(pptx.status()).toBe(200);
  expect(pptx.headers()['content-type']).toBe('application/vnd.openxmlformats-officedocument.presentationml.presentation');
  expect(pptx.headers()['content-disposition']).toMatch(/filename="component1-executive-report-\d{4}-\d{2}-\d{2}-en\.pptx"/);
  expect((await pptx.body()).subarray(0, 2).toString()).toBe('PK');

  await page.goto('/reports/executive/print');
  await expect(page.getByText('To save as PDF, choose Print, then Save as PDF.')).toBeVisible();

  // In French, from the menu entry.
  await page.goto('/reports/executive');
  await page.getByRole('button', { name: 'FR' }).click();
  await expect(page.getByRole('heading', { name: "1. Vue d'ensemble" })).toBeVisible();

  const counterpart = await createAccount('xrcp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] });
  const cpPage = await (await browser.newContext()).newPage();
  await signIn(cpPage, counterpart);
  await cpPage.goto('/executive');
  await expect(cpPage.getByTestId('executive-report-link')).toHaveCount(0);
  await cpPage.goto('/reports/executive');
  await expect(cpPage.getByTestId('report-not-allowed')).toBeVisible();
  for (const path of ['/reports/executive/print', '/reports/executive/download', '/reports/executive/pptx']) expect((await cpPage.request.get(path)).status()).toBe(404);
});
