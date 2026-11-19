// The administrator pages.
import { go, open, scrollTo, shot, L, X, K } from '../lib';

export default async function admin(): Promise<void> {
  const { page, ctx } = await open('admin', { height: 900 });
  await go(page, '/admin');
  await shot(page, '80-admin', [{ n: 1, on: '[data-testid="nav-admin"]', at: 'r' }], { rect: { x: 0, y: 0, width: 1280, height: 520 } });
  await go(page, '/admin/users');
  await shot(page, '81-users', [
    { n: 1, on: page.getByRole('link', { name: L('Add a user') }), at: 'tl' },
    { n: 2, on: page.locator('[data-testid="users"] tbody tr').first(), at: 'tl', pad: 0 },
  ]);
  await go(page, '/admin/users?add=1');
  const form = page.getByTestId('add-user-form');
  await form.getByLabel(K('admin.email')).fill('new.colleague@example.org');
  await form.getByLabel(L('Full name')).fill(X({ en: 'New Colleague', fr: 'Nouvelle Collègue' }));
  await shot(page, '82-add-user', [
    { n: 1, on: form.getByLabel(K('admin.email')), to: form.getByLabel(L('Full name')), at: 'tl' },
    { n: 2, on: form.getByLabel(L('Institution')), at: 'l' },
    { n: 3, on: form.getByText(L('Kind of user')), to: form.getByText(L('Programme administrator'), { exact: true }), at: 'tl' },
  ]);
  await page.getByRole('button', { name: L('Send invitation') }).scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await shot(page, '83-add-user-access', [
    { n: 1, on: '[data-testid="access-grid"]', at: 'tl' },
    { n: 2, on: '[data-testid="saved-as"]', at: 'l' },
    { n: 3, on: page.getByRole('button', { name: L('Send invitation') }), at: 'r' },
  ]);
  const contributor = await page.locator('[data-testid="users"] tbody tr', { hasText: 'contributor@example.org' }).locator('a').first().getAttribute('href');
  await page.setViewportSize({ width: 1280, height: 1000 });
  await go(page, contributor ?? '/admin/users');
  await scrollTo(page, '[data-testid="access-grid"]', 330);
  await shot(page, '84-user', [
    { n: 1, on: '[data-testid="access-grid"]', at: 'tl' },
    { n: 2, on: page.getByRole('button', { name: L('Save changes') }), at: 'r' },
    { n: 3, on: page.getByRole('button', { name: L('Turn off account') }), at: 'r' },
    { n: 4, on: '[data-testid="history"]', at: 'tl' },
  ]);
  await page.setViewportSize({ width: 1280, height: 900 });
  await go(page, '/admin/people');
  await shot(page, '85-people', [{ n: 1, on: page.getByRole('link', { name: L('Add a person') }), at: 'r' }], { rect: { x: 0, y: 0, width: 1280, height: 520 } });
  await go(page, '/admin/data-quality');
  await shot(page, '86-data-quality');
  await go(page, '/admin/jobs');
  await shot(page, '87-jobs', [
    { n: 1, on: '[data-testid="email-status"]', at: 'l' },
    { n: 2, on: '[data-testid="state-nightly"]', at: 'r' },
    { n: 3, on: page.getByRole('button', { name: new RegExp(L('Run now')) }).first(), to: page.locator('summary', { hasText: L('Change schedule') }).first(), at: 'bl' },
  ]);
  await go(page, '/admin/errors');
  await shot(page, '88-errors', [], { rect: { x: 0, y: 0, width: 1280, height: 520 } });
  await ctx.close();
}
