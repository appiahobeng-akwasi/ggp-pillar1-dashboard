// What each reform delivers and needs (decisions 112 and 118): what all reforms share said once in
// a band, then a compact column per reform with its own outcomes, the risks that constrain it and
// who leads it; each chip links to its detail. The reform filter narrows it to one reform, with
// nothing shared.
import { expect, test } from '@playwright/test';
import { addIndicator, addRisk, addRows, createAccount, keepRows, query, removeTestRecords, signIn } from './helpers';

// Records of this file's own: indicators O9.1 to O9.3, risks RK-812 and RK-813, three who-does-what rows.
test.afterEach(removeTestRecords);

test('Portfolio says what all reforms share once, then what is particular to each', async ({ page }) => {
  // Two outcomes every reform links to, each with a programme figure, and one that is RA1's alone.
  await addIndicator('O9.1', ['RA1', 'RA2', 'RA3'], { target_y1: 2 }, 1);
  await addIndicator('O9.2', ['RA1', 'RA2', 'RA3'], { target_y1: 2 }, 4);
  await addIndicator('O9.3', ['RA1'], { target_y1: 2 }, 1);
  // The same party is informed on all three reforms.
  await addRows(
    'governance_raci',
    'raci_id',
    ['RA1', 'RA2', 'RA3'].map((reform) => ({ raci_id: `E2E-${reform}`, reform_id: reform, activity: `Test activity for ${reform}`, informed: 'Programme Director' })),
  );
  // RA1 is led by two named institutions, and has a delivery-capacity risk; RA3 has a stakeholder risk.
  await keepRows('reforms', 'reform_id', ['RA1']);
  await query("update reforms set lead_institutions = 'ANAT / MINAGRI' where reform_id = 'RA1'");
  const capacity = await addRisk('RK-812', ['RA1'], { category: 'delivery_capacity', likelihood: 3, impact: 4 });
  const stakeholder = await addRisk('RK-813', ['RA3'], { category: 'stakeholder', likelihood: 3, impact: 3 });
  // RA2 has no open risk of the three kinds that constrain delivery: any it has is closed for this test.
  const constraining = (
    await query<{ risk_id: string }>(
      `select distinct k.risk_id from risks k join risk_links l using (risk_id)
        where l.object_type = 'reform' and l.object_id = 'RA2' and k.status <> 'closed' and k.category in ('financial', 'delivery_capacity', 'stakeholder')`,
    )
  ).map((r) => r.risk_id);
  if (constraining.length > 0) {
    await keepRows('risks', 'risk_id', constraining);
    await query("update risks set status = 'closed' where risk_id = any($1::text[])", [constraining]);
  }

  await signIn(page, await createAccount('outlookviewer', { role: 'viewer_internal' }));
  await page.goto('/portfolio');
  const outlook = page.getByTestId('outlook');

  // Shared once: the outcomes every reform links to, with the programme figure and Year 1 target.
  const shared = page.getByTestId('outlook-shared');
  await expect(shared).toContainText('Shared by all 3 reforms');
  await expect(shared.locator('[data-indicator="O9.1"]')).toHaveAccessibleName(/Programme total .* Year 1 target 2/);
  await expect(shared.locator('[data-indicator="O9.2"]')).toContainText('4 of 2');
  await expect(shared).toContainText('Informed');
  await expect(outlook.locator('li[data-reform] [data-indicator="O9.1"]')).toHaveCount(0);

  // One column per reform, with only what is particular to it.
  await expect(outlook.locator('li[data-reform]')).toHaveCount(3);
  const ra1 = outlook.locator('li[data-reform="RA1"]');
  await expect(ra1.locator('[data-block="benefits"] [data-indicator="O9.3"]')).toBeVisible();
  await expect(ra1.locator(`[data-block="constraints"] [data-risk="${capacity.id}"]`)).toHaveAccessibleName(/Delivery capacity/);
  await expect(ra1.locator('[data-block="stakeholders"] .tag')).toContainText(['ANAT', 'MINAGRI']);
  await expect(outlook.locator('li[data-reform="RA2"] [data-block="constraints"]')).toContainText('No open financial, delivery-capacity or stakeholder risk.');
  // Stakeholder risks constrain delivery too.
  await expect(outlook.locator(`li[data-reform="RA3"] [data-block="constraints"] [data-risk="${stakeholder.id}"]`)).toBeVisible();

  // A chip opens its detail.
  await ra1.locator(`[data-risk="${capacity.id}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/risks\\?risk=${capacity.id}$`));

  // One reform: nothing is shared, everything is in its column.
  await page.goto('/portfolio?reform=RA2');
  await expect(page.getByTestId('outlook-shared')).toHaveCount(0);
  await expect(page.getByTestId('outlook').locator('li[data-reform]')).toHaveCount(1);
  await expect(page.locator('li[data-reform="RA2"] [data-indicator="O9.1"]')).toBeVisible();
});
