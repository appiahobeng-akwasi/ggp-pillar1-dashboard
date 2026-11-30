// The seven-stage pathway (decision 184): Pathway shows seven stages for each reform, the seventh
// named "Implementation and institutionalisation" in English and "Mise en œuvre et
// institutionnalisation" in French, and no eighth stage anywhere.
import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './helpers';

test('Pathway shows seven stages, the seventh named in English and in French', async ({ page }) => {
  const viewer = await createAccount('pw7viewer', { role: 'viewer_internal' });
  await signIn(page, viewer);

  for (const reform of ['RA1', 'RA2', 'RA3']) {
    await page.goto(`/pathway?reform=${reform}`);
    const steps = page.locator(`[data-reform="${reform}"] .stepper [data-stage]`);
    await expect(steps).toHaveCount(7);
    expect(await steps.evaluateAll((all) => all.map((s) => s.getAttribute('data-stage')))).toEqual([
      'problem_identified',
      'reform_agreed',
      'technical_design',
      'consultation',
      'validation',
      'approval',
      'implementation',
    ]);
    await expect(steps.last().locator('.step-name')).toHaveText('Implementation and institutionalisation');
    await expect(steps.last().locator('.step-node')).toHaveText('7');
    await expect(page.locator('[data-stage="institutionalised"]')).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Institutionalised');
  }

  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  const steps = page.locator('[data-reform="RA3"] .stepper [data-stage]');
  await expect(steps).toHaveCount(7);
  await expect(steps.last().locator('.step-name')).toHaveText('Mise en œuvre et institutionnalisation');
  await expect(page.locator('main')).not.toContainText('Institutionnalisée');

  // The last step's panel says where it sits on the seven.
  await steps.last().locator('a.step-link').click();
  await expect(page.getByTestId('stage-facts')).toContainText('Étape 7 sur 7');
  await expect(page.getByTestId('side-panel').getByRole('heading', { level: 2 })).toHaveText(/^RA3 : Mise en œuvre et institutionnalisation/);
});
