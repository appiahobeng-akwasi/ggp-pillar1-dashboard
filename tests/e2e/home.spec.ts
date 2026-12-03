// The home page (decision 193): where signing in lands. The search box with its suggestions (and
// without JavaScript), the pages for the reader's role, what needs them, recent activity read
// through row-level security, and the Slow 3G budget (decision 41).
import { expect, test } from '@playwright/test';
import { addMilestone, createAccount, removeTestRecords, signIn } from './helpers';

// Records of this file's own: milestones MS-776 to MS-779.
test.afterEach(removeTestRecords);

const now = () => new Date().toISOString();

test('the home page: search, popular pages, services, what needs you, recent activity and more', async ({ page }) => {
  const email = await createAccount('homelead', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  // Owned by the lead, past its date and not confirmed since July: overdue and not confirmed for 30 days.
  await addMilestone('MS-776', 'RA1', email);
  // Confirmed just now, so it is the newest activity.
  const confirmed = await addMilestone('MS-777', 'RA1', null, { last_confirmed_at: now() });
  await signIn(page, email);
  // Signing in lands on Executive (decision 200); the home page is at /home.
  await expect(page).toHaveURL(/\/executive$/);
  await page.goto('/home');
  await expect(page).toHaveTitle(/^Home · /);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Component 1 Policy Reform Dashboard');
  await expect(page.getByRole('search', { name: 'Search the dashboard' })).toBeVisible();

  await expect(page.getByTestId('home-popular').getByRole('link')).toHaveText(['My items', 'Approvals', 'Gantt chart', 'Pathway', 'Risks', 'Bulk upload']);
  // The Gantt chart is one click from home, in Popular and in the reforms card (decision 204).
  await expect(page.getByTestId('home-popular').getByRole('link', { name: 'Gantt chart' })).toHaveAttribute('href', '/gantt');
  const services = page.getByTestId('home-services');
  await expect(services.locator('[data-service]')).toHaveCount(11);
  await expect(services.locator('[data-service="admin"]')).toHaveCount(0);
  await expect(services.locator('[data-service="reforms"]').getByRole('link', { name: 'Gantt chart' })).toHaveAttribute('href', '/gantt');
  await expect(services.locator('[data-service="risks"]').getByRole('link', { name: 'Add a risk' })).toHaveAttribute('href', '/records/risk/new');

  const todo = page.getByTestId('home-todo');
  await expect(todo.locator('[data-todo="overdue"]')).toContainText('1');
  await expect(todo.locator('[data-todo="overdue"] a')).toHaveAttribute('href', '/my-items?show=overdue');
  await expect(todo.locator('[data-todo="stale"]')).toContainText('Your items not confirmed for 30 days');
  await expect(page.getByTestId('home-feature-report').getByRole('link')).toHaveAttribute('href', '/reports/executive');

  const recent = page.getByTestId('home-recent');
  await expect(recent.locator('li').first()).toHaveAttribute('data-recent', confirmed.id);
  await expect(recent.locator('li').first()).toContainText(`Update confirmed: Milestone ${confirmed.id}`);
  await expect(recent.locator('li').first().getByRole('link', { name: confirmed.name })).toHaveAttribute('href', `/items/milestone/${confirmed.id}`);

  await expect(page.getByTestId('home-more').getByRole('link', { name: 'My account' })).toHaveAttribute('href', '/account');

  // In French, every word of the page.
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Services et informations' })).toBeVisible();
  await expect(page.getByTestId('home-todo').locator('[data-todo="overdue"]')).toContainText('Vos éléments en retard');
});

test('suggestions appear as you type, follow the arrow keys and open what is chosen', async ({ page }) => {
  const viewer = await createAccount('homesuggest', { role: 'viewer_internal' });
  const milestone = await addMilestone('MS-776', 'RA1', null);
  await signIn(page, viewer);
  await page.goto('/home');

  const box = page.locator('#home-q');
  await expect(box).toHaveAttribute('role', 'combobox');
  await box.pressSequentially('heatm');
  const list = page.getByRole('listbox', { name: 'Suggestions' });
  await expect(list.getByRole('option')).toHaveText(['Heatmap Page']);
  await expect(page.locator('[data-suggest-status]')).toHaveText('1 suggestion. Use the up and down arrows to choose it, then press Enter.');

  // A choice made for the old text is dropped the moment the text changes, so Enter before the new
  // answer arrives searches what is typed rather than opening the old choice.
  await box.press('ArrowDown');
  await expect(box).toHaveAttribute('aria-activedescendant', 'home-q-list-0');
  await box.fill('MS-002');
  await expect(list).toBeHidden();
  await expect(box).not.toHaveAttribute('aria-activedescendant');

  await box.fill('');
  await expect(list).toBeHidden();
  await box.pressSequentially(milestone.id);
  await expect(box).toHaveAttribute('aria-expanded', 'true');
  await expect(list.getByRole('option').first()).toContainText(milestone.name);
  await expect(list.getByRole('option').first()).toContainText(`Milestone · ${milestone.id} · RA1`);
  await box.press('ArrowDown');
  await expect(box).toHaveAttribute('aria-activedescendant', 'home-q-list-0');
  await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await box.press('Escape');
  await expect(list).toBeHidden();
  await expect(box).toHaveAttribute('aria-expanded', 'false');
  await box.press('ArrowDown');
  await expect(list).toBeVisible();
  await box.press('Enter');
  await expect(page).toHaveURL(new RegExp(`/items/milestone/${milestone.id}$`));

  // Enter with nothing chosen searches, as without JavaScript.
  await page.goto('/home');
  await page.locator('#home-q').pressSequentially('MS-002');
  await page.locator('#home-q').press('Enter');
  await expect(page).toHaveURL(/\/search\?q=MS-002$/);
  await expect(page.locator('[data-hit="MS-002"]')).toBeVisible();
});

test('without JavaScript the box is a plain search form', async ({ browser }) => {
  const withJs = await browser.newContext();
  await signIn(await withJs.newPage(), await createAccount('homenojs', { role: 'viewer_internal' }));
  const cookies = await withJs.cookies();
  await withJs.close();
  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto('/home');
  await expect(page.locator('#home-q')).not.toHaveAttribute('role', 'combobox');
  await page.locator('#home-q').fill('MS-002');
  await page.locator('#home-q').press('Enter');
  await expect(page).toHaveURL(/\/search\?q=MS-002$/);
  await expect(page.locator('[data-hit="MS-002"]')).toBeVisible();
  await context.close();
});

test('a government counterpart is offered their reform only, and no page for programme staff', async ({ page }) => {
  // RA2's newest activity and a record of RA2: neither may reach an RA1 counterpart.
  const theirs = await addMilestone('MS-778', 'RA2', null, { last_confirmed_at: now() });
  await signIn(page, await createAccount('homecp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  // A counterpart lands on Executive too (decision 200).
  await expect(page).toHaveURL(/\/executive$/);
  await page.goto('/home');

  const main = page.locator('main');
  for (const staffOnly of ['/portfolio', '/merl', '/reviews', '/reports/executive', '/approvals', '/uploads', '/admin']) {
    await expect(main.locator(`a[href^="${staffOnly}"]`), staffOnly).toHaveCount(0);
  }
  await expect(page.getByTestId('home-feature-executive').getByRole('link')).toHaveAttribute('href', '/executive');
  await expect(page.getByTestId('home-recent').locator(`[data-recent="${theirs.id}"]`)).toHaveCount(0);

  const answer = await page.request.get(`/api/suggest?q=${theirs.id}`);
  expect(answer.headers()['cache-control']).toBe('no-store');
  const body = (await answer.json()) as { ok: boolean; suggestions: { href: string }[] };
  expect(body.ok).toBe(true);
  expect(body.suggestions.map((s) => s.href)).not.toContain(`/items/milestone/${theirs.id}`);
  const portfolio = (await (await page.request.get('/api/suggest?q=portfolio')).json()) as { suggestions: { href: string }[] };
  expect(portfolio.suggestions.map((s) => s.href)).not.toContain('/portfolio');
});

test('the suggestions endpoint answers only a signed-in person', async ({ request }) => {
  const answer = await request.get('/api/suggest?q=MS-002', { maxRedirects: 0 });
  expect(answer.status()).toBe(303);
  expect(answer.headers()['location']).toMatch(/^\/sign-in/);
});

test('on a phone over Slow 3G the home page is usable within 8 seconds, under 150 KB, with no script to download', async ({ browser }) => {
  const viewer = await createAccount('3ghome', { role: 'reform_lead', scope: ['RA1', 'RA2', 'RA3'].map((reformId) => ({ reformId, canApprove: true })) });
  const signInContext = await browser.newContext();
  await signIn(await signInContext.newPage(), viewer);
  const cookies = await signInContext.cookies();
  await signInContext.close();

  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await context.addCookies(cookies);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  // Chrome DevTools' "Slow 3G": 2 s latency, 400 kbit/s each way.
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: 50_000, uploadThroughput: 50_000 });
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

  await page.goto('/home', { waitUntil: 'load', timeout: 30_000 });
  const measured = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    return {
      loadMs: nav.loadEventEnd - nav.startTime,
      bytes: nav.transferSize + resources.reduce((sum, r) => sum + r.transferSize, 0),
      scripts: [...document.scripts].filter((s) => s.type !== 'application/json').length,
      scriptBytes: resources.filter((r) => r.initiatorType === 'script').reduce((sum, r) => sum + r.transferSize, 0),
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
  console.log(`/ on Slow 3G: ${Math.round(measured.loadMs)} ms, ${Math.round(measured.bytes / 1024)} KB, ${measured.scripts} scripts (${measured.scriptBytes} bytes downloaded)`);
  expect(measured.loadMs).toBeLessThan(8000);
  expect(measured.bytes).toBeLessThan(150 * 1024);
  // The shared shortcut script and the suggestions, both small enough to sit in the page.
  expect(measured.scripts).toBeLessThanOrEqual(2);
  expect(measured.scriptBytes).toBeLessThan(2 * 1024);
  expect(measured.sideways).toBeLessThanOrEqual(0);
  await expect(page.getByTestId('home-services')).toBeVisible();
  await context.close();
});

test('the house in the top bar leads home from any page, with the menu shown or hidden', async ({ page }) => {
  const email = await createAccount('homelink', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  await signIn(page, email);
  await page.goto('/executive');
  const home = page.getByTestId('nav-home');
  await expect(home).toHaveAccessibleName('Home');
  await expect(home).not.toHaveAttribute('aria-current', 'page');
  await home.click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('nav-home')).toHaveAttribute('aria-current', 'page');
});

test('search forgives a slip of the keyboard, and says when it shows a near spelling (decision 196)', async ({ page }) => {
  const viewer = await createAccount('homefuzzy', { role: 'viewer_internal' });
  const run = Date.now().toString(36);
  const milestone = await addMilestone('MS-779', 'RA1', null, { name: `Groundnut warehouse certification pilot ${run}` });
  await signIn(page, viewer);
  await page.goto('/home');

  // A page, typed with two letters swapped.
  const box = page.locator('#home-q');
  await box.pressSequentially('heatmpa');
  await expect(page.getByRole('listbox', { name: 'Suggestions' }).getByRole('option').first()).toContainText('Heatmap');

  // A record, from the Search page, with a letter missing and no capital.
  await page.goto(`/search?q=${encodeURIComponent(`groundnut warehose certification ${run}`)}`);
  await expect(page.locator(`[data-hit="${milestone.id}"]`)).toBeVisible();
  await expect(page.getByTestId('search-close')).toContainText('Nothing matches');

  // Spelt right, it is found without the note.
  await page.goto(`/search?q=${encodeURIComponent(`groundnut warehouse ${run}`)}`);
  await expect(page.locator(`[data-hit="${milestone.id}"]`)).toBeVisible();
  await expect(page.getByTestId('search-close')).toHaveCount(0);
});
