// What a government counterpart sees, the phone layout, French and the dark theme.
import { go, open, shot, L, LANG } from '../lib';

export default async function others(): Promise<void> {
  // The picture on the cover: Executive, with no callouts.
  const cover = await open('lead', { height: 800 });
  await go(cover.page, '/executive');
  await shot(cover.page, '00-cover');
  await cover.ctx.close();

  const counterpart = await open('counterpart', { height: 900 });
  await go(counterpart.page, '/executive');
  await shot(counterpart.page, '90-counterpart', [{ n: 1, on: '[data-testid="nav-views"]', at: 'r' }]);
  // The line at the foot of each of a counterpart's pages.
  const line = counterpart.page.getByTestId('counterpart-note');
  await line.scrollIntoViewIfNeeded();
  await shot(counterpart.page, '91-counterpart-note', [{ n: 1, on: line, at: 'l', pad: 6 }], { clip: line, clipPad: 34 });
  await counterpart.ctx.close();

  const phone = await open('contributor', { width: 390, height: 780, phone: true });
  await go(phone.page, '/my-items');
  await shot(phone.page, '92-phone');
  await go(phone.page, '/executive');
  await shot(phone.page, '93-phone-executive');
  await phone.page.getByRole('link', { name: L('Open the menu') }).first().click();
  await phone.page.waitForTimeout(300);
  await shot(phone.page, '94-phone-menu');
  await phone.ctx.close();

  // French: the switch saves the choice to the profile, so it is put back to English afterwards.
  const french = await open('contributor', { height: 800 });
  await go(french.page, '/my-items');
  const other = LANG === 'fr' ? 'EN' : 'FR';
  await french.page.locator(`header form[aria-label="${L('Language')}"] button`, { hasText: other }).first().click();
  await french.page.waitForLoadState('networkidle');
  await shot(french.page, '95-french', [{ n: 1, on: french.page.locator('header form').filter({ hasText: 'FR' }).first(), at: 'bl' }]);
  await french.page.locator('header form button', { hasText: 'EN' }).first().click();
  await french.page.waitForLoadState('networkidle');
  await french.ctx.close();

  const dark = await open('lead', { height: 800 });
  await go(dark.page, '/executive');
  await dark.page.locator('[data-testid="theme-switch"] button').first().click();
  await dark.page.waitForLoadState('networkidle');
  await shot(dark.page, '96-dark', [{ n: 1, on: '[data-testid="theme-switch"]', at: 'b' }]);
  await dark.ctx.close();
}
