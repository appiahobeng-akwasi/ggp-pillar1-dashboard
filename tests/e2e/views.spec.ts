// Build step 10 acceptance: the Executive and Pathway views, the sample RA1 structure (spec 13.2
// when real data is missing), counterparts' limited view, and the Slow 3G budget (spec 13.3,
// decision 41).
import { expect, test } from '@playwright/test';
import { createAccount, createPerson, query, sampleData, signIn } from './helpers';

test('the Executive view: a row per reform, programme-wide milestones apart, data as of, the trend', async ({ page }) => {
  const viewer = await createAccount('exviewer', { role: 'viewer_internal' });
  await signIn(page, viewer);
  await expect(page).toHaveURL(/\/executive$/);
  for (const reform of ['RA1', 'RA2', 'RA3']) await expect(page.locator(`[data-reform="${reform}"]`)).toBeVisible();
  await expect(page.getByTestId('exec-tiles')).toContainText('Open high risks');
  await expect(page.getByTestId('attention')).toBeVisible();
  // The date in the header is when items were last confirmed; screen readers hear what it is.
  const asOf = page.getByTestId('as-of');
  await expect(asOf).toContainText('Latest confirmed update');
  await expect(page.getByRole('heading', { name: 'Programme-wide milestones' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Update quality score, by month' })).toBeVisible();
  // The Programme Director's list shows only while an escalation at level 3 or above is open
  // (decision 115), as a short table: ID, item, reform, owner and days late (decision 136).
  const [open] = await query<{ n: number }>('select count(*)::int as n from escalations where level >= 3 and resolved_at is null');
  if (open!.n === 0) await expect(page.getByTestId('escalations')).toHaveCount(0);
  // An overdue milestone of a reform goes in at level 4, so it sorts first whatever earlier tests
  // opened; a few more go in at level 3 so the list is longer than its first five rows. Only the
  // rows this test adds are removed afterwards.
  const [target] = await query<{ id: string; name: string; reform_id: string; days_overdue: number }>(
    `select f.object_id as id, f.name, f.reform_id, f.days_overdue::int
       from v_delivery_flags f
      where f.object_type = 'milestone' and f.days_overdue > 0 and f.reform_id is not null
        and not exists (select 1 from escalations e where e.object_type = 'milestone' and e.object_id = f.object_id and e.level = 4 and e.resolved_at is null)
      order by f.days_overdue desc, f.object_id limit 1`,
  );
  const added = await query<{ escalation_id: string }>(
    `insert into escalations (object_type, object_id, level, reason)
     select 'milestone', $1, 4, 'overdue_14'
     union all
     (select 'milestone', m.milestone_id, 3, 'overdue_14' from milestones m
       where m.status not in ('complete', 'cancelled') and m.milestone_id <> $1
         and not exists (select 1 from escalations e where e.object_type = 'milestone' and e.object_id = m.milestone_id and e.level = 3 and e.resolved_at is null)
       order by m.milestone_id limit 6)
     returning escalation_id`,
    [target!.id],
  );
  // The first row has no named owner, only the owner as the source recorded it (decision 137);
  // the second has a named person. Both milestones get their owners back afterwards.
  const [second] = await query<{ id: string }>(
    `select f.object_id as id from v_delivery_flags f join escalations e on e.object_type = f.object_type and e.object_id = f.object_id
      where f.object_type = 'milestone' and e.level = 3 and e.resolved_at is null and f.object_id <> $1
        and not exists (select 1 from escalations x where x.object_type = 'milestone' and x.object_id = f.object_id and x.level = 4 and x.resolved_at is null)
      order by f.days_overdue desc, f.object_id limit 1`,
    [target!.id],
  );
  const before = await query<{ milestone_id: string; owner_person_id: string | null; owner_text: string | null }>(
    'select milestone_id, owner_person_id::text, owner_text from milestones where milestone_id = any($1::text[])',
    [[target!.id, second!.id]],
  );
  const named = await createPerson('exowner');
  await query("update milestones set owner_person_id = null, owner_text = 'MINAGRI / TBI' where milestone_id = $1", [target!.id]);
  await query('update milestones set owner_person_id = $2::uuid where milestone_id = $1', [second!.id, named.personId]);
  try {
    await page.reload();
    const list = page.getByTestId('escalations');
    await expect(list.getByRole('heading', { name: "Programme Director's list" })).toBeVisible();
    await expect(list).toContainText('An item leaves the list once it is completed or given a new date.');
    const [now] = await query<{ n: number }>('select count(*)::int as n from escalations where level >= 3 and resolved_at is null');
    expect(now!.n).toBeGreaterThan(5);
    await expect(page.getByTestId('escalation-count')).toHaveText(`${now!.n} open`);
    // The first five show; the first is the one at the highest level, with what a reader needs to act.
    const rows = page.getByTestId('escalation-rows').locator('tbody tr');
    await expect(rows).toHaveCount(5);
    const first = rows.first();
    await expect(first.getByRole('link', { name: target!.id })).toHaveAttribute('href', `/items/milestone/${target!.id}`);
    await expect(first.locator('.esc-item')).toContainText(target!.name);
    await expect(first.locator('.esc-item')).toContainText('Level 4');
    await expect(first.locator('.esc-reform')).toHaveText(target!.reform_id);
    await expect(first.locator('.esc-owner')).toContainText('No owner');
    await expect(first.locator('.esc-owner .esc-recorded')).toHaveText('Recorded as: MINAGRI / TBI');
    // A named person is shown alone, without the recorded text.
    const namedRow = list.locator(`[data-escalation="${second!.id}"]`);
    await expect(namedRow.locator('.esc-owner')).toHaveText(named.name);
    await expect(namedRow.locator('.esc-recorded')).toHaveCount(0);
    await expect(first.locator('.esc-late')).toHaveText(`${target!.days_overdue} days`);
    // The rest sit behind "Show more".
    const more = page.getByTestId('escalation-more');
    await expect(more).toBeHidden();
    await list.getByText(`Show ${now!.n - 5} more`).click();
    await expect(more.locator('tbody tr')).toHaveCount(now!.n - 5);
    // Its columns line up under the first five rows.
    const lefts = (testId: string) => page.getByTestId(testId).locator('tbody tr').first().locator('td').evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().left)));
    expect(await lefts('escalation-more')).toEqual(await lefts('escalation-rows'));
    // The list follows the reform filter.
    const other = ['RA1', 'RA2', 'RA3'].find((reform) => reform !== target!.reform_id)!;
    await page.goto(`/executive?reform=${other}`);
    await expect(page.getByTestId('escalations').locator(`[data-escalation="${target!.id}"]`)).toHaveCount(0);
    for (const cell of await page.getByTestId('escalations').locator('td.esc-reform').allTextContents()) expect(cell).toBe(other);
    await page.goto('/executive');
  } finally {
    await query('delete from escalations where escalation_id = any($1::uuid[])', [added.map((row) => row.escalation_id)]);
    for (const row of before) await query('update milestones set owner_person_id = $2::uuid, owner_text = $3 where milestone_id = $1', [row.milestone_id, row.owner_person_id, row.owner_text]);
  }
  await page.locator('[data-reform="RA2"]').getByRole('link', { name: 'See the pathway' }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA2$/);
});

test('the Pathway view: the board, a stepper per reform, a stage in the side panel, and filters (decision 89)', async ({ page }) => {
  const viewer = await createAccount('pwviewer', { role: 'viewer_internal' });
  await signIn(page, viewer);
  await page.goto('/pathway?reform=RA1');
  // No all-reforms board (decision 103): the chosen reform's own stepper, nothing else.
  await expect(page.locator('[data-board-reform]')).toHaveCount(0);
  await expect(page.locator('[data-reform="RA1"] .stepper [data-stage]')).toHaveCount(8);
  await expect(page.locator('[data-reform="RA2"]')).toHaveCount(0);
  await expect(page.locator('[data-reform="programme"]')).toHaveCount(0);
  await expect(page.locator('[data-reform="RA1"]').getByTestId('position')).toHaveText(/^(Stages? [\d, and]+ of 8|All 8 stages complete|Not started)$/);
  // Every dot and step says in words which reform, which stage and its status.
  for (const link of await page.locator('[data-board-reform="RA1"] td[data-stage] a').all()) {
    await expect(link).toHaveAccessibleName(/^RA1, .+: (Complete|In progress|Not started|Blocked)/);
  }

  // A stage opens in the side panel and closes back to the same filters.
  await page.locator('[data-reform="RA1"] .stepper [data-stage]').nth(4).getByRole('link').click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1&stage=[\w-]+$/);
  const panel = page.getByTestId('side-panel');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(/^RA1: /);
  await expect(panel.getByTestId('stage-facts')).toContainText('Stage 5 of 8');
  await expect(panel.getByTestId('stage-status')).toHaveText(/^(Complete|In progress|Not started|Blocked)$/);
  await panel.getByRole('link', { name: 'Close' }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1$/);

  // An unknown stage says so instead of failing.
  await page.goto('/pathway?stage=PT-999');
  await expect(page.getByTestId('side-panel')).toContainText('That stage was not found.');

  // Programme-wide milestones are on Executive only (decision 103).
  await page.goto('/pathway');
  await expect(page.locator('[data-reform="programme"]')).toHaveCount(0);
  await expect(page.locator('section.reform[data-reform]')).toHaveCount(3);
  await page.getByRole('navigation', { name: 'Reform' }).getByRole('link', { name: 'RA3', exact: true }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA3$/);
  await page.getByLabel('Status', { exact: true }).selectOption('complete');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/reform=RA3/);
  await expect(page).toHaveURL(/status=complete/);
  const items = page.locator('[data-reform="RA3"] [data-item]');
  const count = await items.count();
  for (let i = 0; i < count; i++) await expect(items.nth(i).locator('.rag')).toHaveText('Blue');
});

test('the Pathway delivery table: overdue first, six rows or fewer all shown, in French too', async ({ page }) => {
  const viewer = await createAccount('pwtable', { role: 'viewer_internal' });
  await signIn(page, viewer);
  await page.goto('/pathway');
  // RA1 has six milestones: a table never folds one row away, so all six show and there is no
  // "Show more" (the folding rule itself is in tests/unit/pathway.test.ts).
  const programme = page.locator('[data-reform="RA1"]');
  const rows = programme.locator('[data-item]');
  await expect(rows).toHaveCount(6);
  await expect(programme.locator('details.dt-more')).toHaveCount(0);

  // Overdue rows come first, the most overdue at the top.
  const late = await rows.evaluateAll((all) => all.map((r) => Number(/\d+/.exec(r.querySelector('.dt-late')?.textContent ?? '')?.[0] ?? 0)));
  const firstOnTime = late.indexOf(0);
  const overdue = firstOnTime === -1 ? late : late.slice(0, firstOnTime);
  expect(overdue).toEqual([...overdue].sort((a, b) => b - a));
  if (firstOnTime !== -1) expect(late.slice(firstOnTime).every((d) => d === 0)).toBe(true);

  // The side panel in French, from a step of RA2's stepper.
  // (The open panel covers the header, so switch language first.)
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await page.locator('[data-reform="RA2"] .stepper [data-stage] a.step-link').nth(2).click();
  await expect(page.getByTestId('stage-facts')).toContainText('Étape 3 sur 8');
  await expect(page.getByTestId('side-panel').getByRole('heading', { level: 2 })).toHaveText(/^RA2 : Conception technique/);
});

test('the Pathway view on a phone: no sideways scrolling, the stepper as a list', async ({ browser }) => {
  const viewer = await createAccount('pwphone', { role: 'viewer_internal' });
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await signIn(page, viewer);
  await page.goto('/pathway');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  // The stepper stacks: each step sits below the one before it.
  const steps = page.locator('[data-reform="RA1"] .stepper [data-stage]');
  const first = await steps.nth(0).boundingBox();
  const second = await steps.nth(1).boundingBox();
  expect(second!.y).toBeGreaterThan(first!.y + first!.height - 1);
  await context.close();
});

test('the sample RA1 structure shows end to end, labelled Sample everywhere, and is removed cleanly', async ({ page }) => {
  await sampleData('load');
  try {
    const viewer = await createAccount('smviewer', { role: 'viewer_internal' });
    await signIn(page, viewer);
    await page.goto('/pathway?reform=RA1');
    const ra1 = page.locator('[data-reform="RA1"]');
    await expect(ra1.locator('.notice')).toContainText('sample workstreams (placeholders)');
    await expect(ra1.locator('details.level > summary').filter({ hasText: 'Workstream' })).toHaveCount(2);
    for (const id of ['DL-RA1-001', 'AC-RA1-0001', 'MS-901']) await expect(ra1).toContainText(id);
    await expect(ra1.locator('[data-item="MS-901"]')).toContainText('Sample owner A');
    await expect(ra1.locator('[data-item="MS-901"] .sample')).toHaveText('Sample');
    await expect(page.locator('[data-reform="RA1"] .sample').first()).toBeVisible();
    await page.goto('/executive');
    await expect(page.locator('[data-reform="RA1"] .sample')).toHaveText('Sample');
    await page.goto('/items/milestone/MS-901');
    await expect(page.getByRole('heading', { level: 1 }).locator('.sample')).toHaveText('Sample');
  } finally {
    await sampleData('remove');
  }
  await page.goto('/pathway?reform=RA1');
  await expect(page.locator('[data-reform="RA1"]')).not.toContainText('MS-901');
});

test('a government counterpart sees their reform only, without risks or decisions', async ({ page }) => {
  const counterpart = await createAccount('excounterpart', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] });
  await signIn(page, counterpart);
  await page.goto('/executive');
  await expect(page.locator('[data-reform]')).toHaveCount(1);
  await expect(page.getByTestId('exec-tiles')).not.toContainText('Open high risks');
  await expect(page.getByTestId('exec-tiles')).not.toContainText('Decisions pending');
  await expect(page.getByTestId('attention')).toHaveCount(0);
  await expect(page.locator('main')).toContainText('Risks and decisions are not shown to government counterparts.');
});

test.describe('on a phone over Slow 3G (decision 41)', () => {
  // My items as a reform lead's "My reforms": the hero ring and a full table (docs/08 v0.2).
  for (const path of ['/executive', '/pathway', '/portfolio', '/risks', '/merl', '/governance', '/my-items?tab=reforms']) {
    test(`${path} is usable within 8 seconds, under 150 KB, with only the shared shortcut script`, async ({ browser }) => {
      const viewer = path.startsWith('/my-items')
        ? await createAccount('3gmyitems', { role: 'reform_lead', scope: ['RA1', 'RA2', 'RA3'].map((reformId) => ({ reformId, canApprove: true })) })
        : await createAccount(`3g${path.slice(1, 4)}`, { role: 'viewer_internal' });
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

      await page.goto(path, { waitUntil: 'load', timeout: 30_000 });
      const measured = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
        const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        return {
          loadMs: nav.loadEventEnd - nav.startTime,
          bytes: nav.transferSize + resources.reduce((sum, r) => sum + r.transferSize, 0),
          // The one shared script (decision 70): module scripts the page loads, and their size.
          scripts: [...document.scripts].filter((s) => s.type !== 'application/json').length,
          scriptBytes: resources.filter((r) => r.initiatorType === 'script').reduce((sum, r) => sum + r.transferSize, 0),
        };
      });
      console.log(`${path} on Slow 3G: ${Math.round(measured.loadMs)} ms, ${Math.round(measured.bytes / 1024)} KB, ${measured.scripts} script (${measured.scriptBytes} bytes)`);
      expect(measured.loadMs).toBeLessThan(8000);
      expect(measured.bytes).toBeLessThan(150 * 1024);
      expect(measured.scripts).toBeLessThanOrEqual(1);
      expect(measured.scriptBytes).toBeLessThan(2 * 1024);
      await context.close();
    });
  }
});
