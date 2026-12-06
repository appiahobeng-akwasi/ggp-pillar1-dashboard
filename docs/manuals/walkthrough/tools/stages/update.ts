// My items and sending an update, as a contributor.
import { go, open, pickApprover, scrollTo, shot, L, X, K, R } from '../lib';

export default async function update(): Promise<void> {
  const { page, ctx } = await open('contributor', { height: 1000 });
  await go(page, '/my-items');
  await shot(page, '10-my-items', [
    { n: 1, on: '[data-testid="items-hero"]', at: 'tl' },
    { n: 2, on: '[data-testid="stat-overdue"]', to: '[data-testid="stat-waiting"]', at: 'tl' },
    { n: 3, on: page.locator('[data-testid="items"] tbody tr').first(), at: 'tl', pad: 0 },
  ]);

  await page.setViewportSize({ width: 1280, height: 800 });
  await go(page, '/my-items?open=milestone/MS-002');
  const panel = page.getByTestId('side-panel');
  await shot(page, '11-side-panel', [
    { n: 1, on: panel.getByText(K('card.due'), { exact: true }).locator('..'), at: 'tl' },
    { n: 2, on: page.getByTestId('panel-update'), at: 'r' },
    { n: 3, on: panel.getByRole('button', { name: L('Nothing changed: confirm it is still accurate') }), at: 'r' },
    { n: 4, on: page.getByTestId('panel-actions'), at: 'bl' },
    { n: 5, on: page.getByTestId('tab-activity'), at: 'r' },
  ]);

  await page.getByTestId('panel-update').click();
  await page.waitForLoadState('networkidle');
  await page.setViewportSize({ width: 1280, height: 900 });
  await shot(page, '12-update-card-head', [
    { n: 1, on: page.getByTestId('institution'), at: 'tl' },
    { n: 2, on: page.getByTestId('updater'), at: 'bl' },
    { n: 3, on: page.locator('#evidence-heading').locator('xpath=following-sibling::*[1]'), at: 'tl' },
  ]);

  // The update itself: the example text the guide quotes.
  await page.locator('#f-status').selectOption('at_risk');
  await page.locator('#f-forecast_date').fill('2026-12-18');
  await page.locator('#f-next_action').fill(X({ en: 'Send the draft parameters to BCC for review by 11 December.', fr: 'Transmettre les paramètres provisoires à la BCC pour examen au plus tard le 11 décembre.' }));
  await page.locator('#f-blocker').fill(X({ en: 'The review meeting with the BCC technical team is not yet confirmed.', fr: "La réunion d'examen avec l'équipe technique de la BCC n'est pas encore confirmée." }));
  await page.locator('#f-comments').fill(X({ en: 'Drafting is complete. The review is the remaining step.', fr: "La rédaction est terminée. Il reste l'examen." }));
  await page.locator('#f-comments').blur();
  await page.waitForTimeout(400);
  await scrollTo(page, '#update-card', 16);
  await shot(page, '13-update-card-form', [
    { n: 1, on: `ul[aria-label="${L('What the checks say about each field')}"]`, at: 'tl' },
    { n: 2, on: page.locator('#update-card details').filter({ has: page.locator('#f-status') }), at: 'tl' },
    { n: 3, on: page.getByRole('button', { name: L('Send for approval') }), at: 'bl' },
    { n: 4, on: page.getByRole('button', { name: L('Nothing changed: confirm it is still accurate') }), at: 'br' },
  ]);
  await scrollTo(page, page.locator('#update-card details').filter({ has: page.locator('#f-next_action') }), 16);
  await shot(page, '14-update-card-evidence', [
    { n: 1, on: page.locator('#f-next_action'), at: 'tl' },
    { n: 2, on: page.locator('#f-blocker'), at: 'tl' },
    { n: 3, on: page.locator('#f-acceptance_criteria'), at: 'tl' },
    { n: 4, on: page.locator('#evidence-file'), at: 'l', pad: 8 },
  ]);
  await pickApprover(page);
  await page.getByRole('button', { name: L('Send for approval') }).click();
  const sent = page.getByTestId('sent');
  await sent.waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, '15-update-sent', [{ n: 1, on: sent, at: 'l', pad: 12 }]);

  // An update the checks stop: complete, with no completion date and no evidence.
  await go(page, '/items/milestone/MS-003');
  await page.locator('#f-status').selectOption('complete');
  await pickApprover(page);
  await page.getByRole('button', { name: L('Send for approval') }).click();
  const gaps = page.getByTestId('gaps-dialog');
  if (await gaps.isVisible()) await gaps.locator('[data-gaps="send"]').click();
  await page.waitForTimeout(1500);
  await scrollTo(page, '#update-card', 16);
  await shot(page, '16-update-stopped', [
    { n: 1, on: page.getByText(L('Not sent yet. Fix the points marked below')), at: 'l', pad: 10 },
    { n: 2, on: page.getByText(R('B09')).first(), at: 'r' },
    { n: 3, on: page.locator(`ul[aria-label="${L('What the checks say about each field')}"] li`, { hasText: L('Acceptance criteria') }), at: 'bl' },
  ]);

  // Nothing changed, from the panel on My items.
  await page.setViewportSize({ width: 1280, height: 800 });
  // An item that is not overdue and whose record passes the checks: the checks rightly stop a
  // confirmation of an overdue item, and of one whose record has gaps.
  await go(page, '/my-items?open=activity/AC-RA2-0002');
  await pickApprover(page.getByTestId('side-panel'));
  await page.getByTestId('side-panel').getByRole('button', { name: L('Nothing changed: confirm it is still accurate') }).click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  await shot(page, '17-nothing-changed', [{ n: 1, on: '[data-testid="sent"]', at: 'l', pad: 12 }]);

  await page.setViewportSize({ width: 1280, height: 1130 });
  await go(page, '/my-items');
  await shot(page, '18-my-items-waiting', [
    { n: 1, on: page.getByRole('heading', { name: L('Needs your action') }).locator('xpath=ancestor::section[1]'), at: 'tl' },
    { n: 2, on: '[data-testid="stat-waiting"]', at: 'tl' },
    { n: 3, on: page.locator('[data-testid="items"] tbody tr').filter({ hasText: 'MS-002' }), at: 'tl', pad: 0 },
  ]);
  await ctx.close();
}
