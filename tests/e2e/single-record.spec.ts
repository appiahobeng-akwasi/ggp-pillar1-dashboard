// One record at a time, on screen, in place of a workbook row (decisions 152 to 155): a reform's
// details, a new instrument and a milestone under it, a workstream's type, Update in the row
// menu on Pathway, the note on the upload page, and what people who only read are shown and
// refused. Each change goes through the same checks and approval as any update. A reform's
// details are checked from rule set 1.4.0; one test puts rule set 1.3.0 back for its length to
// show the form closing by itself.
// Records of this file's own: workstreams WS-RA1-86 to WS-RA1-88, instrument DL-RA1-870,
// milestone MS-885. The instrument and milestone added on screen get the next real numbers from
// the system, so the test finds them by their names (unique to this run) and removes them itself.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { addInstrument, addMilestone, addWorkstream, afterTest, approveAsSecondAdmin, chooseApprover, createAccount, keepRows, query, removeTestRecords, RUN, sendForApproval, signIn } from './helpers';

test.afterEach(removeTestRecords);

const contributor = (label: string) => createAccount(label, { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
const lead = (label: string) => createAccount(label, { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
const latestSubmission = async (email: string) =>
  (
    await query<{ submission_id: string; status: string; payload: { rows: { entity: string; op: string; id?: string | null; fields: Record<string, unknown> }[] } }>(
      `select s.submission_id, s.status, s.payload from submissions s join app_users u on u.user_id = s.submitted_by
        where u.email = $1 order by s.created_at desc limit 1`,
      [email],
    )
  )[0]!;

/**
 * Does the rule set in force check a reform's details (a blocking rule that names `reform` for the
 * web form)? The same question the application asks before it offers the form.
 */
const reformDetailsOpen = async () =>
  (
    await query<{ open: boolean }>(
      `select exists (select 1 from dq_rulesets s, jsonb_array_elements(s.rules -> 'rules') r
                       where s.is_current and r ->> 'tier' = 'blocking' and r -> 'applies_to' ? 'reform'
                         and (r ->> 'routes' = 'all' or r -> 'routes' ? 'web_form')) as open`,
    )
  )[0]!.open;

async function signedIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, email);
  return page;
}

/**
 * Removes the records a test added on screen, found by a name only this run uses. Registered
 * after the test's workstream, so it runs before the workstream is removed.
 */
function removeAddedByName(name: string): void {
  afterTest(async () => {
    const like = `%${name}%`;
    await query("update submissions set status = 'withdrawn' where status in ('draft', 'proposed', 'returned') and payload::text like $1", [like]);
    for (const [table, key, type] of [
      ['milestones', 'milestone_id', 'milestone'],
      ['activities', 'activity_id', 'activity'],
      ['deliverables', 'deliverable_id', 'deliverable'],
    ] as const) {
      const ids = (await query<{ id: string }>(`select ${key} as id from ${table} where name like $1`, [like])).map((r) => r.id);
      for (const pointing of ['evidence_links', 'notification_log', 'schedule_changes', 'escalations']) await query(`delete from ${pointing} where object_type = $1 and object_id = any($2::text[])`, [type, ids]);
      await query(`delete from ${table} where ${key} = any($1::text[])`, [ids]);
    }
  });
}

test('an instrument is added under a workstream and a milestone under it; once approved both show under Reform instruments', async ({ page }) => {
  const email = await lead('addlead');
  const ws = await addWorkstream('WS-RA1-86', 'RA1', { owner_institution: 'Test central bank' });
  const name = `Warehouse receipt regulation ${RUN}`;
  removeAddedByName(RUN);
  await signIn(page, email);

  // From the workstream's band in Reform instruments.
  await page.goto('/pathway?reform=RA1');
  await page.locator(`tbody[data-workstream="${ws.id}"]`).getByTestId('add-instrument').click();
  await expect(page).toHaveURL(new RegExp(`/items/deliverable/new\\?workstream=${ws.id}$`));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Add a reform instrument');
  await expect(page.getByLabel('Workstream')).toHaveValue(`workstream:${ws.id}`);
  await page.locator('#f-name').fill(name);
  await page.getByLabel('Description').fill('Lets banks lend against stored produce');
  await page.getByLabel('Type of instrument').selectOption('regulation');
  await page.getByLabel('Start', { exact: true }).fill('2026-12-01');
  await page.getByLabel('Due', { exact: true }).fill('2027-06-30');
  await page.getByLabel('Next action').fill('Agree the work plan with the central bank');
  await page.getByLabel('Acceptance criteria').fill('Adopted by the central bank board');
  await chooseApprover(page);
  await page.getByTestId('record-send').click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1&sent=deliverable&to=[0-9a-f-]{36}$/);
  await expect(page.getByTestId('sent')).toHaveText(/^Sent to .+ for approval\. You will be notified when it is approved\.$/);

  const sent = await latestSubmission(email);
  expect(sent.status).toBe('proposed');
  expect(sent.payload.rows).toHaveLength(1);
  expect(sent.payload.rows[0]).toMatchObject({ entity: 'deliverable', op: 'create', fields: { workstream_id: ws.id, name, instrument_type: 'regulation', status: 'not_started', progress_pct: 0 } });
  expect(sent.payload.rows[0]!.id ?? null).toBeNull();
  // Nothing shows until someone else approves it.
  await expect(page.locator(`tbody[data-workstream="${ws.id}"]`)).not.toContainText(name);
  await approveAsSecondAdmin(sent.submission_id);

  const [instrument] = await query<{ id: string }>('select deliverable_id as id from deliverables where name = $1', [name]);
  expect(instrument!.id).toMatch(/^DL-RA1-[0-8][0-9]{2}$/);
  await page.goto('/pathway?reform=RA1');
  const row = page.locator(`tr[data-instrument="${instrument!.id}"]`);
  await expect(row).toContainText(name);
  await expect(row).toContainText('Regulation');
  await expect(row).toContainText('Test central bank');

  // A milestone under the new instrument, from the form (the instrument is offered as a place).
  const milestone = `Draft regulation shared with the banks ${RUN}`;
  await page.goto(`/items/milestone/new?deliverable=${instrument!.id}`);
  await expect(page.getByLabel('Reform instrument, or the reform itself')).toHaveValue(`deliverable:${instrument!.id}`);
  await page.locator('#f-name').fill(milestone);
  await page.getByLabel('Type of milestone').selectOption('consultation');
  await page.getByLabel('Pathway stage').selectOption('consultation');
  await page.getByLabel('Due', { exact: true }).fill('2027-02-15');
  await page.getByLabel('Next action').fill('Send the draft to the banking association');
  await chooseApprover(page);
  await page.getByTestId('record-send').click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1&sent=milestone&to=[0-9a-f-]{36}$/);
  const second = await latestSubmission(email);
  expect(second.payload.rows[0]).toMatchObject({ entity: 'milestone', op: 'create', fields: { scope: 'reform', reform_id: 'RA1', deliverable_id: instrument!.id, name: milestone, is_decision_gate: false } });
  await approveAsSecondAdmin(second.submission_id);

  await page.goto('/pathway?reform=RA1');
  await expect(row.locator('.ins-ms')).toContainText('0 of 1');
  await expect(row.locator('.ins-next')).toContainText(milestone);
  await expect(row.locator('.ins-next')).toContainText('15 Feb 2027');
});

test("a workstream's type is changed from its card: one field is sent, and the approver reads current and proposed", async ({ browser }) => {
  const owner = await contributor('typeowner');
  const approver = await lead('typelead');
  const ws = await addWorkstream('WS-RA1-87', 'RA1', { owner_institution: 'Test central bank', progress_pct: 20, next_action: 'Agree the technical note' });
  const page = await signedIn(browser, owner);
  await page.goto(`/items/workstream/${ws.id}?focus=details`);
  await expect(page.locator('[data-section="card.section_details"]')).toHaveAttribute('open', '');
  await expect(page.getByLabel('Type of workstream')).toHaveValue('regulatory_reform');
  await page.getByLabel('Type of workstream').selectOption('financing_instrument');
  await chooseApprover(page, approver);
  await sendForApproval(page);
  await expect(page.getByTestId('sent')).toBeVisible();
  const sent = await latestSubmission(owner);
  expect(sent.payload.rows[0]).toMatchObject({ entity: 'workstream', op: 'update', id: ws.id });
  expect(sent.payload.rows[0]!.fields).toEqual({ workstream_type: 'financing_instrument' });

  const leadPage = await signedIn(browser, approver);
  await leadPage.goto(`/approvals/${sent.submission_id}`);
  const change = leadPage.locator('.diff tr[data-field="workstream_type"]');
  await expect(change.locator('th')).toHaveText('Type of workstream');
  await expect(change.locator('.current')).toHaveText('Regulatory reform');
  await expect(change.locator('.proposed')).toHaveText('Financing instrument');
  await expect(leadPage.locator('.diff tbody tr')).toHaveCount(1);
  await leadPage.getByRole('button', { name: 'Approve' }).click();
  await expect(leadPage.getByTestId('done')).toContainText('Approved and applied');

  await page.goto(`/items/workstream/${ws.id}?focus=details`);
  await expect(page.getByLabel('Type of workstream')).toHaveValue('financing_instrument');
});

test('Update in a row menu on Pathway opens the update card', async ({ page }) => {
  const email = await contributor('rowupdate');
  // Long overdue, so it is the first row of the reform's own milestones.
  const milestone = await addMilestone('MS-885', 'RA1', email, { planned_date: '2026-01-02', status: 'delayed' });
  await signIn(page, email);
  await page.goto('/pathway?reform=RA1');
  const row = page.locator(`tr[data-item="${milestone.id}"]`);
  await row.getByLabel(`Actions for ${milestone.id}`).click();
  await row.getByRole('link', { name: 'Update', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/items/milestone/${milestone.id}#update-card$`));
  await expect(page.locator('#update-card')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send for approval' })).toBeVisible();
});

/**
 * Makes rule set 1.3.0, which is still stored, the one in force until the test ends. It names
 * no reform in a blocking rule, as every rule set before 1.4.0.
 */
async function useEarlierRuleSet(): Promise<void> {
  const current = (await query<{ v: string }>('select ruleset_version as v from dq_rulesets where is_current'))[0]!.v;
  const make = async (version: string) => {
    await query('update dq_rulesets set is_current = false where is_current');
    await query('update dq_rulesets set is_current = true where ruleset_version = $1', [version]);
  };
  afterTest(() => make(current));
  await make('1.3.0');
}

test("under a rule set that does not check a reform's details the form closes by itself: no Edit link, the page says why, a post is refused", async ({ page, baseURL }) => {
  expect(await reformDetailsOpen()).toBe(true);
  await useEarlierRuleSet();
  expect(await reformDetailsOpen()).toBe(false);
  await signIn(page, await lead('reformwait'));
  await page.goto('/pathway?reform=RA1');
  await expect(page.getByTestId('reform-scope-note')).toBeVisible();
  await expect(page.getByTestId('reform-lead-institutions')).toBeVisible();
  await expect(page.getByTestId('edit-reform')).toHaveCount(0);
  await page.goto('/records/reform/RA1');
  await expect(page.getByTestId('reform-not-open')).toContainText('Reform details cannot be changed on screen for now.');
  await expect(page.locator('#record-form')).toHaveCount(0);
  const post = await page.request.post('/records/reform/RA1', { form: { scope_note: 'Posted although the form is not offered' }, headers: { origin: baseURL! } });
  expect(post.status()).toBe(403);
  expect(await query("select 1 from reforms where scope_note = 'Posted although the form is not offered'")).toHaveLength(0);
});

test("a reform's scope note is edited, approved by someone else, and shows on Pathway", async ({ browser }) => {
  // Rule set 1.4.0 checks a reform's details (decision 152), so the form is offered.
  expect(await reformDetailsOpen()).toBe(true);
  await keepRows('reforms', 'reform_id', ['RA1']);
  const owner = await contributor('reformedit');
  const approver = await lead('reformlead');
  const note = `Credit guarantees and warehouse receipts ${RUN}`;
  const page = await signedIn(browser, owner);
  await page.goto('/pathway?reform=RA1');
  const before = (await page.getByTestId('reform-scope-note').textContent())!.trim();
  await page.getByTestId('edit-reform').click();
  await expect(page).toHaveURL(/\/records\/reform\/RA1$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Edit the details of RA1');
  await expect(page.locator('input[name="reform_id"]')).toHaveCount(0);
  await page.getByLabel('Scope note').fill(note);
  await chooseApprover(page, approver);
  await page.getByTestId('record-send').click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1&sent=reform&to=[0-9a-f-]{36}$/);
  await expect(page.getByTestId('sent')).toHaveText('Sent to E2E reformlead for approval. You will be notified when it is approved.');
  await expect(page.getByTestId('reform-scope-note')).toHaveText(before);
  const first = await latestSubmission(owner);
  expect(first.payload.rows[0]).toMatchObject({ entity: 'reform', op: 'update', id: 'RA1' });
  expect(first.payload.rows[0]!.fields).toEqual({ scope_note: note });

  // A second change while the first still waits replaces it (decision 208): one request for the
  // approver, with what the first one changed kept.
  await page.goto('/records/reform/RA1');
  await page.getByLabel('Scope note').fill(`${note}, second thoughts`);
  await chooseApprover(page, approver);
  await page.getByTestId('record-send').click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1&sent=reform&to=[0-9a-f-]{36}&replaced=1$/);
  await expect(page.getByTestId('sent')).toContainText('It replaces your earlier change that was still waiting.');
  const all = await query<{ status: string }>(
    `select s.status from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.payload -> 'rows' -> 0 ->> 'entity' = 'reform' order by s.created_at`,
    [owner],
  );
  expect(all.map((s) => s.status)).toEqual(['withdrawn', 'proposed']);
  await page.goto('/records/reform/RA1');
  await page.getByLabel('Scope note').fill(note);
  await chooseApprover(page, approver);
  await page.getByTestId('record-send').click();
  await expect(page).toHaveURL(/sent=reform/);
  const sent = await latestSubmission(owner);

  // The person who sent it may not approve it.
  await page.goto(`/approvals/${sent.submission_id}`);
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  const leadPage = await signedIn(browser, approver);
  await leadPage.goto(`/approvals/${sent.submission_id}`);
  // The inbox names the reform, and the page is titled with it.
  await expect(leadPage.locator(`[data-submission="${sent.submission_id}"] .title`)).toHaveText('RA1: Agricultural Finance');
  await expect(leadPage.getByRole('heading', { level: 1 })).toContainText('Reform RA1: Agricultural Finance');
  const change = leadPage.locator('.diff tr[data-field="scope_note"]');
  await expect(change.locator('th')).toHaveText('Scope note');
  await expect(change.locator('.current')).toHaveText(before);
  await expect(change.locator('.proposed')).toHaveText(note);
  await leadPage.getByRole('button', { name: 'Approve' }).click();
  await expect(leadPage.getByTestId('done')).toContainText('Approved and applied');

  await page.goto('/pathway?reform=RA1');
  await expect(page.getByTestId('reform-scope-note')).toHaveText(note);
});

test('the upload page says one record does not need a workbook, and where to go instead', async ({ page }) => {
  await signIn(page, await lead('uploadnote'));
  await page.goto('/uploads/new');
  const note = page.getByTestId('single-record-note');
  await expect(note).toContainText('Only one record to change or add? You do not need a workbook.');
  await expect(note.getByRole('link', { name: 'Find it on Pathway' })).toHaveAttribute('href', '/pathway');
  await expect(note.getByRole('link', { name: 'Search for it' })).toHaveAttribute('href', '/search');
  // New (+) offers the same. (The add form is a page for one task, without the top bar, so the
  // menu is read here, before following the link.)
  const menu = page.getByTestId('new-menu');
  await menu.locator('summary').click();
  await expect(menu.getByRole('link', { name: /Add a record to a reform/ })).toHaveAttribute('href', '/items/deliverable/new');
  await page.keyboard.press('Escape');
  await note.getByRole('link', { name: 'Add a record' }).click();
  await expect(page).toHaveURL(/\/items\/deliverable\/new$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Add a reform instrument');
});

for (const [label, role] of [
  ['viewer', 'viewer_internal'],
  ['counterpart', 'viewer_counterpart'],
] as const) {
  test(`a ${label} sees none of the edit or add controls, and the server refuses a post`, async ({ page, baseURL }) => {
    const ws = await addWorkstream('WS-RA1-88', 'RA1', { owner_institution: 'Test central bank' });
    await addInstrument('DL-RA1-870', ws.id);
    await signIn(page, await createAccount(`noedit${label}`, { role, scope: role === 'viewer_counterpart' ? [{ reformId: 'RA1', canApprove: false }] : [] }));
    await page.goto('/pathway?reform=RA1');
    // They read the reform's view (what a counterpart reads of it is decided elsewhere).
    await expect(page.locator('section[data-reform="RA1"]')).toBeVisible();
    for (const control of ['edit-reform', 'add-workstream', 'add-instrument', 'row-update']) await expect(page.getByTestId(control)).toHaveCount(0);
    await expect(page.locator('[data-add-under]')).toHaveCount(0);
    await expect(page.locator('a[href*="/new?"]')).toHaveCount(0);

    await page.goto(`/items/deliverable/new?workstream=${ws.id}`);
    await expect(page.getByTestId('record-not-allowed')).toBeVisible();
    await expect(page.locator('#record-form')).toHaveCount(0);
    await page.goto('/records/reform/RA1');
    await expect(page.locator('#record-form')).toHaveCount(0);

    const before = (await query<{ n: number }>('select count(*)::int as n from submissions'))[0]!.n;
    const headers = { origin: baseURL! };
    const add = await page.request.post('/items/deliverable/new', { form: { parent: `workstream:${ws.id}`, name: `Posted by a ${label} ${RUN}`, status: 'not_started' }, headers });
    expect(add.status()).toBe(403);
    const edit = await page.request.post('/records/reform/RA1', { form: { scope_note: `Posted by a ${label} ${RUN}` }, headers });
    expect(edit.status()).toBe(403);
    expect((await query<{ n: number }>('select count(*)::int as n from submissions'))[0]!.n).toBe(before);
  });
}

test('the forms and actions read in French', async ({ page }) => {
  const ws = await addWorkstream('WS-RA1-86', 'RA1', { owner_institution: 'Test central bank' });
  await signIn(page, await lead('addfr'));
  await page.goto('/pathway?reform=RA1');
  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByTestId('add-workstream')).toHaveText('Ajouter un axe de travail');
  await expect(page.locator(`tbody[data-workstream="${ws.id}"]`).getByTestId('add-instrument')).toHaveText('Ajouter un instrument');
  await page.getByTestId('add-workstream').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ajouter un axe de travail');
  await expect(page.getByLabel('Type d\'axe de travail')).toBeVisible();
  await expect(page.getByLabel('Institution responsable')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Envoyer pour approbation' })).toBeVisible();
  // A record cannot be saved without its type, so it is not sent without one.
  await page.locator('#f-name').fill(`Financement sur récépissé d'entrepôt ${RUN}`);
  await page.getByRole('button', { name: 'Envoyer pour approbation' }).click();
  await expect(page.locator('[data-hint-for="workstream_type"]')).toContainText('Remplissez ce champ.');
  expect(await query('select 1 from submissions where payload::text like $1', [`%Financement sur récépissé%${RUN}%`])).toHaveLength(0);
  // The gate answers in French too: a new open workstream needs an owner.
  await page.getByLabel('Type d\'axe de travail').selectOption('financing_instrument');
  await chooseApprover(page);
  await page.getByRole('button', { name: 'Envoyer pour approbation' }).click();
  await expect(page.locator('#card-status')).toContainText('Pas encore envoyé');
  await page.goto(`/items/workstream/${ws.id}?focus=details`);
  await expect(page.locator('[data-section="card.section_details"] .section-title')).toHaveText('Nom et détails');
  await expect(page.locator('[data-tally-for="card.section_details"]')).toContainText('remplis');
  await page.goto('/uploads/new');
  await expect(page.getByTestId('single-record-note')).toContainText('Un seul élément à modifier ou à ajouter');
});
