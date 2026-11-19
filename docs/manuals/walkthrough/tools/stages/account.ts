// Your own pages: account, data quality, the checks, the in-app guide, notices.
import { go, open, shot, L } from '../lib';

export default async function account(): Promise<void> {
  const { page, ctx } = await open('contributor', { height: 1000 });
  await go(page, '/account');
  await shot(page, '70-account', [
    { n: 1, on: '[data-testid="profile"]', at: 'tl' },
    { n: 2, on: '[data-testid="preferences"]', at: 'tl' },
    { n: 3, on: '[data-testid="security"]', at: 'tl' },
  ]);
  await go(page, '/my-data-quality');
  await shot(page, '71-my-data-quality', [], { rect: { x: 0, y: 0, width: 1280, height: 880 } });
  await go(page, '/rules');
  await shot(page, '72-rules', [{ n: 1, on: page.locator('main input[type="search"], main input[name="q"]').first(), at: 'l' }], { rect: { x: 0, y: 0, width: 1280, height: 760 } });
  await go(page, '/help');
  await shot(page, '73-help', [{ n: 1, on: '[data-testid="help-role"]', at: 'l' }, { n: 2, on: page.getByRole('navigation', { name: L('On this page') }), at: 'tl' }], { rect: { x: 0, y: 0, width: 1280, height: 760 } });
  await ctx.close();
}
