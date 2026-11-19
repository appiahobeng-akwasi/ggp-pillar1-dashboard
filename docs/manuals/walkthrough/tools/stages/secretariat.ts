// Bulk upload, entering an update for someone else, and review packs, as an administrator.
import { workbook } from '../../../../../tests/support/workbooks';
import { go, open, scrollTo, shot, L, PEOPLE, K } from '../lib';

export default async function secretariat(): Promise<void> {
  const { page, ctx } = await open('admin', { height: 900 });

  await go(page, '/uploads/new');
  await shot(page, '60-bulk-upload', [
    { n: 1, on: '[data-testid="template-download"]', at: 'l' },
    { n: 2, on: page.locator('input[type="file"]'), at: 'l', pad: 8 },
    { n: 3, on: page.getByRole('button', { name: L('Upload and check') }), at: 'r' },
  ]);
  // One row that passes and one with a value the lists do not have.
  const file = workbook({
    sheets: {
      Milestones: [
        { milestone_id: 'MS-006', status: 'on_track', next_action: 'Share the reviewed microinsurance text with ARCA.' },
        { milestone_id: 'MS-007', status: 'finished', next_action: 'Agree the validation date with ARCA.' },
      ],
    },
  });
  // Sent with the plain form (no script), so the file goes straight to the checks and the guide
  // needs no file store of its own.
  const plain = await open('admin', { script: false });
  await plain.page.goto(page.url());
  await plain.page.locator('input[type="file"]').setInputFiles({ name: 'ra2-milestones.xlsx', mimeType: 'application/octet-stream', buffer: file });
  await plain.page.getByRole('button', { name: L('Upload and check') }).click();
  await plain.page.waitForURL(/\/uploads\/[0-9a-f-]{36}$/);
  const preview = new URL(plain.page.url()).pathname;
  await plain.ctx.close();
  await go(page, preview);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await shot(page, '61-bulk-preview', [
    { n: 1, on: '[data-testid="summary"]', at: 'tl' },
    { n: 2, on: '[data-testid="fix-rows"]', at: 'r' },
    { n: 3, on: page.getByRole('link', { name: L('Download the list of problems (CSV)') }), to: page.getByRole('link', { name: L('Upload a corrected file') }), at: 'bl' },
    { n: 4, on: page.locator('.cell-red').first(), at: 'tr' },
    { n: 5, on: page.getByRole('button', { name: L('Save fixes and check again') }), at: 'r' },
  ]);
  await page.setViewportSize({ width: 1280, height: 900 });

  await go(page, '/on-behalf');
  await page.getByLabel(L('Person')).selectOption({ label: PEOPLE.focal }).catch(async () => {
    console.log('  person options:', await page.getByLabel(L('Person')).locator('option').allTextContents());
  });
  await page.getByRole('button', { name: L('Show their items') }).click();
  await page.waitForLoadState('networkidle');
  await shot(page, '63-on-behalf', [
    { n: 1, on: '[data-testid="nav-work"] a[href="/on-behalf"]', at: 'r' },
    { n: 2, on: page.getByLabel(L('Person')), at: 'bl' },
    { n: 3, on: page.getByRole('button', { name: L('Show their items') }), at: 'r' },
    { n: 4, on: page.locator('main a[href*="/items/"]').first(), at: 'l' },
  ], { rect: { x: 0, y: 0, width: 1280, height: 520 } });
  await page.locator('main a[href*="/items/"]').first().click();
  await page.waitForLoadState('networkidle');
  await page.locator('#ob-channel').selectOption({ index: 1 });
  await scrollTo(page, page.getByRole('heading', { name: L('Update this item') }), 70);
  await shot(page, '64-on-behalf-card', [
    { n: 1, on: '#ob-channel', to: '#ob-date', at: 'tl' },
    { n: 2, on: '#ob-note', at: 'tl' },
    { n: 3, on: '#instruction-file', at: 'l', pad: 8 },
  ]);

  await go(page, '/reviews');
  await page.getByLabel(K('reviews.type'), { exact: true }).selectOption('monthly_pillar_review');
  await page.getByLabel(K('reviews.review_date')).fill('2026-11-27');
  await shot(page, '65-reviews', [
    { n: 1, on: page.getByLabel(K('reviews.type'), { exact: true }), to: page.getByLabel(K('reviews.review_date')), at: 'tl' },
    { n: 2, on: page.getByRole('button', { name: L('Prepare the pack') }), at: 'r' },
  ]);
  await page.getByRole('button', { name: L('Prepare the pack') }).click();
  await page.waitForLoadState('networkidle');
  await shot(page, '66-review-pack', [
    { n: 1, on: '[data-testid="prepared"]', at: 'l', pad: 6 },
    { n: 2, on: page.getByRole('link', { name: L('Print or save as PDF') }), to: page.getByRole('link', { name: L('Download the file') }), at: 'r' },
    { n: 3, on: page.getByRole('heading', { name: `1. ${K('reviews.prepare')}` }), at: 'l' },
  ]);
  await ctx.close();
}
