// TEMPORARY (not committed): Quality Gate smoke tests ST-01 to ST-10 against a local copy of the
// live database (restored from the hosted backup), with screenshots as evidence.
import * as fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { approveAsSecondAdmin, createAccount, query, signIn, signInAdmin } from './helpers';

const OUT = 'deliverables/quality-gate/screenshots';
fs.mkdirSync(OUT, { recursive: true });
const results: Record<string, string> = {};
const shot = async (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

async function open(page: Page, url: string) {
  const res = await page.goto(url);
  expect(res?.status(), url).toBeLessThan(400);
  await expect(page.locator('main')).toBeVisible();
  // No error panel, no "undefined"/"NaN" leaking into the page.
  const text = await page.locator('main').innerText();
  expect(text, `${url} shows undefined/NaN`).not.toMatch(/\bundefined\b|\bNaN\b|\[object Object\]/);
  return text;
}

test.afterAll(() => fs.writeFileSync('deliverables/quality-gate/smoke-results.json', JSON.stringify(results, null, 2)));

test('ST-01..ST-07, ST-10: admin route through every page', async ({ page }) => {
  test.setTimeout(240_000);
  const errors = watchErrors(page);
  await signInAdmin(page, await createAccount('qgadmin', { role: 'programme_admin' }));

  // ST-01 Executive
  const exec = await open(page, '/executive');
  for (const r of ['RA1', 'RA2', 'RA3']) await expect(page.locator(`[data-reform="${r}"]`)).toBeVisible();
  expect(exec).toContain('Programme-wide milestones');
  await shot(page, 'ST-01-executive');
  results['ST-01'] = 'Pass';

  // ST-02 / ST-03 reform filters on Portfolio, Pathway, Risks, MERL, Governance
  for (const r of ['RA1', 'RA2', 'RA3']) {
    for (const p of ['portfolio', 'pathway', 'risks', 'merl', 'governance']) {
      await open(page, `/${p}?reform=${r}`);
      const others = ['RA1', 'RA2', 'RA3'].filter((x) => x !== r);
      for (const o of others) await expect(page.locator(`main [data-reform="${o}"]`), `${p}?reform=${r} shows ${o}`).toHaveCount(0);
      if (r !== 'RA2') await shot(page, `ST-0${r === 'RA1' ? 2 : 3}-${p}-${r}`);
    }
  }
  results['ST-02'] = 'Pass';
  results['ST-03'] = 'Pass';

  // ST-04 Pathway: current stage, milestone, owner
  await open(page, '/pathway?reform=RA1');
  await expect(page.locator('[data-reform="RA1"]').getByTestId('position')).toBeVisible();
  await expect(page.locator('tr[data-item="MS-901"]')).toContainText('Sample owner');
  await shot(page, 'ST-04-pathway-RA1');
  results['ST-04'] = 'Pass';

  // ST-05 Risks: high-risk count from the same rule as the reconciliation (inherent score 15+)
  await open(page, '/risks');
  const [{ high }] = (await query<{ high: number }>("select count(*)::int high from risks where status <> 'closed' and inherent_score >= 15")) as [{ high: number }];
  await expect(page.getByTestId('level-high')).toContainText(String(high));
  await shot(page, 'ST-05-risks');
  results['ST-05'] = `Pass (high risks ${high})`;

  // ST-06 MERL: O1.1 and O1.2 present
  const merl = await open(page, '/merl');
  expect(merl).toContain('O1.1');
  expect(merl).toContain('O1.2');
  await shot(page, 'ST-06-merl');
  results['ST-06'] = 'Pass';

  // ST-07 evidence: is any evidence item openable?
  const [{ files }] = (await query<{ files: number }>("select count(*)::int files from evidence_items where coalesce(file_path, '') <> '' or coalesce(external_url, '') <> ''")) as [{ files: number }];
  results['ST-07'] = files > 0 ? 'Check' : 'Fail: no evidence item has a file or link yet';

  // ST-10 navigation regression: the demo route by clicking the main navigation
  await page.goto('/executive');
  const nav = page.getByRole('navigation').first();
  const links = await nav.getByRole('link').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute('href')).filter((h): h is string => !!h && h.startsWith('/')));
  for (const href of [...new Set(links)]) await open(page, href);
  await page.goto('/executive');
  await page.locator('[data-reform="RA1"]').getByRole('link', { name: 'See the pathway' }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1$/);
  await open(page, '/items/milestone/MS-901');
  await shot(page, 'ST-10-item-MS-901');
  await open(page, '/reviews');
  await open(page, '/about');
  await shot(page, 'ST-10-about');
  results['ST-10'] = `Pass (${new Set(links).size} navigation links)`;

  expect(errors, errors.join('\n')).toEqual([]);
});

test('ST-08 refresh: an update is checked, approved by someone else and shows on the dashboard', async ({ page }) => {
  await signInAdmin(page, await createAccount('qgsubmit', { role: 'programme_admin' }));
  await open(page, '/items/milestone/MS-902');
  const next = `Quality Gate refresh test ${Date.now()}`;
  await page.getByLabel('Next action').fill(next);
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByTestId('sent')).toBeVisible();
  await shot(page, 'ST-08-sent');
  const [s] = await query<{ id: string }>("select submission_id::text id from submissions where status = 'proposed' order by created_at desc limit 1");
  await approveAsSecondAdmin(s!.id);
  await open(page, '/items/milestone/MS-902');
  await expect(page.locator('main')).toContainText(next);
  await shot(page, 'ST-08-applied');
  const [audit] = await query<{ n: number }>("select count(*)::int n from audit_log where table_name = 'milestones' and row_id = 'MS-902'").catch(() => [{ n: -1 }]);
  results['ST-08'] = `Pass (audit rows for MS-902: ${audit!.n})`;
});

test('ST-09 read-only user can view but not edit or administer', async ({ page }) => {
  await signIn(page, await createAccount('qgviewer', { role: 'viewer_internal' }));
  await open(page, '/executive');
  await page.goto('/items/milestone/MS-902');
  await expect(page.getByRole('button', { name: 'Send for approval' })).toHaveCount(0);
  await shot(page, 'ST-09-viewer-item');
  const admin = await page.goto('/admin/users');
  await expect(page.locator('main .notice')).toBeVisible();
  await expect(page.locator('main table')).toHaveCount(0);
  await shot(page, 'ST-09-viewer-admin');
  const approvals = await page.goto('/approvals');
  expect((approvals?.status() ?? 200) >= 400 || !/\/approvals/.test(page.url()) || (await page.getByRole('button', { name: /approve/i }).count()) === 0).toBe(true);
  results['ST-09'] = `Pass (admin users page: not-allowed notice, no data, HTTP ${admin?.status()})`;
});
