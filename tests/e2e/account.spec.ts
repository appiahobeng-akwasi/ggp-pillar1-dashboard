// My account (decision 99): a profile header and three cards; preferences saved together;
// the sidebar choice adds the hide button; security says how you sign in.
import { expect, test } from '@playwright/test';
import { createAccount, query, signIn, signInAdmin } from './helpers';

test('My account: profile, preferences saved together, and sign-in and security', async ({ page }) => {
  const email = await createAccount('account', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }, { reformId: 'RA2', canApprove: false }] });
  await signIn(page, email);
  await page.goto('/account');

  await expect(page.getByTestId('profile')).toContainText(email);
  await expect(page.getByTestId('role')).toHaveText('Contributor');
  await expect(page.getByTestId('reforms').locator('[data-reform-chip]')).toHaveCount(2);
  await expect(page.getByText('To change your name, role or reforms, ask a programme administrator.')).toBeVisible();
  await expect(page.getByTestId('two-step')).toHaveText('Not required for your role');

  // No hide button until the person chooses it.
  await expect(page.locator('[data-sidebar-toggle]')).toHaveCount(0);

  const prefs = page.getByTestId('preferences');
  await prefs.getByRole('radio', { name: 'Allow me to hide and show it' }).check();
  await prefs.getByRole('switch', { name: 'Send me a daily email when items need my attention' }).uncheck();
  await prefs.getByRole('radio', { name: 'Français' }).check();
  await prefs.getByRole('button', { name: 'Save preferences' }).click();

  await expect(page.getByTestId('saved')).toHaveText('Vos préférences sont enregistrées.');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  const [row] = await query<{ email_reminders: boolean; sidebar_behavior: string; preferred_language: string }>(
    'select email_reminders, sidebar_behavior, preferred_language from people where email = $1',
    [email],
  );
  expect(row).toEqual({ email_reminders: false, sidebar_behavior: 'collapsible', preferred_language: 'fr' });

  // The hide button now hides the sidebar, and the choice survives a page load.
  const toggle = page.locator('[data-sidebar-toggle]');
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(page.locator('#menu')).toBeHidden();
  await page.reload();
  await expect(page.locator('#menu')).toBeHidden();
  await page.locator('[data-sidebar-toggle]').click();
  await expect(page.locator('#menu')).toBeVisible();

  // Signing out from the security card.
  await page.getByTestId('security').getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('My account for an administrator: all reforms, two-step sign-in on; no sideways scrolling on a phone', async ({ page }) => {
  await signInAdmin(page, await createAccount('accountadmin', { role: 'programme_admin' }));
  await page.goto('/account');
  await expect(page.getByTestId('reforms')).toHaveText('All reforms');
  await expect(page.getByTestId('two-step')).toHaveText('On, with an authenticator app');

  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
