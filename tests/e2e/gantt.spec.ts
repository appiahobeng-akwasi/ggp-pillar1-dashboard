// The Gantt chart (decision 204): one reform's workstreams, instruments and milestones by month,
// programme-wide milestones on a chart of their own, French, and what a counterpart may see.
// Records of this file's own: workstream WS-RA3-87, instrument DL-RA3-870 and milestones MS-805 to
// MS-807.
import { expect, test } from '@playwright/test';
import { addInstrument, addMilestone, addWorkstream, createAccount, removeTestRecords, signIn } from './helpers';

test.afterEach(removeTestRecords);

test('a reform on the chart: its workstream, instrument and milestones, a moved milestone, items under no deliverable, and the programme apart', async ({ page }) => {
  const ws = await addWorkstream('WS-RA3-87', 'RA3');
  const instrument = await addInstrument('DL-RA3-870', ws.id);
  // Planned for March, now forecast for the end of April: a hollow diamond marks March.
  const moved = await addMilestone('MS-805', 'RA3', null, { deliverable_id: instrument.id, planned_date: '2027-03-15', forecast_date: '2027-04-30', status: 'at_risk' });
  const loose = await addMilestone('MS-806', 'RA3', null, { planned_date: '2027-02-01' });
  const programme = await addMilestone('MS-807', null, null, { planned_date: '2027-05-01' });

  await signIn(page, await createAccount('ganttviewer', { role: 'viewer_internal' }));
  await page.goto('/gantt?reform=RA3');
  await expect(page.getByRole('heading', { name: 'Gantt chart', level: 1 })).toBeVisible();
  await expect(page.locator('#reform')).toHaveValue('RA3');
  const chart = page.getByTestId('gantt');
  for (const id of [ws.id, instrument.id, moved.id, loose.id]) await expect(chart.locator(`tr[data-id="${id}"]`)).toHaveCount(1);
  // The milestone sits under its instrument, which sits under its workstream.
  const order = await chart.locator('tbody tr[data-id]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-id')));
  expect(order.indexOf(ws.id)).toBeLessThan(order.indexOf(instrument.id));
  expect(order.indexOf(instrument.id)).toBeLessThan(order.indexOf(moved.id));
  const row = chart.locator(`tr[data-id="${moved.id}"]`);
  await expect(row.getByRole('link', { name: moved.name })).toHaveAttribute('href', `/items/milestone/${moved.id}`);
  await expect(row.locator('path.planned')).toHaveCount(1);
  await expect(row.getByRole('img')).toHaveAttribute('aria-label', /Rating: \w+\..*Planned for/);
  // The rating is named in words, not left to the colour of the diamond.
  await expect(row.locator('.rag')).toHaveCount(1);
  // A milestone under no deliverable comes after its own heading.
  await expect(chart.getByRole('rowheader', { name: 'Not under a deliverable' })).toBeVisible();
  // Programme-wide milestones are never under a reform.
  await expect(chart.locator(`tr[data-id="${programme.id}"]`)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'How to read the chart' })).toBeVisible();

  await page.locator('#reform').selectOption('programme');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/\/gantt\?reform=programme$/);
  await expect(page.getByText('Programme-wide milestones belong to no reform, so they have a chart of their own.')).toBeVisible();
  await expect(page.getByTestId('gantt').locator(`tr[data-id="${programme.id}"]`)).toHaveCount(1);
  await expect(page.getByTestId('gantt').locator(`tr[data-id="${moved.id}"]`)).toHaveCount(0);

  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Diagramme de Gantt', level: 1 })).toBeVisible();
});

test('a counterpart charts only their own reforms (row-level security)', async ({ page }) => {
  const ws = await addWorkstream('WS-RA3-87', 'RA3');
  await signIn(page, await createAccount('ganttcp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/gantt?reform=RA3');
  // RA3 is not theirs, so it is not offered and its chart is not drawn: the page falls back to RA1.
  await expect(page.locator('#reform option[value="RA3"]')).toHaveCount(0);
  await expect(page.locator('#reform')).toHaveValue('RA1');
  await expect(page.locator(`tr[data-id="${ws.id}"]`)).toHaveCount(0);
});
