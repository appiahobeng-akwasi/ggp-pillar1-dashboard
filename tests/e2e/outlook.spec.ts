// What each reform delivers and needs (decisions 112 and 118): what all reforms share said once in
// a band, then a compact column per reform with its own outcomes, the risks that constrain it and
// who leads it; each chip links to its detail. The reform filter narrows it to one reform, with
// nothing shared.
import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './helpers';

test('Portfolio says what all reforms share once, then what is particular to each', async ({ page }) => {
  await signIn(page, await createAccount('outlookviewer', { role: 'viewer_internal' }));
  await page.goto('/portfolio');
  const outlook = page.getByTestId('outlook');

  // Shared once: the outcomes every reform links to, with the programme figure and Year 1 target.
  const shared = page.getByTestId('outlook-shared');
  await expect(shared).toContainText('Shared by all 3 reforms');
  await expect(shared.locator('[data-indicator="O1.1"]')).toHaveAccessibleName(/Programme total .* Year 1 target 2/);
  await expect(shared.locator('[data-indicator="O1.2"]')).toContainText('4 of 2');
  await expect(shared).toContainText('Informed');
  await expect(outlook.locator('li[data-reform] [data-indicator="O1.1"]')).toHaveCount(0);

  // One column per reform, with only what is particular to it.
  await expect(outlook.locator('li[data-reform]')).toHaveCount(3);
  const ra1 = outlook.locator('li[data-reform="RA1"]');
  await expect(ra1.locator('[data-block="benefits"] [data-indicator="O1.3"]')).toBeVisible();
  await expect(ra1.locator('[data-block="constraints"] [data-risk="RK-102"]')).toHaveAccessibleName(/Delivery capacity/);
  await expect(ra1.locator('[data-block="stakeholders"] .tag')).toContainText(['ANAT', 'MINAGRI']);
  await expect(outlook.locator('li[data-reform="RA2"] [data-block="constraints"]')).toContainText('No open financial, delivery-capacity or stakeholder risk.');
  // Stakeholder risks constrain delivery too.
  await expect(outlook.locator('li[data-reform="RA3"] [data-block="constraints"] [data-risk="RK-105"]')).toBeVisible();

  // A chip opens its detail.
  await ra1.locator('[data-risk="RK-102"]').click();
  await expect(page).toHaveURL(/\/risks\?risk=RK-102$/);

  // One reform: nothing is shared, everything is in its column.
  await page.goto('/portfolio?reform=RA2');
  await expect(page.getByTestId('outlook-shared')).toHaveCount(0);
  await expect(page.getByTestId('outlook').locator('li[data-reform]')).toHaveCount(1);
  await expect(page.locator('li[data-reform="RA2"] [data-indicator="O1.1"]')).toBeVisible();
});
