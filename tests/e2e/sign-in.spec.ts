// Build step 3 acceptance: sign-in by magic link, the allowlist, MFA for admins, the language
// preference saved per user, and sign-out.
import { spawnSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { countEmailsTo, createAccount, freshTotp, signIn, signInLinkFor, unlistedEmail } from './helpers';

test('a listed person signs in with a magic link and lands on the page they asked for', async ({ page }) => {
  const email = await createAccount('contributor', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });

  await page.goto('/account');
  await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount$/);

  const before = await countEmailsTo(email);
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send me a sign-in link' }).click();
  await expect(page.getByText(`If ${email} is registered`)).toBeVisible();

  await page.goto(await signInLinkFor(email, before));
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId('role')).toHaveText('Contributor');
  await expect(page.getByTestId('reforms')).toHaveText('RA1');
});

test('an unlisted email gets the same message and no email', async ({ page }) => {
  const email = unlistedEmail('stranger');
  await page.goto('/sign-in');
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send me a sign-in link' }).click();
  await expect(page.getByText(`If ${email} is registered`)).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await countEmailsTo(email)).toBe(0);
});

test('a sign-in link works once', async ({ page, browser }) => {
  const email = await createAccount('once', { role: 'viewer_internal' });
  await page.goto('/sign-in');
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send me a sign-in link' }).click();
  const link = await signInLinkFor(email);
  await page.goto(link);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('account-menu')).toBeVisible();

  const other = await browser.newPage();
  await other.goto(link);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other.getByRole('alert')).toHaveText(/expired or has already been used/);
  await other.close();
});

test('the language choice is saved to the profile and follows the person to a new device', async ({ page, browser }) => {
  const email = await createAccount('language', { role: 'reform_lead', scope: [{ reformId: 'RA2', canApprove: true }] });
  await signIn(page, email);
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');

  const laptop = await browser.newContext({ locale: 'en-GB' });
  const second = await laptop.newPage();
  await signIn(second, email);
  await expect(second.locator('html')).toHaveAttribute('lang', 'fr');
  await second.goto('/account');
  await expect(second.getByTestId('role')).toHaveText('Responsable de réforme');
  await laptop.close();
});

test('an admin must set up and then use an authenticator app', async ({ page }) => {
  // The second sign-in may wait up to 30 s for the next code, as a person would.
  test.setTimeout(90_000);
  const email = await createAccount('admin', { role: 'programme_admin' });
  await signIn(page, email);

  await expect(page).toHaveURL(/\/auth\/mfa/);
  await page.goto('/account');
  await expect(page).toHaveURL(/\/auth\/mfa\?next=%2Faccount$/);

  await page.getByRole('button', { name: 'Start set-up' }).click();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('6-digit code').fill('000000');
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('alert')).toHaveText(/That code is not right/);

  const first = await freshTotp(secret);
  await page.getByLabel('6-digit code').fill(first);
  await page.getByRole('button', { name: 'Confirm' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId('role')).toHaveText('Programme administrator');

  await page.getByTestId('account-menu').locator('summary').click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, email);
  await expect(page.getByRole('heading', { name: 'Enter your code' })).toBeVisible();
  await page.getByLabel('6-digit code').fill(await freshTotp(secret, first));
  await page.getByRole('button', { name: 'Confirm' }).click();
  // Signed-in people land on the Executive view (decision 40).
  await expect(page).toHaveURL(/\/executive$/);
  await expect(page.getByTestId('account-menu')).toBeVisible();
});

test('signing out ends the session', async ({ page }) => {
  const email = await createAccount('signout', { role: 'viewer_internal' });
  await signIn(page, email);
  await page.getByTestId('account-menu').locator('summary').click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await page.goto('/account');
  await expect(page).toHaveURL(/\/sign-in/);
});

test('going round the app to Supabase directly does not get an unlisted email a link', async () => {
  const email = unlistedEmail('direct');
  const response = await fetch(`${process.env.SUPABASE_URL}/auth/v1/otp`, {
    method: 'POST',
    headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY ?? '', 'content-type': 'application/json' },
    body: JSON.stringify({ email, create_user: true }),
  });
  expect(response.ok).toBe(false);
  await new Promise((resolve) => setTimeout(resolve, 2000));
  expect(await countEmailsTo(email)).toBe(0);
});

// npm run users:link (decision 88): a one-time link made by an admin, with no email sent.
test('an admin-made sign-in link signs the person in once, and nobody unlisted gets one', async ({ page, browser }) => {
  const email = await createAccount('link', { role: 'viewer_internal' });
  const run = (address: string) => spawnSync('npx', ['tsx', 'scripts/users-link.ts', '--email', address], { encoding: 'utf8' });

  const made = run(email);
  expect(made.status, made.stderr).toBe(0);
  const href = /https?:\/\/\S+\/auth\/confirm\?token_hash=[\w-]+&type=email/.exec(made.stdout)?.[0];
  expect(href).toBeTruthy();
  expect(await countEmailsTo(email)).toBe(0);

  const link = new URL(href!);
  await page.goto(link.pathname + link.search);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByTestId('account-menu')).toBeVisible();

  const other = await browser.newPage();
  await other.goto(link.pathname + link.search);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await expect(other.getByRole('alert')).toHaveText(/expired or has already been used/);
  await other.close();

  const refused = run(unlistedEmail('link'));
  expect(refused.status).toBe(1);
  expect(refused.stderr).toMatch(/may not sign in/);
});
