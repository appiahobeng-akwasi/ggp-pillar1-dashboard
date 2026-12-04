// Decision 207: the update card lays its fields side by side, tints each one as filled or still
// needed (as the checks say, never a list of its own), warns before sending with needed fields
// empty, and makes those fields pulse.
import { expect, test, type Page } from '@playwright/test';
import { addMilestone, chooseApprover, createAccount, query, removeTestRecords, signIn } from './helpers';

// Milestones of this file's own: MS-857 and MS-858, in RA1.
test.afterEach(removeTestRecords);

const tile = (page: Page, field: string) => page.locator(`.field[data-field="${field}"]`);
const submissions = async (email: string) =>
  (await query<{ n: number }>('select count(*)::int as n from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1', [email]))[0]!.n;

test('the card shows what is filled and what is still needed, warns before sending, and the gaps pulse', async ({ page }) => {
  const email = await createAccount('fill', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  // Delayed, with no next action, nothing on what is blocking it, and no new date.
  await addMilestone('MS-857', 'RA1', email, { status: 'delayed', planned_date: '2027-06-30', evidence_confidence: 'medium' });
  // The tests run with reduced motion unless they ask otherwise (playwright.config.ts).
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await signIn(page, email);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/items/milestone/MS-857');

  // As it opens: the gaps in red with a word that says so, the rest green.
  await expect(tile(page, 'next_action')).toHaveAttribute('data-fill', 'missing');
  await expect(tile(page, 'blocker')).toHaveAttribute('data-fill', 'missing');
  await expect(tile(page, 'forecast_date')).toHaveAttribute('data-fill', 'missing');
  await expect(tile(page, 'status')).toHaveAttribute('data-fill', 'filled');
  await expect(tile(page, 'next_action').locator('.tag-missing')).toBeVisible();
  await expect(tile(page, 'next_action').locator('.tag-missing')).toHaveText('Needed');
  await expect(page.getByLabel('Next action')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('[data-tally-for="card.section_next"]')).toContainText('2 needed');

  // Side by side on a wide screen: the status and the new expected date share a row.
  const status = (await tile(page, 'status').boundingBox())!;
  const forecast = (await tile(page, 'forecast_date').boundingBox())!;
  expect(Math.abs(status.y - forecast.y)).toBeLessThan(2);
  expect(forecast.x).toBeGreaterThan(status.x);

  // Typing turns a field green.
  await page.getByLabel('What is blocking or delaying it').fill('Waiting for the minister');
  await expect(tile(page, 'blocker')).toHaveAttribute('data-fill', 'filled');
  await expect(page.locator('[data-tally-for="card.section_next"]')).toContainText('1 needed');

  // Sending with needed fields empty: a warning that names them, and nothing is sent.
  await chooseApprover(page);
  await page.getByRole('button', { name: 'Send for approval' }).click();
  const warning = page.getByTestId('gaps-dialog');
  await expect(warning).toBeVisible();
  await expect(warning.getByRole('listitem')).toHaveText(['New expected date', 'Next action']);
  await warning.getByRole('button', { name: 'Fill them in' }).click();
  await expect(warning).toBeHidden();
  expect(await submissions(email)).toBe(0);

  // The gaps pulse, and the person is taken to the first.
  await expect(tile(page, 'forecast_date')).toHaveAttribute('data-pulse', '');
  await expect(tile(page, 'next_action')).toHaveAttribute('data-pulse', '');
  await expect(page.getByLabel('New expected date')).toBeFocused();
  expect(await tile(page, 'next_action').evaluate((el) => getComputedStyle(el, '::after').animationName)).toBe('field-ring');

  // Filling a field stops its pulse.
  await page.getByLabel('Next action').fill('Meet the minister');
  await expect(tile(page, 'next_action')).toHaveAttribute('data-fill', 'filled');
  await expect(tile(page, 'next_action')).not.toHaveAttribute('data-pulse');

  // With everything needed there, Send for approval sends straight away.
  await page.getByLabel('New expected date').fill('2027-09-30');
  await chooseApprover(page);
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByTestId('sent')).toBeVisible();
  expect(await submissions(email)).toBe(1);
});

test('with reduced motion nothing pulses but the ring is there, and on a phone the fields stack', async ({ page }) => {
  const email = await createAccount('cardcalm', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await addMilestone('MS-858', 'RA1', email, { status: 'delayed', planned_date: '2027-06-30', evidence_confidence: 'medium' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 800 });
  await signIn(page, email);
  await page.goto('/items/milestone/MS-858');

  // One field to a row on a phone.
  const status = (await tile(page, 'status').boundingBox())!;
  const forecast = (await tile(page, 'forecast_date').boundingBox())!;
  expect(Math.abs(status.x - forecast.x)).toBeLessThan(2);
  expect(forecast.y).toBeGreaterThan(status.y);

  await chooseApprover(page);
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await page.getByTestId('gaps-dialog').getByRole('button', { name: 'Fill them in' }).click();
  const ring = await tile(page, 'next_action').evaluate((el) => {
    const after = getComputedStyle(el, '::after');
    return { animation: after.animationName, opacity: after.opacity };
  });
  expect(ring).toEqual({ animation: 'none', opacity: '0.6' });

  // Send anyway: the server answers, as before (here, that nothing was changed).
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await page.getByTestId('gaps-dialog').getByRole('button', { name: 'Send anyway' }).click();
  await expect(page.locator('#card-status')).toContainText('You have not changed anything');
});
