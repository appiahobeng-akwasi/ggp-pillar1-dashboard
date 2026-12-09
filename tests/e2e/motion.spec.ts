// Motion (decision 117): entrance animations when arriving from another page, not when the same page
// reloads; headline numbers count up to their real value; the current stage pulses twice; arrows
// nudge on hover; and nothing moves for people who ask for reduced motion.
import { expect, test, type Page } from '@playwright/test';
import { addMilestone, createAccount, removeTestRecords, signIn } from './helpers';

// Milestone of this file's own: MS-896, overdue in RA1, so RA1's overdue figure is not 0.
test.afterEach(removeTestRecords);

const animationOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => {
    const s = getComputedStyle(el);
    return { name: s.animationName, count: s.animationIterationCount };
  });

// Records every value the RA1 overdue figure shows, from before the page's own scripts run.
const recordOverdue = (page: Page) =>
  page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __overdue: string[] }).__overdue = seen;
    new MutationObserver(() => {
      const el = document.querySelector('[data-reform="RA1"] .reform-overdue > span');
      const text = el?.textContent ?? null;
      if (text !== null && seen[seen.length - 1] !== text) seen.push(text);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('arriving on Executive: blocks ease in, bars grow, numbers count up to their real value', async ({ page }) => {
    await addMilestone('MS-896', 'RA1', null);
    await signIn(page, await createAccount('motion', { role: 'viewer_internal' }));
    await page.goto('/my-items');
    await recordOverdue(page);
    await page.getByTestId('nav-views').getByRole('link', { name: 'Executive', exact: true }).click();
    await expect(page).toHaveURL(/\/executive$/);

    await expect(page.locator('html')).toHaveAttribute('data-motion', 'enter');
    expect((await animationOf(page, '.xp-tile')).name).toBe('motion-rise');
    expect((await animationOf(page, '.stage-track li')).name).toBe('motion-grow-x');
    expect(await page.locator('.sidebar').evaluate((el) => getComputedStyle(el).getPropertyValue('view-transition-name'))).toBe('sidebar');

    const overdue = page.locator('[data-reform="RA1"] .reform-overdue > span');
    await page.waitForTimeout(1000);
    const final = (await overdue.textContent())!.trim();
    const seen = await page.evaluate(() => (window as unknown as { __overdue: string[] }).__overdue);
    expect(seen[seen.length - 1]).toBe(final);
    // The figure counts up from 0 to its value.
    expect(Number(final)).toBeGreaterThan(0);
    expect(seen).toContain('0');
  });

  test('the same page reloaded (a filter, a side panel) does not replay; the current stage pulses twice', async ({ page }) => {
    await signIn(page, await createAccount('motion2', { role: 'viewer_internal' }));
    await page.goto('/executive');
    await page.locator('[data-reform="RA1"]').getByRole('link', { name: 'See the pathway' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'enter');
    const pulse = await animationOf(page, '.step-current .step-node');
    expect(pulse).toEqual({ name: 'motion-pulse', count: '2' });

    await page.getByRole('link', { name: 'RA2', exact: true }).first().click();
    await expect(page).toHaveURL(/reform=RA2/);
    await expect(page.locator('html')).not.toHaveAttribute('data-motion', 'enter');
    expect((await animationOf(page, '.content > *')).name).toBe('none');
    expect((await animationOf(page, '.step-current .step-node')).name).toBe('none');
  });

  test('the arrow on "See the pathway" nudges forward on hover', async ({ page }) => {
    await signIn(page, await createAccount('motion3', { role: 'viewer_internal' }));
    await page.goto('/executive');
    const link = page.locator('[data-reform="RA1"]').getByRole('link', { name: 'See the pathway' });
    const arrow = link.locator('svg[data-icon="arrow_right"]');
    expect(await arrow.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    await link.hover();
    await expect.poll(() => arrow.evaluate((el) => getComputedStyle(el).transform)).not.toBe('none');
  });
});

test.describe('the word "pathway" (decision 131)', () => {
  const shadow = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).textShadow);

  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('it lights up under the pointer, wherever it is, and reads the same as before', async ({ page }) => {
      await signIn(page, await createAccount('glow1', { role: 'viewer_internal' }));
      await page.goto('/executive');
      const link = page.locator('[data-reform="RA1"]').getByRole('link', { name: 'See the pathway' });
      // The link's words are unchanged; only "pathway" is marked.
      await expect(link).toHaveText(/^See the pathway\s*$/);
      await expect(link.locator('.pw')).toHaveText('pathway');
      expect(await shadow(page, '[data-reform="RA1"] .xp-link .pw')).toBe('none');
      await link.hover();
      await expect.poll(() => shadow(page, '[data-reform="RA1"] .xp-link .pw')).not.toBe('none');
      // The menu entry too, and it settles back when the pointer leaves.
      const menu = page.locator('.sidebar a[href="/pathway"]');
      await expect(menu.locator('.pw')).toHaveText('Pathway');
      await menu.hover();
      await expect.poll(() => shadow(page, '.sidebar a[href="/pathway"] .pw')).not.toBe('none');
      await expect.poll(() => shadow(page, '[data-reform="RA1"] .xp-link .pw')).toBe('none');
      // Nothing inside a form control or a drawing is touched.
      expect(await page.locator('select .pw, textarea .pw, svg .pw').count()).toBe(0);
    });

    test('in French it is "parcours"', async ({ page }) => {
      await signIn(page, await createAccount('glow2', { role: 'viewer_internal' }));
      await page.goto('/executive');
      await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
      const link = page.locator('[data-reform="RA1"]').getByRole('link', { name: 'Voir le parcours' });
      await expect(link.locator('.pw')).toHaveText('parcours');
      await link.hover();
      await expect.poll(() => shadow(page, '[data-reform="RA1"] .xp-link .pw')).not.toBe('none');
    });
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('it does not light up', async ({ page }) => {
      await signIn(page, await createAccount('glow3', { role: 'viewer_internal' }));
      await page.goto('/executive');
      const link = page.locator('[data-reform="RA1"]').getByRole('link', { name: 'See the pathway' });
      await link.hover();
      await page.waitForTimeout(400);
      expect(await shadow(page, '[data-reform="RA1"] .xp-link .pw')).toBe('none');
    });
  });
});

test.describe('numbers glow under the pointer (decision 135)', () => {
  const shadow = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).textShadow);

  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('a figure lights up in its own colour, a plain one in green; pointing at a tile lights its figure', async ({ page }) => {
      await signIn(page, await createAccount('numglow1', { role: 'viewer_internal' }));
      await page.goto('/executive');
      expect(await shadow(page, '[data-tile="overdue"] dd')).toBe('none');
      // The overdue figure is red, so its glow is red.
      await page.locator('[data-tile="overdue"] dd').hover();
      await expect.poll(() => shadow(page, '[data-tile="overdue"] dd')).toContain('rgb(180, 35, 24)');
      // A plain figure glows in the brand green, and the tile is enough of a target.
      await page.locator('[data-tile="reforms"]').hover({ position: { x: 6, y: 6 } });
      await expect.poll(() => shadow(page, '[data-tile="reforms"] dd')).toContain('rgba(79, 224, 173');
      await expect.poll(() => shadow(page, '[data-tile="overdue"] dd')).toBe('none');
      // Figures in the delivery table too.
      const cell = '[data-testid="delivery-by-reform"] tr[data-row="total"] td';
      await page.locator(cell).first().hover();
      await expect.poll(() => shadow(page, cell)).not.toBe('none');
      // And the summary figures on other pages.
      await page.goto('/risks');
      await page.locator('.stat-value').first().hover();
      await expect.poll(() => shadow(page, '.stat-value')).not.toBe('none');
    });
  });

  test.describe('with reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('nothing glows', async ({ page }) => {
      await signIn(page, await createAccount('numglow2', { role: 'viewer_internal' }));
      await page.goto('/executive');
      await page.locator('[data-tile="overdue"] dd').hover();
      await page.waitForTimeout(400);
      expect(await shadow(page, '[data-tile="overdue"] dd')).toBe('none');
    });
  });
});

test.describe('side menu (decision 122)', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('an option pops as the pointer reaches it; the page you arrive on pops in', async ({ page }) => {
    await signIn(page, await createAccount('motion5', { role: 'viewer_internal' }));
    await page.goto('/executive');
    await page.getByTestId('nav-views').getByRole('link', { name: 'Risks' }).click();
    await expect(page).toHaveURL(/\/risks$/);
    const current = page.locator('.sidebar a[aria-current="page"]');
    await expect(current).toHaveText(/Risks/);
    expect(await current.evaluate((el) => getComputedStyle(el, '::before').animationName)).toBe('motion-pop');

    const pathway = page.locator('.sidebar a[href="/pathway"]');
    const tint = () => pathway.evaluate((el) => { const b = getComputedStyle(el, '::before'); return [b.opacity, b.transform]; });
    const icon = () => pathway.locator('.icon').evaluate((el) => getComputedStyle(el).transform);
    expect((await tint())[0]).toBe('0');
    expect(await icon()).toBe('none');
    await pathway.hover();
    await expect.poll(tint).toEqual(['1', 'none']);
    await expect.poll(icon).not.toBe('none');
    // Moving on: the tint and icon settle back.
    await page.locator('.sidebar a[href="/merl"]').hover();
    await expect.poll(tint).toEqual(['0', expect.stringContaining('matrix(0.92')]);
    await expect.poll(icon).toBe('none');
  });
});

test.describe('tabs and sliders (decision 118)', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('a new tab counts as arriving: MERL breakdown sliders sweep in from 0; the open tab is a real tab that slides', async ({ page }) => {
    await signIn(page, await createAccount('motion4', { role: 'viewer_internal' }));
    await page.goto('/merl');
    await page.getByRole('link', { name: /Breakdowns/ }).click();
    await expect(page).toHaveURL(/tab=breakdowns/);
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'enter');
    const mark = page.locator('.gradbar :is(.gb-band, .gb-dot)').first();
    expect(await mark.evaluate((el) => [getComputedStyle(el).animationName, getComputedStyle(el).transformBox])).toEqual(['motion-grow-x', 'view-box']);

    const open = page.locator('.tabs a[aria-current="page"]');
    expect(await open.evaluate((el) => getComputedStyle(el).getPropertyValue('view-transition-name'))).toBe('open-tab');
    expect(await open.evaluate((el) => getComputedStyle(el, '::before').animationName)).toBe('motion-tab-outline');
    // Looks like a tab: rounded top, outlined on its top and sides (not the bottom), the closed tabs tinted.
    const outline = await open.evaluate((el) => {
      const b = getComputedStyle(el, '::before');
      return [b.borderTopWidth, b.borderLeftWidth, b.borderRightWidth, b.borderBottomWidth];
    });
    expect(outline).toEqual(['2px', '2px', '2px', '0px']);
    expect(await open.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).not.toBe('0px');
    const closed = page.locator('.tabs a:not([aria-current])').first();
    expect(await closed.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
  });
});

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('nothing animates and numbers show their value at once', async ({ page }) => {
    await addMilestone('MS-896', 'RA1', null);
    await signIn(page, await createAccount('still', { role: 'viewer_internal' }));
    await page.goto('/my-items');
    await recordOverdue(page);
    await page.getByTestId('nav-views').getByRole('link', { name: 'Executive', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'enter');
    for (const selector of ['.xp-tile', '.stage-track li', '.content > *']) expect((await animationOf(page, selector)).name, selector).toBe('none');
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => (window as unknown as { __overdue: string[] }).__overdue);
    expect(seen).not.toContain('0');
  });

  test('the side menu tints at once, without popping', async ({ page }) => {
    await signIn(page, await createAccount('still2', { role: 'viewer_internal' }));
    await page.goto('/executive');
    const pathway = page.locator('.sidebar a[href="/pathway"]');
    await pathway.hover();
    expect(await pathway.evaluate((el) => { const b = getComputedStyle(el, '::before'); return [b.opacity, b.transform, b.transitionDuration]; })).toEqual(['1', 'none', '0s']);
    expect(await pathway.locator('.icon').evaluate((el) => getComputedStyle(el).transform)).toBe('none');
    const current = page.locator('.sidebar a[aria-current="page"]');
    expect(await current.evaluate((el) => [getComputedStyle(el, '::before').opacity, getComputedStyle(el, '::before').animationName])).toEqual(['1', 'none']);
  });
});

test.describe('the reform areas on the sign-in page jostle (decision 167)', () => {
  const places = (page: Page) => page.locator('.auth-brand-areas li').evaluateAll((lis) => lis.map((li) => (li as HTMLElement).style.order).join(','));
  const written = (page: Page) => page.locator('.auth-brand-areas li').allTextContents();

  test.describe('with motion', () => {
    test.use({ reducedMotion: 'no-preference' });

    test('two of them trade places every few seconds; the written order stays for screen readers', async ({ page }) => {
      await page.goto('/sign-in');
      const before = await written(page);
      await expect.poll(() => places(page), { timeout: 5000 }).not.toBe(',,');
      const first = await places(page);
      expect(first.split(',').sort()).toEqual(['0', '1', '2']);
      await expect.poll(() => places(page), { timeout: 5000 }).not.toBe(first);
      expect(await written(page)).toEqual(before);
    });

    test('on a phone the list holds its height, so the form below never moves', async ({ page }) => {
      // At 400 px two of the six arrangements would need a third row; those swaps are skipped.
      await page.setViewportSize({ width: 400, height: 800 });
      await page.goto('/sign-in');
      const seen = await page.evaluate(async () => {
        const input = document.querySelector('input[type=email]')!;
        const list = document.querySelector('.auth-brand-areas')!;
        const tops = new Set<number>();
        const heights = new Set<number>();
        const start = performance.now();
        while (performance.now() - start < 7000) {
          await new Promise((r) => requestAnimationFrame(r));
          tops.add(Math.round(input.getBoundingClientRect().top));
          heights.add(Math.round(list.getBoundingClientRect().height));
        }
        return { tops: tops.size, heights: heights.size };
      });
      expect(seen).toEqual({ tops: 1, heights: 1 });
      expect(await places(page)).not.toBe(',,');
    });

    test('they stop once the person starts on the sign-in form', async ({ page }) => {
      await page.goto('/sign-in');
      await page.getByLabel('Email address').click();
      // A swap already under way when the field is clicked finishes first.
      await page.waitForTimeout(600);
      const now = await places(page);
      await page.waitForTimeout(4000);
      expect(await places(page)).toBe(now);
    });
  });

  test('with reduced motion they stay where they are written', async ({ page }) => {
    await page.goto('/sign-in');
    await page.waitForTimeout(3600);
    expect(await places(page)).toBe(',,');
  });
});
