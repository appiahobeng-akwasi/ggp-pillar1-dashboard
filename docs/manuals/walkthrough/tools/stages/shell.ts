// Finding your way: the left menu, the top bar and its three menus.
import { go, open, shot, K, L } from '../lib';

const TOP_RIGHT = { x: 700, y: 0, width: 580, height: 330 };

export default async function shell(): Promise<void> {
  const { page, ctx } = await open('contributor');
  await go(page, '/my-items');
  await shot(page, '05-shell', [
    { n: 1, on: '[data-testid="nav-work"]', at: 'r' },
    { n: 2, on: '[data-testid="nav-views"]', at: 'r' },
    { n: 3, on: 'header form[role="search"]', at: 'bl' },
    { n: 4, on: `header form[aria-label="${L('Language')}"]`, at: 'bl' },
    { n: 5, on: '[data-testid="theme-switch"]', at: 'b' },
    { n: 6, on: '[data-testid="nav-notices"]', at: 'b' },
    { n: 7, on: `header summary[aria-label="${L('New')}"]`, at: 'b' },
    { n: 8, on: `header summary[aria-label="${L('Help')}"]`, at: 'b' },
    { n: 9, on: `header summary[aria-label^="${K('account.menu_label', { name: '' }).trim()}"]`, at: 'b' },
  ]);
  for (const [name, label] of [['06-new-menu', L('New')], ['07-help-menu', L('Help')], ['08-account-menu', K('account.menu_label', { name: '' }).trim()]] as const) {
    const summary = page.locator(`header summary[aria-label^="${label}"]`);
    await summary.click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, name, [], { rect: TOP_RIGHT });
    await summary.click();
  }
  await ctx.close();
}
