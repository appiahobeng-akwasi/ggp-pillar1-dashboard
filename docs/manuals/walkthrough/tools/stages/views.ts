// The six views, search and the pages everyone reads, as the reform lead.
import { go, open, scrollTo, shot, L, K } from '../lib';

export default async function views(): Promise<void> {
  const { page, ctx } = await open('lead', { height: 1000 });
  const panelOf = (key: string) => page.getByRole('heading', { name: K(key) }).first().locator('xpath=ancestor::*[self::details or self::section][1]');

  await go(page, '/executive');
  await shot(page, '30-executive', [
    { n: 1, on: '[data-testid="as-of"]', at: 'bl' },
    { n: 2, on: '[data-testid="exec-filters"]', at: 'tl' },
    { n: 3, on: '[data-testid="exec-tiles"]', at: 'tl' },
    { n: 4, on: panelOf('views.xp_progress'), at: 'tl' },
  ]);
  await scrollTo(page, panelOf('views.xp_delivery'), 96);
  await shot(page, '31-executive-lower', [
    { n: 1, on: panelOf('views.xp_delivery'), at: 'tl' },
    { n: 2, on: panelOf('views.xp_attention'), at: 'tr' },
    { n: 3, on: panelOf('views.xp_ms_title'), at: 'tl' },
  ]);

  await page.setViewportSize({ width: 1280, height: 1160 });
  await go(page, '/pathway?reform=RA1');
  await shot(page, '32-pathway', [
    { n: 1, on: page.getByRole('link', { name: K('views.all'), exact: true }), to: page.getByRole('link', { name: 'RA3', exact: true }), at: 'tl' },
    { n: 2, on: '[data-testid="reform-details"]', at: 'tl' },
    { n: 3, on: page.locator('a[href*="stage=PT-001"]'), to: page.locator('a[href*="stage=PT-007"]'), at: 'tl' },
    { n: 4, on: '[data-testid="instruments"]', at: 'tl' },
  ]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await go(page, '/pathway?reform=RA1&stage=PT-003');
  await shot(page, '33-pathway-stage', [
    { n: 1, on: page.getByTestId('side-panel').getByText(L('Stage gate')).first(), at: 'l' },
    { n: 2, on: page.getByTestId('side-panel').locator('summary', { hasText: L('Record the gate decision') }), at: 'r' },
  ]);
  await go(page, '/pathway?reform=RA1');
  await scrollTo(page, page.locator('summary', { hasText: L('Workstreams, deliverables, activities and milestones') }), 90);
  await page.evaluate(() => document.querySelectorAll('main details').forEach((d) => {
    if (/^(WS-RA1-01|DL-RA1-001)/.test(d.querySelector('summary')?.textContent?.trim() ?? '')) (d as HTMLDetailsElement).open = true;
  }));
  await page.locator(`summary[aria-label="${K('views.row_actions', { item: 'MS-002' })}"]`).click();
  await shot(page, '34-pathway-items', [
    { n: 1, on: page.locator('summary', { hasText: 'DL-RA1-001' }), at: 'tl' },
    { n: 2, on: page.locator(`summary[aria-label="${K('views.row_actions', { item: 'MS-002' })}"]`), at: 'l' },
    { n: 3, on: page.locator('a[href^="/items/milestone/new"]').first(), at: 'r' },
  ]).catch(async (error) => {
    console.log('  pathway items marks failed:', String(error).slice(0, 140));
    await shot(page, '34-pathway-items');
  });

  await go(page, '/risks');
  await shot(page, '35-risks', [
    { n: 1, on: '[data-testid="add-risk"]', at: 'l' },
    { n: 2, on: '[data-testid="risk-levels"]', at: 'tl' },
    { n: 3, on: page.locator('a[href="/risks?tab=register"]'), to: page.locator('a[href="/risks?tab=bottlenecks"]'), at: 'tl' },
    { n: 4, on: page.locator('[data-testid="risk-list"] tbody tr').first(), at: 'tl', pad: 0 },
  ]);
  await go(page, '/risks?risk=RK-001');
  await shot(page, '36-risk-panel', [{ n: 1, on: page.getByTestId('side-panel').getByRole('link', { name: L('Update') }), at: 'r' }]);
  await go(page, '/risks?tab=heatmap');
  await scrollTo(page, page.locator('a[href="/risks?tab=register"]'), 90);
  await shot(page, '37-risk-heatmap');

  await go(page, '/merl');
  await shot(page, '38-merl', [
    { n: 1, on: '[data-testid="tile-indicators"]', to: '[data-testid="tile-waiting"]', at: 'tl' },
    { n: 2, on: page.locator('a[href="/merl?tab=indicators"]'), to: page.locator('a[href="/merl?tab=learning"]'), at: 'tl' },
    { n: 3, on: page.locator('a[href="/merl?indicator=O1.1"]').locator('xpath=ancestor::tr[1]'), at: 'tl', pad: 0 },
  ]);
  await go(page, '/merl?indicator=P1.1');
  await shot(page, '39-merl-indicator');
  await go(page, '/merl?tab=breakdowns');
  await shot(page, '40-merl-breakdowns');

  await go(page, '/governance?tab=decisions&status=all');
  await shot(page, '41-governance', [
    { n: 1, on: '[data-testid="record-decision"]', at: 'l' },
    { n: 2, on: '[data-testid="open-decisions"]', to: '[data-testid="next-review"]', at: 'tl' },
    { n: 3, on: page.locator('main a', { hasText: new RegExp(`^${K('governance.tab_decisions')}\\s*\\d+$`) }), to: page.locator('main a', { hasText: new RegExp(`^${K('governance.tab_reviews')}\\s*\\d+$`) }), at: 'tl' },
  ]);
  await go(page, '/governance?tab=actions');
  await shot(page, '42-governance-actions');

  await go(page, '/portfolio');
  await shot(page, '44-portfolio');

  await page.setViewportSize({ width: 1440, height: 960 });
  await go(page, '/connections');
  await page.waitForTimeout(300);
  await shot(page, '49a-connections', [
    { n: 1, on: '[data-testid="link-view"]', at: 'bl' },
    { n: 2, on: '[data-testid="link-filter"]', at: 'tl' },
    { n: 3, on: '[data-testid="link-graph"]', at: 'tl' },
    { n: 4, on: '[data-lg-controls]', at: 'tl' },
  ]);
  await go(page, '/connections?view=gaps');
  await page.waitForTimeout(300);
  await shot(page, '49b-connections-gaps', [
    { n: 1, on: '[data-testid="gap-counts"]', at: 'tl' },
    { n: 2, on: '[data-testid="link-graph"]', at: 'tl' },
  ]);

  await page.setViewportSize({ width: 1280, height: 800 });
  await go(page, '/search?q=guarantee');
  await shot(page, '45-search', [
    { n: 1, on: 'header form[role="search"]', at: 'bl' },
    { n: 2, on: page.locator('[data-hit]').first(), at: 'tl', pad: 0 },
  ]);
  await ctx.close();
}
