// Adding one record, a risk and a decision, and a reform's own details, as the reform lead.
import { go, open, scrollTo, shot } from '../lib';

export default async function records(): Promise<void> {
  const { page, ctx } = await open('lead', { height: 1000 });

  await go(page, '/items/milestone/new?reform=RA1');
  await shot(page, '50-add-record', [
    { n: 1, on: page.locator('main a', { hasText: /^Workstream$/ }), to: page.locator('main a', { hasText: /^Milestone$/ }), at: 'tl' },
    { n: 2, on: '#f-parent', at: 'l' },
    { n: 3, on: '#f-name', at: 'l' },
    { n: 4, on: '#f-owner_institution', at: 'l' },
  ]);
  await scrollTo(page, page.getByTestId('record-send'), 820);
  await shot(page, '51-add-record-send', [{ n: 1, on: page.getByTestId('record-send'), at: 'l' }], { rect: { x: 0, y: 560, width: 1280, height: 440 } });

  await go(page, '/records/risk/new');
  await shot(page, '52-add-risk', [
    { n: 1, on: '[data-testid="record-reforms"]', at: 'tl' },
    { n: 2, on: page.getByLabel('Description'), at: 'l' },
    { n: 3, on: page.getByLabel('Category'), to: page.getByLabel('Status'), at: 'l' },
  ]);
  await scrollTo(page, page.getByText('How likely and how serious').first(), 80);
  await shot(page, '53-add-risk-lower', [
    { n: 1, on: page.getByLabel('Likelihood (1 to 5)'), to: page.getByLabel('Impact after mitigation'), at: 'tl' },
    { n: 2, on: page.getByLabel('Mitigation'), to: page.getByLabel('Review date'), at: 'tl' },
    { n: 3, on: page.getByTestId('record-send'), at: 'l' },
  ]);

  await go(page, '/records/decision/new');
  await shot(page, '54-record-decision', [
    { n: 1, on: '[data-testid="record-reforms"]', at: 'tl' },
    { n: 2, on: page.getByLabel('Summary'), to: page.getByLabel('Type of decision'), at: 'tl' },
  ]);
  await scrollTo(page, page.getByText('Main follow-up').first(), 80);
  await shot(page, '55-record-decision-lower', [
    { n: 1, on: page.getByLabel('Follow-up action'), to: page.getByLabel('Follow-up due'), at: 'tl' },
    { n: 2, on: '[data-testid="more-actions"]', at: 'tl' },
    { n: 3, on: '[data-testid="add-action"]', at: 'r' },
  ]);

  await page.setViewportSize({ width: 1280, height: 860 });
  await go(page, '/records/reform/RA1');
  await shot(page, '56-reform-details', [
    { n: 1, on: page.getByLabel('Name in English'), to: page.getByLabel('Scope note'), at: 'tl' },
    { n: 2, on: page.getByRole('button', { name: 'Send for approval' }), at: 'l' },
  ]);
  await ctx.close();
}
