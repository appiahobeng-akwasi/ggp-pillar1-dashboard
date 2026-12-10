// Build step 11 acceptance: the data quality page shows a rejected upload and its passing retry
// (spec 01 section 13, criterion 5); admins add, edit and turn off accounts; a super administrator
// resets an authenticator app; people see their own data quality; non-admins are kept out.
// Milestone of this file's own: MS-802 (RA2).
import { expect, test, type Browser, type Page } from '@playwright/test';
import { workbook } from '../support/workbooks';
import { addMilestone, countSignInEmailsTo, createAccount, emailSubjectsTo, query, removeTestRecords, RUN, signIn, signInAdmin, unlistedEmail } from './helpers';

test.afterEach(removeTestRecords);

async function newPage(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

test('a rejected upload and its fixed retry both appear on the data quality page (criterion 5)', async ({ browser }) => {
  const lead = await createAccount('dqlead', { role: 'reform_lead', scope: [{ reformId: 'RA2', canApprove: true }] });
  await addMilestone('MS-802', 'RA2', lead);
  const file = workbook({
    sheets: {
      Milestones: [
        {
          milestone_id: 'MS-802',
          status: 'finished',
          forecast_date: new Date(Date.UTC(2026, 11, 20)),
          blocker: 'Waiting for the ministry to confirm the date',
          next_action: 'Hold the validation meeting',
          comments: `DQ run ${RUN}`,
        },
      ],
    },
  });
  const page = await newPage(browser);
  await signIn(page, lead);
  await page.goto('/uploads/new');
  await page.getByLabel('Excel file (.xlsx) or CSV, up to 5 MB').setInputFiles({ name: 'ra2.xlsx', mimeType: 'application/octet-stream', buffer: file });
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await expect(page.getByTestId('summary')).toContainText('has not passed yet');
  const id = /\/uploads\/([0-9a-f-]{36})/.exec(page.url())![1]!;
  await page.getByLabel('status Row 2').fill('delayed');
  await page.getByRole('button', { name: 'Save fixes and check again' }).click();
  await expect(page.getByTestId('summary')).toContainText('passed the checks');

  // The lead sees their own figures, and only those.
  await page.getByTestId('account-menu').locator('summary').click();
  await page.getByRole('link', { name: 'My data quality' }).click();
  await expect(page.getByTestId('attempts')).toHaveText('2');
  await expect(page.getByTestId('my-rules')).toContainText('B04 Value not in the list');
  await page.goto('/admin/data-quality');
  await expect(page.getByText('This page is for programme administrators.')).toBeVisible();

  const admin = await createAccount('dqadmin', { role: 'programme_admin' });
  const adminPage = await newPage(browser);
  await signInAdmin(adminPage, admin);
  await adminPage.getByTestId('nav-admin').getByRole('link', { name: 'Data quality' }).click();
  // By account, not name: earlier runs left other people called "E2E dqlead".
  const leadId = (await query<{ user_id: string }>('select user_id from app_users where email = $1', [lead]))[0]!.user_id;
  await adminPage.getByLabel('Person', { exact: true }).selectOption(leadId);
  await adminPage.getByRole('button', { name: 'Apply' }).click();
  // Decision 90: tiles and what needs attention on top, the detail one tab at a time.
  await expect(adminPage.getByTestId('attention')).toContainText('B04');
  // Decision 163: a numbered to-do list, each item with the link that does something about it.
  const b04 = adminPage.getByTestId('attention').locator('[data-kind="rule"]', { hasText: 'B04' });
  await expect(b04.getByRole('link', { name: 'Read B04 in plain words' })).toHaveAttribute('href', '/rules?open=B04');
  await expect(adminPage.getByTestId('todo-count')).toHaveText(/^\d+ to do$/);
  // A to-do link that opens a tab lands on that tab, not back at the top of the page.
  await b04.getByRole('link', { name: 'See examples' }).click();
  await expect(adminPage).toHaveURL(/tab=checks.*#dq-sections$/);
  await expect(adminPage.getByTestId('rules')).toBeInViewport();
  await expect(adminPage.getByRole('navigation', { name: 'Sections of the data quality page' })).toBeInViewport();
  const tabs = adminPage.getByRole('navigation', { name: 'Sections of the data quality page' });
  await tabs.getByRole('link', { name: /All attempts/ }).click();
  await expect(adminPage).toHaveURL(/user=/);
  const rows = adminPage.locator(`[data-testid="attempts-list"] tr[data-submission="${id}"]`);
  await expect(rows).toHaveCount(2);
  // The upload's page opens only for the person who sent the file, so nobody else gets a link to it.
  await expect(rows.getByRole('link')).toHaveCount(0);
  await expect(rows.nth(0)).toContainText('Passed');
  await expect(rows.nth(1)).toContainText('Not passed');
  await expect(rows.nth(1)).toContainText('red problems');
  await tabs.getByRole('link', { name: /Checks/ }).click();
  await expect(adminPage.getByTestId('rules')).toContainText('B04');
  await expect(adminPage.getByTestId('pass-rate')).toHaveText('0%');
});

test('an admin adds a user who can then sign in, and turns them off', async ({ browser }) => {
  const admin = await createAccount('useradmin', { role: 'programme_admin' });
  const adminPage = await newPage(browser);
  await signInAdmin(adminPage, admin);
  await adminPage.getByTestId('nav-admin').getByRole('link', { name: 'Admin', exact: true }).click();
  await adminPage.getByRole('link', { name: 'Users and access', exact: true }).click();
  await adminPage.getByRole('link', { name: 'Add a user' }).click();
  // The form opens as a panel from the right, over the list of users.
  await expect(adminPage).toHaveURL(/\/admin\/users\?add=1/);
  const panel = adminPage.getByTestId('side-panel');
  await expect(panel.getByRole('heading', { name: 'Add a user' })).toBeVisible();
  // Programme admins are not offered the super administrator kind.
  await expect(panel.getByRole('radio', { name: /^Programme administrator/ })).toHaveCount(1);
  await expect(panel.getByRole('radio', { name: /^Super administrator/ })).toHaveCount(0);

  const email = unlistedEmail('added');
  await panel.getByLabel('Full name').fill('Added By Page');
  await panel.getByLabel('Email').fill(email.toUpperCase());
  // One reform only: programme staff who edit RA3 and nothing else.
  await adminPage.getByRole('radio', { name: /^Programme staff/ }).check();
  await adminPage.getByLabel('RA3: Edit', { exact: true }).check();
  await expect(adminPage.getByTestId('saved-as')).toHaveText('Saved as Contributor: edits RA3. Reads every reform.');
  // An institution starts from no access, and cannot be given edit.
  await adminPage.getByRole('radio', { name: /^Institution/ }).check();
  await expect(adminPage.getByLabel('RA3: No access', { exact: true })).toBeChecked();
  await expect(adminPage.getByLabel('RA3: Edit', { exact: true })).toBeDisabled();
  await expect(adminPage.getByTestId('saved-as')).toContainText('sees no reform until you choose one');
  await adminPage.getByRole('radio', { name: /^Programme staff/ }).check();
  await adminPage.getByLabel('RA3: Edit', { exact: true }).check();
  // The form says what each role may do, and takes the organisation the person belongs to.
  await adminPage.getByText('What each role may do').click();
  await expect(adminPage.getByTestId('role-guide')).toContainText('Sends updates for the reforms set to Edit. Cannot approve.');
  await panel.getByLabel('Institution', { exact: true }).selectOption({ label: 'BCC' });
  await panel.getByRole('button', { name: 'Send invitation' }).click();
  // The person is emailed an invitation and has 48 hours to sign in for the first time.
  await expect(adminPage.getByTestId('admin-added')).toContainText(`An invitation was emailed to ${email}. They have 48 hours`);
  await expect(adminPage.getByTestId('account-state')).toContainText('Invited, until');
  await expect.poll(() => emailSubjectsTo(email), { timeout: 15_000 }).toEqual(['You have been added to the Component 1 Policy Reform Dashboard']);
  const userUrl = adminPage.url();
  await expect(adminPage.getByLabel('Institution', { exact: true }).locator('option:checked')).toHaveText('BCC');
  await expect(adminPage.getByLabel('RA3: Edit', { exact: true })).toBeChecked();
  await expect(adminPage.getByLabel('RA1: View only', { exact: true })).toBeChecked();
  await adminPage.goto(`/admin/users?q=${encodeURIComponent(email)}`);
  const row = adminPage.locator(`tr[data-email="${email}"]`);
  await expect(row).toContainText('BCC');
  await expect(row).toContainText('Contributor');
  await expect(row).toContainText('RA3 (edits)');

  // The same email again is refused with a clear message.
  await adminPage.goto('/admin/users/new');
  await panel.getByLabel('Full name').fill('Someone Else');
  await panel.getByLabel('Email').fill(email);
  await panel.getByRole('button', { name: 'Send invitation' }).click();
  await expect(adminPage.getByTestId('admin-error')).toContainText('already in use');

  const userPage = await newPage(browser);
  await signIn(userPage, email);
  await expect(userPage.getByTestId('account-menu')).toBeVisible();
  await expect(userPage.getByRole('link', { name: 'Admin', exact: true })).toHaveCount(0);

  // Once they have signed in the account is active, and there is no invitation left to send.
  await adminPage.goto(userUrl);
  await expect(adminPage.getByTestId('account-state')).toHaveText('Active');
  await expect(adminPage.getByTestId('invite-again')).toHaveCount(0);

  await adminPage.getByRole('button', { name: 'Turn off account' }).click();
  await expect(adminPage.getByTestId('admin-done')).toContainText('Account turned off');
  await expect(adminPage.getByTestId('history')).toContainText('Account (changed)');

  // Their next click finds them signed out.
  await userPage.goto('/my-items');
  await expect(userPage).toHaveURL(/\/sign-in/);

  // An admin cannot turn off their own account.
  const own = await query<{ user_id: string }>('select user_id from app_users where email = $1', [admin]);
  await adminPage.goto(`/admin/users/${own[0]!.user_id}`);
  await expect(adminPage.getByText('You cannot turn off your own account.')).toBeVisible();
});

test('an invitation that is not used lapses, until an administrator sends it again', async ({ browser }) => {
  const admin = await createAccount('inviteadmin', { role: 'programme_admin' });
  const adminPage = await newPage(browser);
  await signInAdmin(adminPage, admin);
  await adminPage.goto('/admin/users?add=1');
  const panel = adminPage.getByTestId('side-panel');
  const email = unlistedEmail('lapsed');
  await panel.getByLabel('Email').fill(email);
  await panel.getByLabel('Full name').fill('Slow To Sign In');
  await panel.getByRole('radio', { name: /^Institution/ }).check();
  await panel.getByLabel('RA1: View only', { exact: true }).check();
  await panel.getByRole('button', { name: 'Send invitation' }).click();
  await expect(adminPage.getByTestId('admin-added')).toContainText('An invitation was emailed');
  const userUrl = adminPage.url();

  // Two days pass without a sign-in (the date is moved back; nothing else changes).
  await query("update app_users set invite_expires_at = now() - interval '1 hour' where email = $1", [email]);
  await adminPage.goto(userUrl);
  await expect(adminPage.getByTestId('account-state')).toHaveText('Invitation lapsed');
  await adminPage.goto(`/admin/users?q=${encodeURIComponent(email)}`);
  await expect(adminPage.locator(`tr[data-email="${email}"]`)).toContainText('Invitation lapsed');

  // The person asks for a sign-in link: the page answers as for any address, and nothing is sent.
  const userPage = await newPage(browser);
  await userPage.goto('/sign-in');
  await userPage.getByLabel('Email address').fill(email);
  await userPage.getByRole('button', { name: 'Send me a sign-in link' }).click();
  await expect(userPage.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await userPage.waitForTimeout(2000);
  expect(await countSignInEmailsTo(email)).toBe(0);

  // The administrator sends it again: a second invitation, 48 hours from now, and they can sign in.
  await adminPage.goto(userUrl);
  await adminPage.getByRole('button', { name: 'Send the invitation again' }).click();
  await expect(adminPage.getByTestId('admin-done')).toContainText(`Invitation emailed to ${email}`);
  await expect(adminPage.getByTestId('account-state')).toContainText('Invited, until');
  await expect.poll(async () => (await emailSubjectsTo(email)).length, { timeout: 15_000 }).toBe(2);
  await signIn(userPage, email);
  await expect(userPage.getByTestId('account-menu')).toBeVisible();
  // An institution with one reform sees that reform only.
  await userPage.goto('/pathway');
  await expect(userPage.getByRole('main')).toContainText('RA1');
  await expect(userPage.getByRole('main')).not.toContainText('RA2');
});

test('people without accounts: add one, then give them access', async ({ browser }) => {
  const admin = await createAccount('peopleadmin', { role: 'programme_admin' });
  const page = await newPage(browser);
  await signInAdmin(page, admin);
  await page.goto('/admin/people/new');
  await page.getByLabel('Full name').fill(`Focal Point ${RUN}`);
  await page.getByRole('button', { name: 'Add a person' }).click();
  await expect(page.getByTestId('admin-done')).toContainText('Person added');
  await expect(page.getByText('Add an email address above first.')).toBeVisible();

  const email = unlistedEmail('focal');
  await page.getByLabel('Email (optional)').fill(email);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByTestId('admin-done')).toContainText('Changes saved');
  await page.getByRole('radio', { name: /^Programme staff/ }).check();
  await page.getByRole('button', { name: 'Give access' }).click();
  await expect(page.getByText('Account added.')).toBeVisible();
  const rows = await query<{ app_role: string }>('select app_role from app_users where email = $1', [email]);
  expect(rows).toEqual([{ app_role: 'viewer_internal' }]);
});

test('a super administrator resets a lost authenticator app', async ({ browser }) => {
  const target = await createAccount('lostphone', { role: 'programme_admin' });
  const targetPage = await newPage(browser);
  await signInAdmin(targetPage, target);

  const superAdmin = await createAccount('resetter', { role: 'super_admin' });
  const page = await newPage(browser);
  await signInAdmin(page, superAdmin);
  await page.goto(`/admin/users?q=${encodeURIComponent(target)}`);
  await expect(page.locator(`tr[data-email="${target}"]`)).toContainText('Set up');
  await page.locator(`tr[data-email="${target}"] a`).click();
  await page.getByRole('button', { name: 'Reset authenticator app' }).click();
  await expect(page.getByTestId('admin-done')).toContainText('Authenticator app reset');
  await expect(page.getByTestId('history')).toContainText('Authenticator app reset');

  // Removing the app signs them out; at the next sign-in they set up a new one.
  const again = await newPage(browser);
  await signIn(again, target);
  await expect(again.getByRole('button', { name: 'Start set-up' })).toBeVisible();
});

test('a refused change does not show the last "Changes saved." beside its error', async ({ browser }) => {
  const superAdmin = await createAccount('cfgsaved', { role: 'super_admin' });
  const page = await newPage(browser);
  await signInAdmin(page, superAdmin);
  await page.goto('/admin/rules');
  // Saving the pass mark as it stands changes nothing and says it saved; the address now ends ?saved=1.
  await page.getByTestId('threshold-form').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('config-saved')).toBeVisible();

  // A value the server refuses, sent past the browser's own check.
  await page.getByTestId('threshold-form').evaluate((form: HTMLFormElement) => {
    form.noValidate = true;
    (form.elements.namedItem('quality_score_min') as HTMLInputElement).value = '150';
  });
  await page.getByTestId('threshold-form').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('config-error')).toBeVisible();
  await expect(page.getByTestId('config-saved')).toHaveCount(0);
});

test('programme admin opens Programme health from the Admin hub and sees North Star and aggregate adoption (decision 229)', async ({ browser }) => {
  const admin = await createAccount('healthadmin', { role: 'programme_admin' });
  const page = await newPage(browser);
  await signInAdmin(page, admin);
  await page.goto('/admin');
  await page.locator('#main').getByRole('link', { name: 'Programme health', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/health$/);
  await expect(page.getByTestId('health-disclaimer')).toContainText('Never used for individual staff performance monitoring');
  await expect(page.getByTestId('north-star-card')).toBeVisible();
  await expect(page.getByTestId('north-star-value')).toBeVisible();
  await expect(page.getByTestId('health-tiles')).toBeVisible();
  await expect(page.getByTestId('health-reforms')).toBeVisible();
  await expect(page.getByTestId('health-roles')).toContainText('Programme administrator');
});
