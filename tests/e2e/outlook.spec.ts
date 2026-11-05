// What each reform delivers and needs (decision 112): one card per reform on Portfolio, with
// benefits, constraints and stakeholders; the reform filter narrows it to one.
import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './helpers';

test('Portfolio shows what each reform delivers and needs, from the indicators, risks and who does what', async ({ page }) => {
  await signIn(page, await createAccount('outlookviewer', { role: 'viewer_internal' }));
  await page.goto('/portfolio');
  const outlook = page.getByTestId('outlook');
  await expect(outlook.locator(':scope > li[data-reform]')).toHaveCount(3);

  const ra1 = outlook.locator('li[data-reform="RA1"]');
  await expect(ra1.locator('[data-block="benefits"] [data-indicator="O1.1"]')).toContainText('Year 1 target 2');
  await expect(ra1.locator('[data-block="benefits"] [data-indicator="O1.1"]')).toContainText('Programme total');
  await expect(ra1.locator('[data-block="constraints"] [data-risk="RK-102"]')).toContainText('Delivery capacity');
  await expect(ra1.locator('[data-block="stakeholders"]')).toContainText('ANAT, MINAGRI');
  await expect(outlook.locator('li[data-reform="RA2"] [data-block="constraints"]')).toContainText('No open financial or delivery-capacity risk recorded.');
  await expect(outlook.locator('li[data-reform="RA3"] [data-block="stakeholders"] [data-risk="RK-105"]')).toBeVisible();

  await page.goto('/portfolio?reform=RA2');
  await expect(page.getByTestId('outlook').locator(':scope > li[data-reform]')).toHaveCount(1);
});
