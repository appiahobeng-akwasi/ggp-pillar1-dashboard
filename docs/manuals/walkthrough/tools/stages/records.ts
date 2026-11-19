// Adding one record, a risk and a decision, and a reform's own details, as the reform lead.
import { go, open, scrollTo, shot, L, K, exactly } from '../lib';

export default async function records(): Promise<void> {
  const { page, ctx } = await open('lead', { height: 1000 });

  await go(page, '/items/milestone/new?reform=RA1');
  await shot(page, '50-add-record', [
    { n: 1, on: page.locator('main a', { hasText: exactly(K('items.type_workstream')) }), to: page.locator('main a', { hasText: exactly(K('items.type_milestone')) }), at: 'tl' },
    { n: 2, on: '#f-parent', at: 'l' },
    { n: 3, on: '#f-name', at: 'l' },
    { n: 4, on: '#f-owner_institution', at: 'l' },
  ]);
  await scrollTo(page, page.getByTestId('record-send'), 820);
  await shot(page, '51-add-record-send', [{ n: 1, on: page.getByTestId('record-send'), at: 'l' }], { rect: { x: 0, y: 560, width: 1280, height: 440 } });

  await go(page, '/records/risk/new');
  await shot(page, '52-add-risk', [
    { n: 1, on: '[data-testid="record-reforms"]', at: 'tl' },
    { n: 2, on: page.getByLabel(L('Description')), at: 'l' },
    { n: 3, on: page.getByLabel(L('Category')), to: page.getByLabel(L('Status')), at: 'l' },
  ]);
  await scrollTo(page, page.getByText(L('How likely and how serious')).first(), 80);
  await shot(page, '53-add-risk-lower', [
    { n: 1, on: page.getByLabel(L('Likelihood (1 to 5)')), to: page.getByLabel(L('Impact after mitigation')), at: 'tl' },
    { n: 2, on: page.getByLabel(L('Mitigation')), to: page.getByLabel(K('fields.review_date')), at: 'tl' },
    { n: 3, on: page.getByTestId('record-send'), at: 'l' },
  ]);

  await go(page, '/records/decision/new');
  await shot(page, '54-record-decision', [
    { n: 1, on: '[data-testid="record-reforms"]', at: 'tl' },
    { n: 2, on: page.getByLabel(L('Summary')), to: page.getByLabel(L('Type of decision')), at: 'tl' },
  ]);
  await scrollTo(page, page.getByText(L('Main follow-up')).first(), 80);
  await shot(page, '55-record-decision-lower', [
    { n: 1, on: page.getByLabel(L('Follow-up action')), to: page.getByLabel(K('fields.follow_up_due')), at: 'tl' },
    { n: 2, on: '[data-testid="more-actions"]', at: 'tl' },
    { n: 3, on: '[data-testid="add-action"]', at: 'r' },
  ]);

  await page.setViewportSize({ width: 1280, height: 860 });
  await go(page, '/records/reform/RA1');
  await shot(page, '56-reform-details', [
    { n: 1, on: page.getByLabel(L('Name in English')), to: page.getByLabel(L('Scope note')), at: 'tl' },
    { n: 2, on: page.getByRole('button', { name: L('Send for approval') }), at: 'l' },
  ]);
  await ctx.close();
}
