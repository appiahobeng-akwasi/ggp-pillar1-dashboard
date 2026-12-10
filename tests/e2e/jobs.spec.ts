// Build step 12 acceptance: an admin runs the daily job from the Jobs page; the owner of an
// item due soon gets a notice and one email (caught by Mailpit); running it again sends nothing
// twice; the scheduler address needs the secret. Milestone of this file's own: MS-830 (RA3).
import { expect, test } from '@playwright/test';
import { addMilestone, countEmailsTo, createAccount, query, removeTestRecords, signIn, signInAdmin } from './helpers';

test.afterEach(removeTestRecords);

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
// Today in Kinshasa (UTC+1), plus n days.
const inDays = (n: number) => new Date(Date.now() + 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

test('Run now sends a due-soon reminder by notice and by one email', async ({ browser }) => {
  const owner = await createAccount('jobowner', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] });
  await addMilestone('MS-830', 'RA3', owner, { planned_date: inDays(2), last_confirmed_at: new Date() });

  const admin = await createAccount('jobadmin', { role: 'programme_admin' });
  const adminPage = await (await browser.newContext()).newPage();
  await signInAdmin(adminPage, admin);
  await adminPage.getByTestId('nav-admin').getByRole('link', { name: 'Admin', exact: true }).click();
  await adminPage.getByRole('link', { name: 'Scheduled tasks', exact: true }).click();
  await expect(adminPage.getByTestId('email-status')).toContainText('Email is on');
  // Run now (decision 102): named by its label only, and sent once even on a double-click.
  const run = adminPage.locator('button[data-job="daily"]');
  await expect(run).toHaveAccessibleName('Run now');
  await run.dblclick();
  await expect(adminPage.getByTestId('ran')).toContainText('Daily reminders and escalations finished.');
  await expect(adminPage.getByTestId('job-runs').locator('tr').nth(1)).toContainText('Finished');
  // Recent runs (decision 179): counted, and narrowed to the runs that did something.
  await expect(adminPage.getByTestId('runs-count')).toContainText('Runs 1 to');
  await adminPage.locator('#show').selectOption('done');
  await adminPage.getByTestId('run-filters').getByRole('button', { name: 'Apply' }).click();
  await expect(adminPage).toHaveURL(/show=done/);
  await expect(adminPage.getByTestId('job-runs').locator('tr').nth(1)).toContainText('due-soon reminders');

  await expect.poll(() => countEmailsTo(owner), { timeout: 15_000 }).toBe(1);
  const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${owner}"`)}`);
  const { messages } = (await search.json()) as { messages: { ID: string; Subject: string }[] };
  expect(messages[0]!.Subject).toBe('Component 1 dashboard: items that need your attention');
  const message = (await (await fetch(`${MAILPIT}/api/v1/message/${messages[0]!.ID}`)).json()) as { Text: string };
  expect(message.Text).toContain('Milestone MS-830');
  expect(message.Text).toContain('/items/milestone/MS-830');

  // Again the same day: nothing new.
  await adminPage.locator('button[data-job="daily"]').click();
  await expect(adminPage.getByTestId('ran')).toContainText('finished');
  await adminPage.waitForTimeout(1000);
  expect(await countEmailsTo(owner)).toBe(1);

  const ownerPage = await (await browser.newContext()).newPage();
  await signIn(ownerPage, owner);
  await ownerPage.goto('/notices');
  await expect(ownerPage.locator('[data-kind="due_soon"]')).toContainText('MS-830');

  // The owner turns the daily email off.
  await ownerPage.goto('/account');
  await ownerPage.getByLabel('Send me a daily email when items need my attention').uncheck();
  await ownerPage.getByRole('button', { name: 'Save preferences' }).click();
  await expect(ownerPage.getByTestId('saved')).toHaveText('Your preferences are saved.');
  const setting = await query<{ email_reminders: boolean }>('select email_reminders from people where email = $1', [owner]);
  expect(setting[0]!.email_reminders).toBe(false);

  // Non-admins cannot open the Jobs page.
  await ownerPage.goto('/admin/jobs');
  await expect(ownerPage.getByText('This page is for programme administrators.')).toBeVisible();
});

test('the scheduler address needs the secret', async ({ request }) => {
  expect((await request.post('/api/jobs/nightly')).status()).toBe(404);
  expect((await request.post('/api/jobs/nightly', { headers: { authorization: 'Bearer wrong' } })).status()).toBe(404);
  const secret = process.env.JOBS_SECRET;
  test.skip(!secret, 'JOBS_SECRET is not set');
  const ok = await request.post('/api/jobs/nightly', { headers: { authorization: `Bearer ${secret}` } });
  expect(ok.status()).toBe(200);
  expect((await ok.json()).status).toBe('succeeded');
  expect((await request.post('/api/jobs/nope', { headers: { authorization: `Bearer ${secret}` } })).status()).toBe(404);
});

// Decision 119: admins set when each job runs, pause it for 24 hours, 3 days or 7 days, stop it
// or resume it; pausing and stopping need a reason; stopping emails the super administrators; the
// hourly tick starts nothing that is stopped. Schedules are put back afterwards for other tests.
test('admins pause, stop, resume and reschedule jobs; the hourly tick respects it', async ({ browser, request }) => {
  const reset = () =>
    query(
      `update job_schedules set state = 'active', paused_until = null, reason = null, updated_at = now(),
              frequency = case job when 'weekly' then 'weekly' when 'month_end' then 'monthly' else 'daily' end,
              hour = case job when 'nightly' then 2 when 'month_end' then 1 else 7 end,
              weekday = case job when 'weekly' then 1 end`,
    );
  const page = await (await browser.newContext()).newPage();
  await signInAdmin(page, await createAccount('schedadmin2', { role: 'programme_admin' }));
  try {
    await page.goto('/admin/jobs');
    const daily = page.locator('li.job[data-job="daily"]');
    await expect(page.getByTestId('state-daily')).toHaveText('On schedule');
    await expect(page.getByTestId('schedule-daily')).toHaveText('Every day at 07:00 Kinshasa time');
    await expect(page.getByTestId('expected-daily')).toBeVisible();
    await expect(page.getByTestId('next-daily')).not.toHaveText('Not scheduled');

    // Pause for 3 days, with a reason.
    await daily.locator('[data-pause="daily"]').click();
    await daily.getByLabel('3 days').check();
    await daily.locator('form:has(input[value="pause"])').getByLabel('Why').fill('Data refresh workshop this week');
    await daily.getByRole('button', { name: 'Pause the task' }).click();
    await expect(page.getByTestId('schedule-saved')).toHaveText('Daily reminders and escalations is paused.');
    await expect(page.getByTestId('state-daily')).toContainText('Paused until');
    await expect(page.getByTestId('reason-daily')).toContainText('Data refresh workshop this week');
    await expect(page.getByTestId('jobs-paused')).toContainText('Daily reminders and escalations');

    // Resume.
    await page.locator('[data-resume="daily"]').click();
    await expect(page.getByTestId('state-daily')).toHaveText('On schedule');
    await expect(page.getByTestId('jobs-paused')).toHaveCount(0);

    // Reschedule the weekly summary: every 2 weeks, Wednesday, 08:00.
    const weekly = page.locator('li.job[data-job="weekly"]');
    await weekly.locator('[data-reschedule="weekly"]').click();
    await weekly.getByLabel('How often').selectOption('fortnightly');
    await weekly.locator('select[name="weekday"]').selectOption('3');
    await weekly.getByLabel('Time (Kinshasa)').selectOption('8');
    await weekly.getByRole('button', { name: 'Save schedule' }).click();
    await expect(page.getByTestId('schedule-weekly')).toHaveText('Every other Wednesday at 08:00 Kinshasa time');

    // Stop the nightly check: the super administrators are emailed.
    const supers = await query<{ email: string }>("select email from app_users where app_role = 'super_admin' and is_active order by email limit 1");
    const before = supers[0] ? await countEmailsTo(supers[0].email) : 0;
    const nightly = page.locator('li.job[data-job="nightly"]');
    await nightly.locator('[data-stop="nightly"]').click();
    await nightly.locator('form:has(input[value="stop"])').getByLabel('Why').fill('Replaced while we test the new rules');
    await nightly.getByRole('button', { name: 'Stop the schedule' }).click();
    await expect(page.getByTestId('state-nightly')).toHaveText('Stopped');
    await expect(page.getByTestId('next-nightly')).toHaveText('Not scheduled');
    if (supers[0]) await expect.poll(() => countEmailsTo(supers[0]!.email), { timeout: 15_000 }).toBe(before + 1);

    // A pause without a reason is refused, in plain words.
    await page.locator('[data-pause="month_end"]').click();
    await page.locator('li.job[data-job="month_end"] form:has(input[value="pause"]) input[name="reason"]').evaluate((el) => el.removeAttribute('required'));
    await page.locator('li.job[data-job="month_end"]').getByRole('button', { name: 'Pause the task' }).click();
    await expect(page.getByTestId('schedule-problem')).toHaveText('Say why, in a few words.');

    // A job whose last expected slot passed without a successful run is flagged overdue (decision 224).
    // Place weekly's slot 2 days ago (always well past the 3-hour grace window) while keeping its weekly constraint.
    await query(
      `update job_schedules
          set frequency = 'weekly',
              weekday = extract(isodow from (now() - interval '2 days') at time zone 'Africa/Kinshasa')::int,
              hour = 7,
              updated_at = now() - interval '10 days'
        where job = 'weekly'`,
    );
    await page.goto('/admin/jobs');
    await expect(page.getByTestId('jobs-overdue')).toContainText('Weekly summary email');
    await expect(page.getByTestId('state-weekly')).toContainText('Overdue');

    // The hourly tick needs the secret (GET or POST), and starts nothing that is stopped.
    expect((await request.post('/api/jobs/tick')).status()).toBe(404);
    expect((await request.get('/api/jobs/tick')).status()).toBe(404);
    const secret = process.env.JOBS_SECRET;
    if (secret) {
      await query("update job_schedules set state = 'stopped', reason = 'test: all stopped'");
      const tick = await request.post('/api/jobs/tick', { headers: { authorization: `Bearer ${secret}` } });
      expect(tick.status()).toBe(200);
      expect((await tick.json()).ran).toEqual([]);
      const tickGet = await request.get('/api/jobs/tick', { headers: { authorization: `Bearer ${secret}` } });
      expect(tickGet.status()).toBe(200);
      expect((await tickGet.json()).ran).toEqual([]);
    }
  } finally {
    await reset();
  }
});
