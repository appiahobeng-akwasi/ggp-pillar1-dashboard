// What an institutional viewer (a government counterpart) sees and cannot do: the proposal of
// decision 149 (migration 0038, open question 51) and the external-facing controls of the
// Revised Scope of Work. They read the risks, decisions, actions and evidence entries of their
// own reforms, with institutions and no person's name; they change nothing; and the pages kept
// for programme staff refuse them on the server, whatever address they type.
import { expect, test, type Page } from '@playwright/test';
import { addAction, addDecision, addMilestone, addRisk, afterTest, createAccount, query, removeTestRecords, signIn } from './helpers';

// Records of this file's own: risks RK-830 and RK-831, decisions DC-830 and DC-831, actions
// AN-8830 and AN-8831, milestones MS-884 and MS-885, evidence EV-9830 to EV-9832.
test.afterEach(removeTestRecords);

const NOTE = 'This view is limited to your reforms. It names institutions, not people.';
const NAMES = ['Named Risk Owner', 'Named Decision Maker', 'Named Follow-up Owner'];

/** A high risk, an open decision and an action from it in RA1, and the same in RA2, each with a named person. */
async function addBoth() {
  const risk = { likelihood: 5, impact: 5, owner_text: 'Named Risk Owner', mitigation: 'Shared mitigation' };
  const decision = { decision_maker: 'Named Decision Maker', decision_body: 'Test steering committee', follow_up_owner_text: 'Named Follow-up Owner', follow_up_due: '2026-01-02' };
  const mine = { risk: await addRisk('RK-830', ['RA1'], risk), decision: await addDecision('DC-830', ['RA1'], decision) };
  const theirs = { risk: await addRisk('RK-831', ['RA2'], risk), decision: await addDecision('DC-831', ['RA2'], decision) };
  const action = await addAction('AN-8830', { source_type: 'decision', source_id: 'DC-830', owner_institution: 'Test ministry', due_date: '2026-01-05' });
  const otherAction = await addAction('AN-8831', { source_type: 'decision', source_id: 'DC-831', owner_institution: 'Other ministry', due_date: '2026-01-04' });
  return { mine: { ...mine, action }, theirs: { ...theirs, action: otherAction } };
}

async function signInCounterpart(page: Page, label: string): Promise<string> {
  const email = await createAccount(label, { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] });
  await signIn(page, email);
  // Signing in opens Executive (decision 200), where these tests start.
  await expect(page).toHaveURL(/\/executive$/);
  return email;
}

async function noNames(page: Page): Promise<void> {
  for (const name of NAMES) await expect(page.locator('main')).not.toContainText(name);
}

test('Executive: the high risk, pending decision and action of their own reform, with no owner column', async ({ page }) => {
  const { mine, theirs } = await addBoth();
  await signInCounterpart(page, 'cpexec');
  // Update quality is for programme staff; the panel is not shown to an institutional viewer.
  await expect(page.getByRole('heading', { name: 'Update quality score, by month' })).toHaveCount(0);
  await expect(page.locator('[data-reform]')).toHaveCount(1);
  await expect(page.locator('[data-reform="RA1"]')).toBeVisible();
  const tiles = page.getByTestId('exec-tiles');
  await expect(tiles).toContainText('Open high risks');
  await expect(tiles).toContainText('Decisions pending');

  const risks = page.getByTestId('attention-risks');
  await expect(risks.getByRole('columnheader')).toHaveText(['ID', 'Risk', 'Reform', 'Mitigation']);
  await expect(risks).toContainText(mine.risk.description);
  await expect(risks).toContainText('Shared mitigation');
  await expect(risks.getByRole('link', { name: 'RK-830' })).toHaveAttribute('href', '/risks?risk=RK-830');
  const decisions = page.getByTestId('attention-decisions');
  await expect(decisions.getByRole('columnheader')).toHaveText(['ID', 'Decision', 'Reform', 'Due date']);
  await expect(decisions).toContainText(mine.decision.summary);
  const actions = page.getByTestId('actions');
  await expect(actions.locator('[data-action="AN-8830"]')).toContainText(mine.action.description);
  await expect(actions.locator('[data-action="AN-8830"]')).toContainText('Test ministry');

  // Nothing of the other reform, no person's name, and no Programme Director's list.
  const main = page.locator('main');
  for (const hidden of [theirs.risk.description, theirs.decision.summary, theirs.action.description, 'RK-831', 'DC-831', 'AN-8831', 'Other ministry']) await expect(main).not.toContainText(hidden);
  await noNames(page);
  await expect(page.getByTestId('escalations')).toHaveCount(0);
  await expect(page.getByTestId('counterpart-note')).toHaveText(NOTE);
});

test('Risks: their reform\'s register, read-only, with no owner and no bottlenecks tab', async ({ page }) => {
  const { mine, theirs } = await addBoth();
  await signInCounterpart(page, 'cprisks');
  await page.getByTestId('nav-views').getByRole('link', { name: 'Risks' }).click();
  await expect(page.getByRole('heading', { name: 'Risks and bottlenecks', level: 1 })).toBeVisible();
  await expect(page.getByTestId('counterpart-note')).toHaveText(NOTE);

  const list = page.getByTestId('risk-list');
  await expect(list.getByRole('columnheader')).toHaveText(['ID', 'Risk', 'Score', 'Review due']);
  await expect(list.locator('tr[data-risk="RK-830"]')).toContainText(mine.risk.description);
  await expect(list.locator('tr[data-risk="RK-831"]')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(theirs.risk.description);
  await expect(page.getByTestId('add-risk')).toHaveCount(0);
  const tabs = page.getByRole('navigation', { name: 'Sections of the risk view' });
  await expect(tabs.getByRole('link', { name: /Register/ })).toBeVisible();
  await expect(tabs.getByRole('link', { name: /Heatmap/ })).toBeVisible();
  await expect(tabs.getByRole('link', { name: /Bottlenecks/ })).toHaveCount(0);

  // The side panel: the detail, without an owner and without an Update button.
  await list.locator('tr[data-risk="RK-830"]').getByRole('link').click();
  const facts = page.getByTestId('risk-facts');
  await expect(facts).toContainText('Shared mitigation');
  await expect(facts).not.toContainText('Owner');
  await expect(page.getByTestId('update-risk')).toHaveCount(0);
  await noNames(page);

  // Another reform's risk, and the staff-only tab, asked for by address.
  await page.goto('/risks?risk=RK-831');
  await expect(page.getByTestId('side-panel')).toContainText('That risk was not found.');
  await expect(page.locator('main')).not.toContainText(theirs.risk.description);
  await page.goto('/risks?tab=bottlenecks');
  await expect(page.getByTestId('risk-list')).toBeVisible();
  await expect(page.getByTestId('bottlenecks-owner')).toHaveCount(0);
  await page.goto('/risks?tab=heatmap');
  await expect(page.getByTestId('heatmap-inherent')).toBeVisible();
});

test('Governance: their reform\'s decisions and actions, with the body that decided and the institution', async ({ page }) => {
  const { mine, theirs } = await addBoth();
  await signInCounterpart(page, 'cpgov');
  await page.getByTestId('nav-views').getByRole('link', { name: 'Decisions and actions' }).click();
  await expect(page.getByRole('heading', { name: 'Decisions and actions', level: 1 })).toBeVisible();
  await expect(page.getByTestId('counterpart-note')).toHaveText(NOTE);
  await expect(page.getByTestId('record-decision')).toHaveCount(0);

  const tabs = page.getByRole('navigation', { name: 'Sections of the Decisions and actions view' });
  await expect(tabs.getByRole('link')).toHaveCount(2);
  await expect(tabs.getByRole('link', { name: /Decisions/ })).toBeVisible();
  await expect(tabs.getByRole('link', { name: /Follow-up actions/ })).toBeVisible();
  await expect(page.getByTestId('next-review')).toHaveCount(0);

  const decisions = page.getByTestId('decisions');
  const row = decisions.locator('tr[data-decision="DC-830"]');
  await expect(row).toContainText(mine.decision.summary);
  await expect(row).toContainText('Test steering committee');
  await expect(decisions.locator('tr[data-decision="DC-831"]')).toHaveCount(0);
  await row.getByRole('link').click();
  const facts = page.getByTestId('decision-facts');
  await expect(facts).toContainText('Test steering committee');
  await expect(facts).toContainText('Test reason');
  await expect(facts).not.toContainText('Owner');
  await noNames(page);

  await page.goto('/governance?tab=actions');
  const actions = page.getByTestId('actions');
  await expect(actions.getByRole('columnheader')).toHaveText(['ID', 'Action', 'Institutional owner', 'Due']);
  await expect(actions).toContainText(mine.action.description);
  await expect(actions).toContainText('Test ministry');
  await expect(actions).not.toContainText(theirs.action.description);
  await noNames(page);

  // Another reform's decision and the staff-only tabs, asked for by address.
  await page.goto('/governance?decision=DC-831');
  await expect(page.getByTestId('side-panel')).toContainText('That record was not found.');
  await expect(page.locator('main')).not.toContainText(theirs.decision.summary);
  for (const tab of ['adaptations', 'raci', 'reviews']) {
    await page.goto(`/governance?tab=${tab}`);
    await expect(page.getByTestId('decisions')).toBeVisible();
    for (const closed of ['adaptations', 'raci', 'calendar']) await expect(page.getByTestId(closed)).toHaveCount(0);
  }
});

test('evidence on an item: the register entry, and the file only where its access level allows', async ({ page }) => {
  const milestone = await addMilestone('MS-884', 'RA1', null, { planned_date: '2027-06-30', last_confirmed_at: new Date().toISOString() });
  const evidence = async (id: string, access: string) => {
    const remove = async () => {
      await query('delete from evidence_links where evidence_id = $1', [id]);
      await query('delete from evidence_items where evidence_id = $1', [id]);
    };
    await remove();
    await query(
      `insert into evidence_items (evidence_id, title, evidence_type, evidence_date, source_institution, access_level, file_path, uploaded_by_text)
       values ($1, $2, 'report', '2026-11-02', 'Test ministry', $3, $4, 'Named Uploader')`,
      [id, `Test evidence ${id}`, access, `evidence/2026/${id}.pdf`],
    );
    await query("insert into evidence_links (evidence_id, object_type, object_id) values ($1, 'milestone', 'MS-884')", [id]);
    afterTest(remove);
  };
  await evidence('EV-9830', 'restricted');
  await evidence('EV-9831', 'external');
  await evidence('EV-9832', 'internal');
  await signInCounterpart(page, 'cpevidence');
  await page.goto(`/items/milestone/${milestone.id}`);
  const section = page.locator('section.evidence');
  await expect(section.getByRole('heading', { name: 'Evidence' })).toBeVisible();
  // Restricted: what it is, and no link to the file. External on their reform: the link, as before.
  await expect(section).toContainText('Test evidence EV-9830');
  await expect(section.getByRole('link', { name: 'Test evidence EV-9830' })).toHaveCount(0);
  await expect(section.getByRole('link', { name: 'Test evidence EV-9831' })).toHaveAttribute('href', '/evidence/EV-9831/view');
  await expect(section).not.toContainText('EV-9832');
  await expect(page.locator('main')).not.toContainText('Named Uploader');
  // The file address refuses what the register did not offer.
  for (const id of ['EV-9830', 'EV-9832']) {
    for (const address of [`/evidence/${id}`, `/evidence/${id}?inline=1`, `/evidence/${id}/view`]) {
      expect((await page.request.get(address, { maxRedirects: 0 })).status(), address).toBe(404);
    }
  }
  // They can read the item and not update it.
  await expect(page.getByText('You can view this item but not update it.')).toBeVisible();
});

test('the menu and the pages kept for programme staff: the server refuses, whatever the address', async ({ page, baseURL }) => {
  const milestone = await addMilestone('MS-885', 'RA1', null, { planned_date: '2027-06-30', last_confirmed_at: new Date().toISOString() });
  const email = await signInCounterpart(page, 'cpclosed');
  const views = page.getByTestId('nav-views');
  await expect(views.getByRole('link')).toHaveCount(6);
  for (const name of ['Executive', 'Pathway', 'Gantt chart', 'Connections', 'Risks', 'Decisions and actions']) await expect(views.getByRole('link', { name })).toBeVisible();
  const work = page.getByTestId('nav-work');
  for (const name of ['Approvals', 'Bulk upload', 'For someone else', 'Reviews']) await expect(work.getByRole('link', { name, exact: true })).toHaveCount(0);
  await expect(page.getByTestId('nav-admin')).toHaveCount(0);

  const refusals: [string, string][] = [
    ['/admin', 'This page is for programme administrators.'],
    ['/admin/health', 'This page is for programme administrators.'],
    ['/admin/users', 'This page is for programme administrators.'],
    ['/admin/users/new', 'This page is for programme administrators.'],
    ['/admin/people', 'This page is for programme administrators.'],
    ['/admin/data-quality', 'This page is for programme administrators.'],
    ['/admin/jobs', 'This page is for programme administrators.'],
    ['/admin/errors', 'This page is for programme administrators.'],
    ['/on-behalf', 'Only programme administrators enter updates for someone else.'],
    ['/uploads', 'Bulk upload is for programme administrators, Monitoring & Evaluation officers and reform leads.'],
    ['/uploads/new', 'Bulk upload is for programme administrators, Monitoring & Evaluation officers and reform leads.'],
    ['/reviews', 'Review packs are for programme staff only.'],
    ['/portfolio', 'Readiness and dependencies are for programme staff only.'],
    ['/merl', 'Indicators and learning are for programme staff only.'],
    ['/approvals', 'Nothing is waiting for your approval.'],
    ['/records/risk/new', 'Administrators and reform leads record risks and decisions here.'],
    ['/records/decision/new', 'Administrators and reform leads record risks and decisions here.'],
  ];
  for (const [path, text] of refusals) {
    await page.goto(path);
    await expect(page.locator('main').getByText(text), path).toBeVisible();
    // A refusal carries no form to fill in and no table of records.
    await expect(page.locator('main form'), path).toHaveCount(0);
    await expect(page.locator('main table'), path).toHaveCount(0);
  }
  // View-only counterpart on /my-items sees a truthful view-only message with a link to Executive.
  await page.goto('/my-items');
  await expect(page.getByText('Your account is view-only')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Executive' })).toHaveAttribute('href', '/executive');

  // Addresses that answer with a status, not a page.
  expect((await page.request.get('/uploads/00000000-0000-4000-8000-000000000000')).status()).toBe(404);
  expect((await page.request.get('/reviews/00000000-0000-4000-8000-000000000000')).status()).toBe(404);
  expect((await page.request.post('/api/evidence/receive', { data: { uploadUrl: 'x' } })).status()).toBe(403);
  expect((await page.request.post('/api/bulk/receive', { data: { uploadUrl: 'x' } })).status()).toBe(403);

  // Sending an update by hand, without the form: the page ignores it and nothing is recorded.
  const posted = await page.request.post(`/items/milestone/${milestone.id}`, { form: { status: 'complete', action: 'confirm' }, headers: { origin: baseURL! } });
  expect(posted.status()).toBe(200);
  expect(await posted.text()).toContain('You can view this item but not update it.');
  const sent = await query<{ n: number }>('select count(*)::int as n from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1', [email]);
  expect(sent[0]!.n).toBe(0);
  const [item] = await query<{ status: string }>('select status from milestones where milestone_id = $1', [milestone.id]);
  expect(item!.status).toBe('on_track');
});

test('a counterpart with no reform sees none, and the pages say so plainly', async ({ page }) => {
  await addBoth();
  await signIn(page, await createAccount('cpnoscope', { role: 'viewer_counterpart' }));
  await expect(page).toHaveURL(/\/executive$/);
  await expect(page.locator('[data-reform]')).toHaveCount(0);
  await expect(page.getByTestId('attention-risks')).toHaveCount(0);
  await expect(page.getByTestId('attention')).toContainText('No open high risks.');
  await page.goto('/risks');
  await expect(page.getByTestId('risk-list')).toHaveCount(0);
  await page.goto('/governance');
  await expect(page.getByTestId('decisions')).toHaveCount(0);
  await expect(page.getByTestId('decisions-empty')).toBeVisible();
  for (const hidden of ['RK-830', 'RK-831', 'DC-830', 'DC-831']) await expect(page.locator('main')).not.toContainText(hidden);
});
