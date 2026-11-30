// The Help page (/help): the quick guide inside the dashboard, in English and French, cut to the
// reader's role. It opens from the Help menu (and, on a phone, from the account menu). It reads no
// records, so these tests add none.
import { expect, test } from '@playwright/test';
import { createAccount, signIn, signInAdmin } from './helpers';

test('the guide opens from the Help menu, reads in French, and shows a contributor only what they can do', async ({ page }) => {
  await signIn(page, await createAccount('helpcontrib', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] }));
  await page.goto('/executive');
  await page.getByTestId('help-menu').locator('summary').click();
  await page.getByTestId('help-guide-link').click();
  await expect(page).toHaveURL(/\/help$/);
  const guide = page.getByTestId('help-page');
  await expect(guide.getByRole('heading', { level: 1, name: 'Using the dashboard' })).toBeVisible();
  await expect(page.getByTestId('help-role')).toContainText('You are signed in as Contributor');

  // What a contributor does: change a record and send it. The names are the buttons' own.
  const tasks = page.getByTestId('help-tasks');
  await expect(tasks.locator('[data-task="change"]')).toContainText('Send for approval');
  await expect(tasks.locator('[data-task="confirm"]')).toContainText('Nothing changed: confirm it is still accurate');
  await expect(page.getByTestId('help-how')).toContainText('You need 80 out of 100');
  // What a contributor does not do is not there at all: approving, adding a user, bulk upload.
  await expect(page.getByTestId('help-users')).toHaveCount(0);
  for (const id of ['approve', 'users', 'on_behalf', 'bulk', 'risk', 'decision']) await expect(tasks.locator(`[data-task="${id}"]`)).toHaveCount(0);
  await expect(guide).not.toContainText('Add a user');
  await expect(guide.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  // Programme staff see every role, with their own marked.
  await expect(page.getByTestId('help-roles').locator('tbody tr')).toHaveCount(7);
  // The stage glossary (decisions 176 and 184): seven stages, the last implementation and institutionalisation.
  await expect(page.getByTestId('help-stages').locator('tbody tr')).toHaveCount(7);
  await expect(page.getByTestId('help-stages').locator('tr[data-stage="implementation"]')).toContainText('7. Implementation and institutionalisation');
  await expect(page.getByTestId('help-stages').locator('tr[data-stage="institutionalised"]')).toHaveCount(0);
  await expect(page.getByTestId('help-roles').locator('[data-role="contributor"]')).toContainText('Your role');
  // "On this page" jumps to a section; a page name in the text is a link to that page.
  await guide.getByRole('link', { name: 'What do you want to do?' }).click();
  await expect(page).toHaveURL(/#help-tasks$/);
  await expect(tasks.locator('[data-task="pathway"]').getByRole('link', { name: 'Pathway' })).toHaveAttribute('href', '/pathway');

  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(guide.getByRole('heading', { level: 1, name: 'Utiliser le tableau de bord' })).toBeVisible();
  await expect(page.getByTestId('help-role')).toContainText('Point focal');
  await expect(tasks.locator('[data-task="change"]')).toContainText('Envoyer pour approbation');
  await expect(guide.getByRole('heading', { level: 2, name: 'Que voulez-vous faire ?' })).toBeVisible();
  await expect(page.getByTestId('help-users')).toHaveCount(0);
  // The Help menu's link is in French too.
  await page.getByTestId('help-menu').locator('summary').click();
  await expect(page.getByTestId('help-guide-link')).toContainText('Comment utiliser le tableau de bord');
});

test('an administrator is shown everything, with how to add a user', async ({ page }) => {
  await signInAdmin(page, await createAccount('helpadmin', { role: 'programme_admin' }));
  await page.goto('/help');
  await expect(page.getByTestId('help-tasks').locator('tbody tr')).toHaveCount(18);
  await expect(page.getByTestId('help-signin')).toContainText('6-digit code');
  const users = page.getByTestId('help-users');
  await expect(users.getByRole('heading', { name: 'Adding a user', exact: true })).toBeVisible();
  await expect(users.getByRole('link', { name: 'Add a user' })).toHaveAttribute('href', '/admin/users?add=1');
  await expect(users.locator('tbody tr')).toHaveCount(6);
  await expect(users.locator('[data-grant="reform_lead"]')).toContainText('Programme staff');
  await expect(users.locator('[data-grant="reform_lead"]')).toContainText('Edit and approve on each reform they approve for');
  await expect(users.locator('[data-grant="viewer_counterpart"]')).toContainText('Institution (government counterpart)');
  await expect(users).toContainText('has 48 hours to do it for the first time');
  await expect(page.getByTestId('help-tasks').locator('[data-task="approve"]')).toContainText('Return for changes');
});

test('a government counterpart is shown their own views and role, and no staff page by name', async ({ page }) => {
  await signIn(page, await createAccount('helpcp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/help');
  const guide = page.getByTestId('help-page');
  await expect(guide.getByRole('heading', { level: 2, name: 'What your role sees and does' })).toBeVisible();
  await expect(page.getByTestId('help-roles').locator('tbody tr')).toHaveCount(1);
  await expect(page.getByTestId('help-roles')).toContainText('Your reforms only');
  await expect(page.getByTestId('help-tasks').locator('tbody tr')).toHaveCount(6);
  await expect(page.getByTestId('help-tasks').locator('[data-task="risks"]')).toContainText('You see your reforms only.');
  await expect(page.getByTestId('help-how')).toHaveCount(0);
  await expect(page.getByTestId('help-users')).toHaveCount(0);
  for (const name of ['Portfolio', 'MERL', 'Review', 'Bulk upload', 'Approvals', 'Add a user']) await expect(guide).not.toContainText(name);
  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(guide.getByRole('heading', { level: 1, name: 'Utiliser le tableau de bord' })).toBeVisible();
  for (const name of ['Portefeuille', 'Suivi-évaluation', 'MERL', 'Revue', 'Importation groupée', 'Approbations']) await expect(guide).not.toContainText(name);
});

test('on a phone the guide is under the account menu, and its tables read as blocks', async ({ browser }) => {
  const email = await createAccount('helpphone', { role: 'viewer_internal' });
  const desktop = await (await browser.newContext()).newPage();
  await signIn(desktop, email);
  const phone = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await phone.context().addCookies(await desktop.context().cookies());
  await phone.goto('/executive');
  await expect(phone.getByTestId('help-menu')).toBeHidden();
  await phone.getByTestId('account-menu').locator('summary').click();
  await phone.getByTestId('help-guide-link-phone').click();
  await expect(phone).toHaveURL(/\/help$/);
  await expect(phone.getByRole('heading', { level: 1, name: 'Using the dashboard' })).toBeVisible();
  // The three columns stack, so the table fits the screen without sideways scrolling.
  const table = phone.getByTestId('help-tasks').locator('table');
  await expect(table.locator('tbody tr').first()).toHaveCSS('display', 'block');
  expect((await table.boundingBox())!.width).toBeLessThanOrEqual(375);
});
