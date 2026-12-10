// The restyle to docs/08 (decisions 69 to 71): the sidebar shell, My items' stat row and side
// panel, search with Ctrl/Cmd + K, Esc to close, and the phone menu. Milestones of this file's
// own: MS-845 and MS-846 (RA3). Search looks for records of the seed: MS-002, RK-001, DC-001.
import { expect, test } from '@playwright/test';
import { addMilestone, createAccount, removeTestRecords, signIn, signInAdmin, signInFullScreen } from './helpers';

test.afterEach(removeTestRecords);

test('My items: stat cards filter the table; a row opens the side panel; Esc closes it', async ({ page }) => {
  const owner = await createAccount('shellowner', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] });
  await addMilestone('MS-845', 'RA3', owner, { status: 'on_track', planned_date: '2026-08-01' });
  await addMilestone('MS-846', 'RA3', owner, { status: 'on_track', planned_date: '2027-06-30', next_action: 'Share the draft framework', last_confirmed_at: new Date() });
  await signIn(page, owner);
  await page.goto('/my-items');
  await expect(page.getByTestId('items').locator('tbody tr')).toHaveCount(2);
  await expect(page.getByTestId('stat-overdue')).toContainText('1');

  await page.getByTestId('stat-overdue').click();
  await expect(page).toHaveURL(/show=overdue/);
  await expect(page.getByTestId('items').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('items')).toContainText('MS-845');

  await page.getByTestId('items').getByRole('link').first().click();
  await expect(page).toHaveURL(/open=milestone%2FMS-845|open=milestone\/MS-845/);
  const panel = page.getByTestId('side-panel');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('days overdue');
  // Decision 92: the panel is a modal dialog; focus starts on its title and Tab stays inside it.
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(panel.locator('#panel-title')).toBeFocused();
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab');
    expect(await panel.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await panel.locator('#panel-title').focus(); // Esc does not close the panel while you type in a field.
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/show=overdue/);

  // "Nothing changed" straight from the panel sends a confirmation for approval.
  await page.goto('/my-items?open=milestone/MS-846');
  await page.getByTestId('side-panel').getByRole('button', { name: 'Nothing changed' }).click();
  await expect(page.getByTestId('sent')).toBeVisible();
});

// Decision 140: a page of My items is 20 rows, so it fits the 150 KB budget on a slow line; the
// pager says how many pages there are. Milestones of this test's own: MS-700 to MS-720.
test('My items shows 20 items a page, the most urgent first, and says how many pages there are', async ({ page }) => {
  const owner = await createAccount('pagerowner', { role: 'contributor', scope: [{ reformId: 'RA2', canApprove: false }] });
  // 21 items: one overdue, the rest due on later and later days.
  const day = (n: number) => new Date(Date.UTC(2027, 2, 1) + n * 86_400_000).toISOString().slice(0, 10);
  await addMilestone('MS-700', 'RA2', owner, { planned_date: '2026-09-15', status: 'delayed' });
  for (let i = 1; i <= 20; i += 1) await addMilestone(`MS-${700 + i}`, 'RA2', owner, { planned_date: day(i), last_confirmed_at: new Date() });
  await signIn(page, owner);
  await page.goto('/my-items');
  const rows = page.getByTestId('items').locator('tbody tr');
  await expect(rows).toHaveCount(20);
  await expect(rows.first()).toContainText('MS-700');
  await expect(page.getByTestId('items')).not.toContainText('MS-720');
  await expect(page.getByTestId('page-of')).toHaveText('Page 1 of 2');
  await expect(page.getByRole('link', { name: 'Previous page' })).toHaveCount(0);

  await page.getByRole('link', { name: 'Next page' }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('MS-720');
  await expect(page.getByTestId('page-of')).toHaveText('Page 2 of 2');
  await expect(page.getByRole('link', { name: 'Next page' })).toHaveCount(0);

  // A stat filter has its own page count: one overdue item is one page, with no pager.
  await page.goto('/my-items?show=overdue');
  await expect(rows).toHaveCount(1);
  await expect(page.getByTestId('page-of')).toHaveCount(0);

  await page.goto('/my-items');
  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByTestId('page-of')).toHaveText('Page 1 sur 2');
});

test('search finds items and risks by ID or name; Ctrl/Cmd + K goes to it', async ({ page }) => {
  await signIn(page, await createAccount('searcher', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  await expect(page.getByLabel('Search', { exact: true })).toBeFocused();
  await page.keyboard.type('MS-002');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/search\?q=MS-002/);
  await expect(page.locator('[data-hit="MS-002"]')).toBeVisible();
  await page.goto('/search?q=RK-001');
  await expect(page.locator('[data-hit="RK-001"]')).toContainText('Risk');
  await page.locator('[data-hit="RK-001"]').getByRole('link').click();
  await expect(page.getByTestId('side-panel')).toContainText('RK-001');
  for (const id of ['DC-001', 'O1.1']) {
    await page.goto(`/search?q=${id}`);
    await page.locator(`[data-hit="${id}"]`).getByRole('link').click();
    await expect(page.getByTestId('side-panel')).toContainText(id);
  }
  await page.goto('/search?q=zzznothing');
  await expect(page.getByTestId('empty-state')).toContainText('Nothing matches');
});

test('counterparts find only their reform in search, including its risks, and not other reforms', async ({ page }) => {
  await signIn(page, await createAccount('cpsearch', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/search?q=MS-');
  const ids = await page.locator('[data-hit]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-hit')));
  expect(ids.length).toBeGreaterThan(0);
  // Decision 149 (migration 0038): counterparts see risks of their own reform (RA1: RK-001) and not others (RA2: RK-003).
  await page.goto('/search?q=RK-001');
  await expect(page.locator('[data-hit="RK-001"]')).toBeVisible();
  await page.goto('/search?q=RK-003');
  await expect(page.getByTestId('empty-state')).toBeVisible();
});

test('on a phone the menu opens from the top bar, with My items one tap away', async ({ browser }) => {
  const email = await createAccount('phonemenu', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] });
  const desktop = await (await browser.newContext()).newPage();
  await signIn(desktop, email);
  const phone = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await phone.context().addCookies(await desktop.context().cookies());
  await phone.goto('/executive');
  await expect(phone.getByTestId('nav-views')).toBeHidden();
  await expect(phone.getByRole('navigation', { name: 'Quick links' }).getByRole('link', { name: 'My items' })).toBeVisible();
  await phone.getByRole('link', { name: 'Open the menu' }).click();
  await expect(phone.getByTestId('nav-views').getByRole('link', { name: 'Pathway' })).toBeVisible();
  await phone.getByRole('link', { name: 'Close the menu' }).click();
  await expect(phone.getByTestId('nav-views')).toBeHidden();
});

// Decision 161: every sign-in opens the dashboard full screen. The button that shows the menu
// glows until it is used, stops while the menu is shown, and glows again once it is hidden.
test('sign-in opens full screen; the menu button glows until it is used, and again once the menu is hidden', async ({ page }) => {
  await signInFullScreen(page, await createAccount('fullscreen', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.getByTestId('nav-views')).toBeHidden();
  const show = page.getByRole('button', { name: 'Show navigation' });
  await expect(show).toHaveAttribute('aria-expanded', 'false');
  // The tests run with reduced motion: a steady ring instead of the pulse.
  await expect(show).not.toHaveCSS('box-shadow', 'none');
  await expect(show).toHaveCSS('animation-name', 'none');

  await show.click();
  await expect(page.getByTestId('nav-views')).toBeVisible();
  const hide = page.getByRole('button', { name: 'Hide navigation' });
  await expect(hide).toHaveCSS('box-shadow', 'none');
  // The choice holds from page to page until the next sign-in.
  await page.goto('/risks');
  await expect(page.getByTestId('nav-views')).toBeVisible();
  await page.getByRole('button', { name: 'Hide navigation' }).click();
  await expect(page.getByTestId('nav-views')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Show navigation' })).not.toHaveCSS('box-shadow', 'none');
});

test.describe('with motion on', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('the menu button pulses while the menu is hidden, and stops when it is shown', async ({ page }) => {
    await signInFullScreen(page, await createAccount('pulse', { role: 'viewer_internal' }));
    await page.goto('/executive');
    const toggle = page.locator('[data-sidebar-toggle]');
    await expect(toggle).toHaveCSS('animation-name', /menu-glow/);
    await expect(toggle).toHaveCSS('animation-iteration-count', 'infinite');
    await toggle.click();
    await expect(toggle).toHaveCSS('animation-name', 'none');
    await toggle.click();
    await expect(toggle).toHaveCSS('animation-name', /menu-glow/);
  });
});

// Without JavaScript the button is a form: the server shows or hides the menu (decision 161).
test('without JavaScript the menu button still shows and hides the menu', async ({ browser, page }) => {
  await signInFullScreen(page, await createAccount('noscriptmenu', { role: 'viewer_internal' }));
  const plain = await browser.newContext({ javaScriptEnabled: false });
  await plain.addCookies(await page.context().cookies());
  const noScript = await plain.newPage();
  await noScript.goto('/risks');
  await expect(noScript.getByTestId('nav-views')).toBeHidden();
  await noScript.getByRole('button', { name: 'Show navigation' }).click();
  await expect(noScript).toHaveURL(/\/risks$/);
  await expect(noScript.getByTestId('nav-views')).toBeVisible();
  await noScript.getByRole('button', { name: 'Hide navigation' }).click();
  await expect(noScript.getByTestId('nav-views')).toBeHidden();
  await plain.close();
});

test('tablet and desktop pages always show the horizontal top pill bar and respect role visibility', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await signInFullScreen(page, await createAccount('topnavstaff', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] }));
  await page.goto('/executive');
  const topNav = page.getByTestId('top-nav');
  await expect(topNav).toBeVisible();
  await expect(topNav.getByRole('link', { name: 'Executive' })).toHaveAttribute('aria-current', 'page');
  await expect(topNav.getByRole('link', { name: 'Portfolio' })).toBeVisible();
  await expect(topNav.getByRole('link', { name: 'MERL' })).toBeVisible();
  await expect(topNav.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Opening the sidebar keeps the horizontal pill bar visible cleanly underneath.
  await page.getByRole('button', { name: 'Show navigation' }).click();
  await expect(page.getByTestId('nav-views')).toBeVisible();
  await expect(topNav).toBeVisible();
  await page.getByRole('button', { name: 'Hide navigation' }).click();
  await expect(topNav).toBeVisible();

  // Wide full-screen desktop also keeps zero horizontal overflow.
  await page.setViewportSize({ width: 1366, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  // Clicking a pill navigates directly and moves the active capsule.
  await topNav.getByRole('link', { name: 'Pathway' }).click();
  await expect(page).toHaveURL(/\/pathway$/);
  await expect(page.getByTestId('top-nav').getByRole('link', { name: 'Pathway' })).toHaveAttribute('aria-current', 'page');

  // Counterparts never see programme-only views in the top pill bar.
  await page.context().clearCookies();
  await signInFullScreen(page, await createAccount('topnavcp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/executive');
  await expect(topNav).toBeVisible();
  await expect(topNav.getByRole('link', { name: 'Pathway' })).toBeVisible();
  await expect(topNav.getByRole('link', { name: 'Portfolio' })).toHaveCount(0);
  await expect(topNav.getByRole('link', { name: 'MERL' })).toHaveCount(0);
  await expect(topNav.getByRole('link', { name: 'Admin' })).toHaveCount(0);

  // Administrators see Admin in the top pill bar and Activity + Files in the sidebar Admin group.
  await page.context().clearCookies();
  await page.setViewportSize({ width: 1024, height: 800 });
  await signInAdmin(page, await createAccount('topnavadmin', { role: 'programme_admin' }));
  await page.goto('/executive');
  await page.getByRole('button', { name: 'Hide navigation' }).click();
  await expect(topNav.getByRole('link', { name: 'Admin' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1380, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await topNav.getByRole('link', { name: 'Admin' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId('top-nav').getByRole('link', { name: 'Admin' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: 'Show navigation' }).click();
  const navAdmin = page.getByTestId('nav-admin');
  await expect(navAdmin.getByRole('link', { name: 'Activity' })).toBeVisible();
  await expect(navAdmin.getByRole('link', { name: 'Activity' })).toHaveAttribute('href', '/admin/activity');
  await expect(navAdmin.getByRole('link', { name: 'Files' })).toBeVisible();
  await expect(navAdmin.getByRole('link', { name: 'Files' })).toHaveAttribute('href', '/admin/files');
});
