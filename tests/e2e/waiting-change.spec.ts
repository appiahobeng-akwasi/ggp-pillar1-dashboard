// One waiting change per item (decision 208). A change still waiting for approval shows where the
// person would make it: in the item's card, and on the Gantt chart as waiting, never as something
// still to send. Sending a new version replaces the waiting one, so the approver sees one request
// and nobody has to withdraw or discard anything by hand.
// Records of this file's own: milestones MS-886 to MS-889, workstreams WS-RA3-83, WS-RA3-84 and WS-RA3-89.
import { expect, test, type Page } from '@playwright/test';
import { pdf } from '../support/files';
import { addMilestone, addWorkstream, chooseApprover, createAccount, createPerson, query, removeTestRecords, RUN, sendForApproval, signIn, signInAdmin } from './helpers';

test.afterEach(removeTestRecords);

// A complete record, so the check passes on the dates alone.
const complete = { owner_institution: 'MINAGRI', next_action: 'Hold the validation workshop.', last_confirmed_at: new Date().toISOString() };

type Sent = { status: string; fields: Record<string, unknown> };
const sentBy = (email: string) =>
  query<Sent>(
    `select s.status, s.payload -> 'rows' -> 0 -> 'fields' as fields
       from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 order by s.created_at`,
    [email],
  );

/** The Gantt changes this browser keeps on the device, by key (IndexedDB, as the chart keeps them). */
const ganttDrafts = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('ggp-dashboard', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const keys = open.result.transaction('drafts', 'readonly').objectStore('drafts').getAllKeys();
          keys.onsuccess = () => {
            resolve(keys.result.filter((k) => String(k).includes(':gantt:')).length);
            open.result.close();
          };
        };
      }),
  );

test('a change still waiting is in the card; a new version replaces it, and the same one again sends nothing new', async ({ page }) => {
  await addMilestone('MS-887', 'RA3', null, { ...complete, planned_date: '2027-03-15' });
  const lead = await createAccount('waitlead', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);

  await page.goto('/items/milestone/MS-887?focus=plan');
  await page.getByLabel('New planned date').fill('2027-04-15');
  await page.getByLabel('Why the plan changes').fill('The workshop moved to April.');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();

  // Back on the item: the card shows the change that is waiting, and says how to change it.
  await page.goto('/items/milestone/MS-887?focus=plan');
  const notice = page.locator('p.notice', { hasText: 'Your change to this item is waiting for approval.' });
  await expect(notice).toContainText('To change it, edit it and send it again: the new version replaces it.');
  await expect(page.getByLabel('New planned date')).toHaveValue('2027-04-15');
  await expect(page.getByLabel('Why the plan changes')).toHaveValue('The workshop moved to April.');

  // A new version: it replaces the first, which leaves the approver's list.
  await page.getByLabel('New planned date').fill('2027-05-15');
  await page.getByLabel('Why the plan changes').fill('The workshop moved to May.');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toContainText('It replaces your earlier change that was still waiting.');
  expect((await sentBy(lead)).map((s) => [s.status, s.fields['planned_date']])).toEqual([
    ['withdrawn', '2027-04-15'],
    ['proposed', '2027-05-15'],
  ]);

  // Sending the same change again makes no second request.
  await page.goto('/items/milestone/MS-887');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();
  expect((await sentBy(lead)).map((s) => s.status)).toEqual(['withdrawn', 'proposed']);
});

test('on the Gantt chart, a change sent from the item page shows as waiting, not as unsent; moving it again replaces it and keeps its other details', async ({ page }) => {
  await addMilestone('MS-888', 'RA3', null, { ...complete, planned_date: '2027-03-15' });
  const lead = await createAccount('waitlead2', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);

  // Moved on the chart, but not sent from there.
  await page.goto('/gantt?reform=RA3');
  await page.getByTestId('gantt-edit').click();
  const row = page.getByTestId('gantt').locator('tr[data-id="MS-888"]');
  const editor = page.getByTestId('gantt-editor');
  await row.locator('svg.row-chart').focus();
  await page.keyboard.press('Enter');
  await editor.getByLabel('Planned date').fill('2027-04-15');
  await editor.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByTestId('gantt-changes')).toContainText('1 change not sent yet');
  await expect.poll(() => ganttDrafts(page)).toBe(1);

  // Sent from the item's own page instead, with a next action as well.
  await page.goto('/items/milestone/MS-888?focus=plan');
  await page.getByLabel('New planned date').fill('2027-04-15');
  await page.getByLabel('Why the plan changes').fill('The workshop moved to April.');
  await page.getByLabel('Next action').fill('Book the hall for April.');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();

  // The chart knows it was sent: the copy on the device goes by itself, and the change shows as
  // waiting, outlined where it will put the milestone.
  await page.goto('/gantt?reform=RA3');
  await expect.poll(() => ganttDrafts(page)).toBe(0);
  await expect(page.getByTestId('gantt-changes')).toBeHidden();
  await expect(row.getByTestId('gantt-pending')).toHaveAttribute('title', /^Your change \(15 Apr 2027\) is waiting for approval\./);
  await expect(row.getByTestId('gantt-waiting')).toHaveCount(1);
  await expect(row.locator('svg.row-chart')).toHaveAttribute('aria-label', /Your change \(15 Apr 2027\) is waiting for approval\./);

  // Moved again on the chart: the review says it replaces the waiting change, and the next
  // action given on the item's page goes with it.
  await page.getByTestId('gantt-edit').click();
  await row.locator('svg.row-chart').focus();
  await page.keyboard.press('Enter');
  await editor.getByLabel('Planned date').fill('2027-05-15');
  await editor.getByRole('button', { name: 'Apply' }).click();
  await page.getByTestId('gantt-review-open').click();
  const review = page.getByTestId('gantt-review');
  await expect(review).toContainText('MS-888 already has a change of yours waiting for approval');
  await review.getByLabel('Why are the dates changing?').fill('The workshop moved to May.');
  await chooseApprover(review);
  await page.getByTestId('gantt-send').click();
  await expect(page.getByTestId('gantt-sent')).toContainText('It replaces your earlier change that was still waiting.');
  const sent = await sentBy(lead);
  expect(sent.map((s) => s.status)).toEqual(['withdrawn', 'proposed']);
  expect(sent[1]!.fields).toMatchObject({ planned_date: '2027-05-15', date_change_reason: 'The workshop moved to May.', next_action: 'Book the hall for April.' });
});

test('a change sent from another tab after the card opened is not lost: the card adds to it', async ({ page }) => {
  await addMilestone('MS-889', 'RA3', null, { ...complete, planned_date: '2027-03-15' });
  const lead = await createAccount('waitlead3', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);

  // A second tab opens the card while nothing is waiting.
  const other = await page.context().newPage();
  await other.goto('/items/milestone/MS-889');

  // The first tab sends a new planned date.
  await page.goto('/items/milestone/MS-889?focus=plan');
  await page.getByLabel('New planned date').fill('2027-04-15');
  await page.getByLabel('Why the plan changes').fill('The workshop moved to April.');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();

  // The second tab, which never showed that change, sends a next action: the date stays.
  await other.getByLabel('Next action').fill('Book the hall for April.');
  await chooseApprover(other);
  await sendForApproval(other);
  await expect(other.getByTestId('sent')).toContainText('It replaces your earlier change that was still waiting.');
  const sent = await sentBy(lead);
  expect(sent.map((s) => s.status)).toEqual(['withdrawn', 'proposed']);
  expect(sent[1]!.fields).toMatchObject({ planned_date: '2027-04-15', date_change_reason: 'The workshop moved to April.', next_action: 'Book the hall for April.' });
});

test('entering for someone else, the card shows only what is waiting for that person', async ({ page }) => {
  // MFA set-up can take up to 30 seconds.
  test.setTimeout(90_000);
  const admin = await createAccount('waitadmin', { role: 'programme_admin' });
  const alice = await createPerson('waitalice');
  const bob = await createPerson('waitbob');
  await addMilestone('MS-886', 'RA1', null, { ...complete, planned_date: '2027-03-15' });
  await signInAdmin(page, admin);

  await page.goto(`/items/milestone/MS-886?for=${alice.personId}`);
  await page.getByLabel('How you received it').selectOption('meeting');
  await page.getByLabel('Next action').fill('Alice will call the ministry.');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toContainText(`entered for ${alice.name}`);

  // For Bob, the card starts from the item, not from what was entered for Alice.
  await page.goto(`/items/milestone/MS-886?for=${bob.personId}`);
  await expect(page.getByLabel('Next action')).toHaveValue('Hold the validation workshop.');
  await expect(page.locator('p.notice', { hasText: 'is filled in below' })).toHaveCount(0);

  // For Alice, it shows her change, waiting.
  await page.goto(`/items/milestone/MS-886?for=${alice.personId}`);
  await expect(page.getByLabel('Next action')).toHaveValue('Alice will call the ministry.');
});

/** The files each of the person's requests attaches, by title, oldest request first. */
const filesSentBy = (email: string) =>
  query<{ status: string; files: string[] | null }>(
    `select s.status, (select array_agg(r ->> 'fields' order by ord) from jsonb_array_elements(s.payload -> 'rows') with ordinality as e(r, ord)
                         where r ->> 'entity' = 'evidence_item') as files
       from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 order by s.created_at`,
    [email],
  ).then((rows) => rows.map((r) => ({ status: r.status, files: (r.files ?? []).map((f) => (JSON.parse(f) as { title: string }).title) })));

async function attach(page: Page, name: string): Promise<void> {
  await page.locator('#evidence-file').setInputFiles({ name: `${name}.pdf`, mimeType: 'application/pdf', buffer: pdf(`${name} ${RUN}`) });
  await expect(page.locator('#pending-uploads')).toContainText(`${name}.pdf is ready`);
  const box = page.locator('#pending-uploads [data-upload-id]').last();
  await box.getByLabel('Date of the document').fill('2026-12-01');
  await box.getByLabel('Source institution').fill('ARCA');
}

test('a file sent with a change still waiting shows in the card and counts as evidence; attaching another sends each file once', async ({ page }) => {
  await addWorkstream('WS-RA3-84', 'RA3', { owner_institution: 'ARCA', next_action: 'Close the workstream.' });
  const lead = await createAccount('waitlead4', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);

  // Marked complete, with the date and a file: the checks are satisfied.
  await page.goto('/items/workstream/WS-RA3-84');
  await page.getByLabel('Status').selectOption('complete');
  await page.getByLabel('Progress (%)').fill('100');
  await page.getByLabel('Date completed').fill('2026-12-01');
  await attach(page, 'closing-report');
  // The button that picks files says one is attached already.
  await expect(page.locator('label[for="evidence-file"]')).toHaveText('Attach another file');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();

  // Back on the card, the change waits with its file: the file is listed, and no check says the
  // item has no evidence.
  await page.goto('/items/workstream/WS-RA3-84');
  const files = page.locator('#pending-uploads');
  await expect(files).toContainText('closing-report.pdf is attached. It will be sent with your update.');
  await expect(page.locator('#update-card')).not.toContainText('no evidence');
  await expect(page.locator('label[for="evidence-file"]')).toHaveText('Attach another file');

  // Another file, sent again: the new request carries both files, each once, and replaces the first.
  await attach(page, 'handover-letter');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toContainText('It replaces your earlier change that was still waiting.');
  expect(await filesSentBy(lead)).toEqual([
    { status: 'withdrawn', files: ['closing-report'] },
    { status: 'proposed', files: ['closing-report', 'handover-letter'] },
  ]);
});

test('a file taken off the card is not sent again with the change that replaces it', async ({ page }) => {
  await addWorkstream('WS-RA3-83', 'RA3', { owner_institution: 'ARCA', next_action: 'Draft the decree.', progress_pct: 40 });
  const lead = await createAccount('waitlead5', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);
  await page.goto('/items/workstream/WS-RA3-83');
  await page.getByLabel('Next action').fill('Send the draft decree to the ministry.');
  await attach(page, 'wrong-file');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();

  await page.goto('/items/workstream/WS-RA3-83');
  const box = page.locator('#pending-uploads [data-upload-id]');
  await expect(box).toHaveCount(1);
  await box.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('label[for="evidence-file"]')).toHaveText('Attach a file');
  await page.getByLabel('Next action').fill('Send the decree to the ministry on Monday.');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toContainText('It replaces your earlier change that was still waiting.');
  expect(await filesSentBy(lead)).toEqual([
    { status: 'withdrawn', files: ['wrong-file'] },
    { status: 'proposed', files: [] },
  ]);
});

test('a change that only attached a file, sent again from the card, is not sent a second time', async ({ page }) => {
  await addWorkstream('WS-RA3-89', 'RA3', { owner_institution: 'ARCA', next_action: 'Validate the decree.', progress_pct: 40 });
  const lead = await createAccount('waitlead6', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);
  await page.goto('/items/workstream/WS-RA3-89');
  await attach(page, 'signed-minutes');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();

  // Back on the card, the file is listed; sending it again as it is sends nothing new.
  await page.goto('/items/workstream/WS-RA3-89');
  await expect(page.locator('#pending-uploads [data-upload-id]')).toHaveCount(1);
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();
  expect(await filesSentBy(lead)).toEqual([{ status: 'proposed', files: ['signed-minutes'] }]);

  // With the file's title changed, the new change replaces the waiting one and carries the file once.
  await page.goto('/items/workstream/WS-RA3-89');
  await page.locator('#pending-uploads [data-upload-id]').getByLabel('Title', { exact: true }).fill('Signed minutes of the validation');
  await chooseApprover(page);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toContainText('It replaces your earlier change that was still waiting.');
  expect(await filesSentBy(lead)).toEqual([
    { status: 'withdrawn', files: ['signed-minutes'] },
    { status: 'proposed', files: ['Signed minutes of the validation'] },
  ]);
});
