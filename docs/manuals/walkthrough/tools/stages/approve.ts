// Approving and returning, as the reform lead, and what the contributor then sees.
import { go, open, scrollTo, shot, L, X } from '../lib';

export default async function approve(): Promise<void> {
  const lead = await open('lead', { width: 1440, height: 900 });
  const page = lead.page;
  await go(page, '/approvals');
  await shot(page, '20-approvals', [
    { n: 1, on: '[data-testid="nav-approvals"]', at: 'r' },
    { n: 2, on: '[data-testid="approval-list"]', at: 'tl' },
    { n: 3, on: '[data-testid="overview-updates"]', at: 'tl' },
    { n: 4, on: '[data-testid="overview-confirmations"]', at: 'tl' },
  ]);

  await page.getByTestId('approval-list').getByRole('link', { name: /MS-002/ }).click();
  await page.waitForLoadState('networkidle');
  await shot(page, '21-approval-detail', [
    { n: 1, on: page.locator('#checks-title').locator('xpath=ancestor::section[1]'), at: 'tl' },
    { n: 2, on: page.getByRole('heading', { name: L('What would change') }), to: page.getByRole('heading', { name: L('What would change') }).locator('xpath=following-sibling::section[1]'), at: 'tl' },
    { n: 3, on: page.locator('#evidence-title').locator('xpath=ancestor::aside[1]'), at: 'tl' },
    { n: 4, on: '[data-testid="decide-bar"]', at: 'tl' },
  ]);

  // Return it with a note.
  await page.getByTestId('decide-bar').locator('summary', { hasText: L('Return for changes') }).click();
  await page.getByTestId('decide-bar').locator('textarea').first().fill(X({ en: 'Thank you. Please add the date BCC proposed for the review meeting, then send it again.', fr: "Merci. Veuillez ajouter la date proposée par la BCC pour la réunion de revue, puis renvoyez la mise à jour." }));
  await page.waitForTimeout(200);
  await shot(page, '22-approval-return', [
    { n: 1, on: page.getByTestId('decide-bar').locator('textarea').first(), at: 'tl' },
    { n: 2, on: page.getByRole('button', { name: L('Return with this note') }), at: 'r' },
    { n: 3, on: page.getByRole('button', { name: new RegExp(`^${L('Approve')}`) }), at: 'tr' },
  ], { rect: { x: 500, y: 470, width: 760, height: 430 } });
  await page.getByRole('button', { name: L('Return with this note') }).click();
  await page.waitForLoadState('networkidle');

  // Approve the confirmation.
  await go(page, '/approvals?show=confirmations');
  await shot(page, '23-approval-confirmations', [
    { n: 1, on: page.locator('a[href="/approvals?show=confirmations"]').first(), at: 'tl' },
    { n: 2, on: '[data-testid="batch"]', at: 'tl' },
    { n: 3, on: page.getByRole('button', { name: L('Approve the selected confirmations') }), at: 'r' },
  ]);
  const approveAll = page.getByRole('button', { name: L('Approve the selected confirmations') });
  await approveAll.click();
  await page.waitForLoadState('networkidle');
  await lead.ctx.close();

  // Back as the contributor: the notices, and the returned update on My items.
  const contributor = await open('contributor', { height: 1000 });
  await go(contributor.page, '/my-items');
  await shot(contributor.page, '24-my-items-returned', [
    { n: 1, on: '[data-testid="nav-notices"]', at: 'b' },
    { n: 2, on: contributor.page.getByRole('heading', { name: L('Needs your action') }).locator('xpath=ancestor::section[1]'), at: 'tl' },
  ]).catch(async (error) => {
    console.log('  needs-your-action not found:', String(error).slice(0, 120));
    await shot(contributor.page, '24-my-items-returned');
  });
  await contributor.page.setViewportSize({ width: 1280, height: 800 });
  await go(contributor.page, '/items/milestone/MS-002');
  await scrollTo(contributor.page, '[data-testid="card-activity"]', 200);
  await shot(contributor.page, '25-update-returned', [
    { n: 1, on: contributor.page.locator('main p[role="alert"]').first(), at: 'l', pad: 8 },
    { n: 2, on: contributor.page.getByRole('button', { name: L('Send for approval') }), at: 'bl' },
  ]);
  await go(contributor.page, '/notices');
  await shot(contributor.page, '26-notices', [], { rect: { x: 0, y: 0, width: 1280, height: 420 } });
  await go(contributor.page, '/my-items?open=activity/AC-RA1-0002');
  await contributor.page.getByTestId('tab-activity').click();
  await contributor.page.waitForLoadState('networkidle');
  await shot(contributor.page, '27-activity', [{ n: 1, on: '[data-testid="tab-activity"]', at: 'r' }], { rect: { x: 560, y: 0, width: 720, height: 420 } });
  await contributor.ctx.close();
}
