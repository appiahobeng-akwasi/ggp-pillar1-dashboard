// Build step 7 acceptance: upload the template, see red and amber cells, download the gap list,
// fix a cell in the preview, pass; file rules on real files; the same file twice; no JavaScript.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import * as XLSX from 'xlsx';
import { csv, workbook, type BookSpec } from '../support/workbooks';
import { addMilestone, afterTest, chooseApprover, createAccount, query, removeMilestones, removeTestRecords, removeWorkstreams, RUN, signIn } from './helpers';

// Records of this file's own: milestones MS-820 and MS-821, and what the 1.2.0 upload creates
// (workstream WS-RA3-86, instrument DL-RA3-860, activity AC-RA3-8600).
test.afterEach(removeTestRecords);

const FILE_LABEL = 'Excel file (.xlsx) or CSV, up to 5 MB';
async function uploadFile(page: Page, name: string, buffer: Buffer): Promise<string> {
  // The Bulk upload page holds the template, the form and the person's uploads in one view.
  await page.goto('/uploads');
  await page.getByLabel(FILE_LABEL).setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await page.waitForURL(/\/uploads\/[0-9a-f-]{36}$/);
  return uploadIdFrom(page.url());
}

const uploadIdFrom = (url: string) => /\/uploads\/([0-9a-f-]{36})/.exec(url)?.[1] ?? '';

test('upload, see what to fix, fix it in the preview, pass; the same file again is refused', async ({ page }) => {
  const email = await createAccount('bulklead', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  await addMilestone('MS-820', 'RA1', email);
  const file = workbook({
    sheets: {
      Milestones: [
        {
          milestone_id: 'MS-820',
          status: 'finished',
          forecast_date: new Date(Date.UTC(2026, 11, 20)),
          blocker: 'Waiting for the ministry to confirm the date',
          next_action: 'Hold the validation meeting',
          comments: `Test run ${RUN}`,
        },
      ],
    },
  });
  await signIn(page, email);
  // The menu's link opens Bulk upload, with the template and the upload form on the same page
  // (decision 203): no second step before the file can be chosen.
  await page.getByTestId('nav-work').getByRole('link', { name: 'Bulk upload' }).click();
  await expect(page).toHaveURL(/\/uploads$/);
  await page.getByLabel(FILE_LABEL).setInputFiles({ name: 'ra1-update.xlsx', mimeType: 'application/octet-stream', buffer: file });
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await page.waitForURL(/\/uploads\/[0-9a-f-]{36}$/);
  const id = uploadIdFrom(page.url());

  await expect(page.getByTestId('summary')).toContainText('has not passed yet');
  // Rows to fix are counted, with a link down to them, and each problem links to its rule.
  await expect(page.getByTestId('fix-rows')).toContainText('Rows to fix');
  await expect(page.locator('.rule-link').first()).toHaveAttribute('href', /\/rules\?open=/);
  await expect(page.locator('[data-cell="status2"]')).toHaveClass(/cell-red/);
  // The table scrolls sideways inside itself. A flagged cell that is out of view must not make the
  // whole page scroll sideways (its hidden label once did).
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 600, height: 800 });
  const widths = await page.evaluate(() => ({
    cell: document.querySelector('[data-cell="status2"]')!.getBoundingClientRect().left,
    screen: window.innerWidth,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
  expect(widths.cell).toBeGreaterThan(widths.screen);
  expect(widths.sideways).toBeLessThanOrEqual(0);
  await page.setViewportSize(size);
  await expect(page.locator('.problems')).toContainText('"finished" is not an accepted value for status');
  const stored = await query<{ cell: string }>(
    "select f.cell from dq_findings f join dq_runs r using (dq_run_id) where r.submission_id = $1 and f.rule_id = 'B04'",
    [id],
  );
  expect(stored[0]!.cell).toBe('L2');

  const gaps = await page.request.get(`/uploads/${id}/gaps.csv`);
  expect(gaps.headers()['content-type']).toContain('text/csv');
  const text = await gaps.text();
  expect(text).toContain('"Milestones","2","L2","status","finished","B04"');

  await page.getByLabel('status Row 2').fill('delayed');
  await page.getByRole('button', { name: 'Save fixes and check again' }).click();
  await expect(page.getByTestId('summary')).toContainText('passed the checks');
  const state = await query<{ status: string; attempts: number }>(
    'select s.status, (select count(*)::int from dq_runs r where r.submission_id = s.submission_id) as attempts from submissions s where s.submission_id = $1',
    [id],
  );
  expect(state[0]).toEqual({ status: 'proposed', attempts: 2 });
  // The file is in template 1.1.0, the one the dashboard offers, and was checked under the current
  // rule set; the preview has only the columns that file has.
  const logged = await query<{ template_version: string; ruleset_version: string; threshold: string }>(
    `select b.template_version, r.ruleset_version, r.threshold::text from submissions s join upload_batches b using (batch_id)
       join dq_runs r on r.dq_run_id = s.dq_run_id where s.submission_id = $1`,
    [id],
  );
  expect(logged[0]).toEqual({ template_version: '1.1.0', ruleset_version: '1.6.1', threshold: '80.0' });
  await page.goto(`/uploads/${id}?all=1`);
  await expect(page.locator('.grid thead th').filter({ hasText: 'acceptance_criteria' })).toHaveCount(1);
  await expect(page.locator('.grid thead th').filter({ hasText: 'owner_institution' })).toHaveCount(0);

  // The same file again: it was already accepted (F08).
  await page.goto('/uploads/new');
  await page.getByLabel('Excel file (.xlsx) or CSV, up to 5 MB').setInputFiles({ name: 'ra1-update.xlsx', mimeType: 'application/octet-stream', buffer: file });
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await page.waitForURL((url) => uploadIdFrom(url.toString()) !== '' && uploadIdFrom(url.toString()) !== id);
  await expect(page.locator('.file-problems')).toContainText('This exact file was already accepted');
});

test('file rules on real files: a macro file and a renamed heading are refused before any row is read', async ({ page }) => {
  // MERL officers can upload and do not need MFA, which keeps this test short.
  const merl = await createAccount('bulkmerl', { role: 'merl_officer' });
  await signIn(page, merl);
  await page.goto('/uploads/new');
  await page.getByLabel('Excel file (.xlsx) or CSV, up to 5 MB').setInputFiles({
    name: 'values.xlsm',
    mimeType: 'application/octet-stream',
    buffer: workbook({ sheets: { Indicator_Values: [{ indicator_code: 'O1.1' }] }, macro: true }),
  });
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await page.waitForURL(/\/uploads\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('summary')).toContainText('The file itself could not be accepted');
  await expect(page.locator('.file-problems')).toContainText('This file type is not accepted');

  await page.goto('/uploads/new');
  await page.getByLabel('Excel file (.xlsx) or CSV, up to 5 MB').setInputFiles({
    name: 'values.xlsx',
    mimeType: 'application/octet-stream',
    buffer: workbook({ sheets: { Indicator_Values: [{ indicator_code: 'O1.1' }] }, headers: { Indicator_Values: ['indicator', 'value'] } }),
  });
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await page.waitForURL(/\/uploads\/[0-9a-f-]{36}$/);
  await expect(page.locator('.file-problems')).toContainText('The column headings on sheet Indicator_Values were changed');
  const id = uploadIdFrom(page.url());
  const response = await page.request.post(`/uploads/${id}`, {
    headers: { origin: new URL(page.url()).origin },
    form: { retry: '1' },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(await query('select status from submissions where submission_id = $1', [id])).toEqual([{ status: 'rejected_by_gate' }]);
  const runs = await query<{ file_failures: number }>('select file_failures from dq_runs where submission_id = $1', [id]);
  expect(runs).toHaveLength(1);
  expect(runs[0]!.file_failures).toBeGreaterThan(0);
});

test('MERL uploads indicator values as a CSV without JavaScript, and they pass', async ({ browser }) => {
  const email = await createAccount('bulknojs', { role: 'merl_officer' });
  const code = (await query<{ code: string }>('select indicator_code as code from indicators order by indicator_code limit 1'))[0]!.code;
  const withJs = await browser.newContext();
  await signIn(await withJs.newPage(), email);
  const cookies = await withJs.cookies();
  await withJs.close();

  const context = await browser.newContext({ javaScriptEnabled: false });
  await context.addCookies(cookies);
  const page = await context.newPage();
  await page.goto('/uploads/new');
  const file = csv('Indicator_Values', [
    { indicator_code: code, reform_id: 'RA2', period_end: '2026-10-31', value: '7', confidence: 'medium', evidence_basis: 'Ministry register, October extract', comment: `Test run ${RUN}`, reported_by_email: 'focal.point@example.org' },
  ]);
  await page.getByLabel('Excel file (.xlsx) or CSV, up to 5 MB').setInputFiles({ name: 'indicator-values.csv', mimeType: 'text/csv', buffer: file });
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await expect(page.getByTestId('summary')).toContainText('passed the checks');
  const batch = await query<{ reported_by_emails: string[]; sheets_found: string[] }>(
    'select b.reported_by_emails, b.sheets_found from upload_batches b join app_users u on u.user_id = b.uploaded_by where u.email = $1',
    [email],
  );
  expect(batch[0]).toEqual({ reported_by_emails: ['focal.point@example.org'], sheets_found: ['Indicator_Values'] });
  await context.close();
});

test('contributors use the update card, not bulk upload', async ({ page }) => {
  const email = await createAccount('bulkcontrib', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  await signIn(page, email);
  await expect(page.getByRole('link', { name: 'Bulk upload' })).toHaveCount(0);
  await page.goto('/uploads');
  await expect(page.locator('main')).toContainText('Bulk upload is for programme administrators');
});

// --- Template 1.2.0 and rule set 1.4.0 (decisions 147 and 148) -----------------------------------

const INSTITUTION = `Test institution ${RUN}`;
const day = (year: number, month: number, date: number) => new Date(Date.UTC(year, month - 1, date));

/** A new workstream, a reform instrument under it, an activity and a milestone, with no named person. */
function newInstrument(institution: string | null): BookSpec['sheets'] {
  return {
    Workstreams: [
      { workstream_id: 'WS-RA3-86', reform_id: 'RA3', name: `Test workstream WS-RA3-86 (${RUN})`, workstream_type: 'regulatory_reform', start_date: day(2026, 11, 1), due_date: day(2027, 6, 30), status: 'on_track', progress_pct: 20, next_action: 'Agree the drafting plan', comments: `Test run ${RUN}`, owner_institution: institution },
    ],
    Deliverables: [
      { deliverable_id: 'DL-RA3-860', workstream_id: 'WS-RA3-86', name: `Test instrument DL-RA3-860 (${RUN})`, description: 'A ministerial order used only by this test', start_date: day(2026, 11, 1), due_date: day(2027, 5, 31), status: 'on_track', progress_pct: 30, next_action: 'Draft the order', acceptance_criteria: 'Order signed and published', instrument_type: 'ministerial_order' },
    ],
    Activities: [
      { activity_id: 'AC-RA3-8600', deliverable_id: 'DL-RA3-860', name: `Test activity AC-RA3-8600 (${RUN})`, start_date: day(2026, 11, 1), due_date: day(2027, 1, 31), status: 'on_track', progress_pct: 10, next_action: 'Collect the existing texts' },
    ],
    Milestones: [
      { milestone_id: 'MS-821', reform_id: 'RA3', deliverable_id: 'DL-RA3-860', name: `Test milestone MS-821 (${RUN})`, milestone_type: 'legal', pathway_stage: 'technical_design', is_decision_gate: 'no', planned_date: day(2027, 2, 15), status: 'on_track', next_action: 'Send the draft for comment' },
    ],
  };
}

test('the upload page offers template 1.1.0 until the newer one is agreed', async ({ page }) => {
  await signIn(page, await createAccount('bulkoffer', { role: 'merl_officer' }));
  await page.goto('/uploads/new');
  const link = page.getByTestId('template-download');
  await expect(link).toHaveText('Or the blank template (version 1.1.0)');
  await expect(link).toHaveAttribute('download', 'Bulk_Upload_Template_v1.1.0.xlsx');
  // The file behind the link is the 1.1.0 workbook.
  const file = await page.request.get((await link.getAttribute('href'))!);
  expect(file.ok()).toBe(true);
  expect((await file.body()).equals(readFileSync('templates/Bulk_Upload_Template_v1.1.0.xlsx'))).toBe(true);

  // Decision 177: the main button gives the template pre-filled with this person's items.
  const prefilled = await page.request.get((await page.getByTestId('template-prefilled').getAttribute('href'))!);
  expect(prefilled.ok()).toBe(true);
  expect(prefilled.headers()['content-disposition']).toMatch(/Bulk_Upload_Template_v1\.1\.0_\d{4}-\d{2}-\d{2}\.xlsx/);
  const book = XLSX.read(await prefilled.body(), { type: 'buffer' });
  expect(book.SheetNames).toContain('New_IDs');
  expect(book.Sheets['README']!['A4']?.v).toBe('Pre-filled for');
  expect(XLSX.utils.sheet_to_json(book.Sheets['Milestones']!).length).toBeGreaterThan(0);
});

test('a 1.2.0 file with an institution and no named person passes, someone else approves it, and Pathway shows the institution and the kind', async ({ page, browser }) => {
  const uploader = await createAccount('bulk12lead', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  const approver = await createAccount('bulk12approver', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  await removeWorkstreams('WS-RA3-86');
  afterTest(() => removeWorkstreams('WS-RA3-86'));

  await signIn(page, uploader);
  const id = await uploadFile(page, 'ra3-new-instrument.xlsx', workbook({ template: '1.2.0', sheets: newInstrument(INSTITUTION) }));
  await expect(page.getByTestId('summary')).toContainText('passed the checks');
  await expect(page.getByTestId('score')).toContainText('100');
  const run = await query<{ status: string; template_version: string; ruleset_version: string; threshold: string; outcome: string; blocking_failures: number; quality_score: string }>(
    `select s.status, b.template_version, r.ruleset_version, r.threshold::text, r.outcome, r.blocking_failures, r.quality_score::text
       from submissions s join upload_batches b using (batch_id) join dq_runs r on r.dq_run_id = s.dq_run_id where s.submission_id = $1`,
    [id],
  );
  expect(run[0]).toEqual({ status: 'proposed', template_version: '1.2.0', ruleset_version: '1.6.1', threshold: '80.0', outcome: 'pass', blocking_failures: 0, quality_score: '100.0' });
  // The preview shows the two new columns, as the file has them.
  await page.goto(`/uploads/${id}?sheet=Deliverables&all=1`);
  await expect(page.locator('[data-cell="instrument_type2"]')).toHaveText('ministerial_order');
  await page.goto(`/uploads/${id}?sheet=Workstreams&all=1`);
  await expect(page.locator('[data-cell="owner_institution2"]')).toHaveText(INSTITUTION);
  // Nothing appears on the dashboard before approval, and the uploader cannot approve their own upload.
  expect(await query("select 1 from workstreams where workstream_id = 'WS-RA3-86'")).toEqual([]);
  await page.goto('/approvals');
  await expect(page.locator(`[data-submission="${id}"]`)).toHaveCount(0);

  const approverContext = await browser.newContext();
  const approverPage = await approverContext.newPage();
  await signIn(approverPage, approver);
  await approverPage.getByTestId('nav-approvals').click();
  await approverPage.locator(`[data-submission="${id}"] a`).click();
  await expect(approverPage.getByTestId('quality')).toContainText('Quality score 100 (pass mark 80)');
  await approverPage.getByRole('button', { name: 'Approve' }).click();
  await expect(approverPage.getByTestId('done')).toContainText('Approved and applied');
  const applied = await query<{ status: string; own: boolean }>('select status, reviewer = submitted_by as own from submissions where submission_id = $1', [id]);
  expect(applied[0]).toEqual({ status: 'applied', own: false });

  // Pathway, the reform's own view: the workstream with its institution, the instrument with its kind.
  await approverPage.goto('/pathway?reform=RA3');
  const table = approverPage.locator('[data-reform="RA3"] details[data-fold="ra3-instruments"]').getByTestId('instruments');
  await expect(table.locator('tbody[data-workstream="WS-RA3-86"] .ins-group')).toContainText(INSTITUTION);
  const row = table.locator('tr[data-instrument="DL-RA3-860"]');
  await expect(row.locator('.ins-name .ins-sub')).toHaveText('Ministerial order');
  await expect(row.locator('.ins-inst')).toContainText(INSTITUTION);
  await expect(row.locator('.ins-next').getByRole('link')).toHaveAttribute('href', '/items/milestone/MS-821');
  // No person was named anywhere: the institution is the owner.
  expect(await query("select 1 from v_delivery_items where object_id in ('WS-RA3-86', 'DL-RA3-860', 'AC-RA3-8600', 'MS-821') and owner_person_id is not null")).toEqual([]);
  await approverContext.close();
});

test('the same rows with neither an institution nor a person are refused, and the message says what to give, in English and French', async ({ page }) => {
  const uploader = await createAccount('bulk12none', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  await removeWorkstreams('WS-RA3-86');
  afterTest(() => removeWorkstreams('WS-RA3-86'));
  await signIn(page, uploader);
  const id = await uploadFile(page, 'ra3-new-instrument-no-owner.xlsx', workbook({ template: '1.2.0', sheets: newInstrument(null) }));
  await expect(page.getByTestId('summary')).toContainText('has not passed yet');
  await expect(page.locator('[data-cell="owner_institution2"]')).toHaveClass(/cell-red/);
  await expect(page.locator('.problems').first()).toContainText('No owner. Give the institution that owns this item, or a named person.');
  const runs = await query<{ outcome: string; blocking_failures: number; ruleset_version: string }>('select outcome, blocking_failures, ruleset_version from dq_runs where submission_id = $1', [id]);
  expect(runs).toEqual([{ outcome: 'reject', blocking_failures: 4, ruleset_version: '1.6.1' }]);

  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('.problems').first()).toContainText("Aucun responsable. Indiquez l'institution responsable de cet élément, ou une personne nommée.");

  // Fixed in the preview: naming the institution on the workstream covers what sits under it.
  await page.getByRole('banner').getByRole('button', { name: 'EN', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByLabel('owner_institution Row 2').fill(INSTITUTION);
  await page.getByRole('button', { name: 'Save fixes and check again' }).click();
  await expect(page.getByTestId('summary')).toContainText('passed the checks');
  expect(await query('select status from submissions where submission_id = $1', [id])).toEqual([{ status: 'proposed' }]);
});

test('Send to on a bulk upload: a person who cannot approve every row is caught, and choosing again sends it to them (decision 181)', async ({ page }) => {
  const uploader = await createAccount('bulksendto', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  const ra3Lead = await createAccount('bulksendto3', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  const ra1Lead = await createAccount('bulksendto1', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  const idOf = async (email: string) => (await query<{ user_id: string }>('select user_id from app_users where email = $1', [email]))[0]!.user_id;
  await removeWorkstreams('WS-RA3-86');
  afterTest(() => removeWorkstreams('WS-RA3-86'));

  await signIn(page, uploader);
  await page.goto('/uploads/new');
  // Anyone who may approve it is the default; both leads are on the list.
  await expect(page.locator('#approver')).toHaveValue('');
  await page.locator('#approver').selectOption(await idOf(ra1Lead));
  // Its own institution, so the file is not byte for byte the one approved by the 1.2.0 test above:
  // that one would be refused here as already accepted (F08).
  const file = workbook({ template: '1.2.0', sheets: newInstrument(`${INSTITUTION} (send to)`) });
  await page.getByLabel(FILE_LABEL).setInputFiles({ name: 'send-to.xlsx', mimeType: 'application/octet-stream', buffer: file });
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await page.waitForURL(/\/uploads\/[0-9a-f-]{36}\?problem=approver_not_allowed$/);
  const id = uploadIdFrom(page.url());

  // The RA1 lead cannot approve RA3 rows: nothing is checked or sent, and the file is not asked for again.
  const choose = page.getByTestId('choose-approver');
  await expect(choose).toContainText('cannot approve every row in this file');
  expect((await query<{ status: string; runs: number }>('select status, (select count(*)::int from dq_runs where submission_id = $1) as runs from submissions where submission_id = $1', [id]))[0]).toEqual({ status: 'draft', runs: 0 });
  await expect(choose.locator(`#approver option[value="${await idOf(ra1Lead)}"]`)).toHaveCount(0);
  await choose.locator('#approver').selectOption(await idOf(ra3Lead));
  await choose.getByRole('button', { name: 'Check and send' }).click();

  await expect(page.getByTestId('summary')).toContainText('passed the checks');
  await expect(page.getByTestId('sent-to')).toHaveText('Sent to E2E bulksendto3 for approval. You will be notified when it is approved.');
  const sent = await query<{ status: string; to_chosen: boolean }>('select status, assigned_approver = $2 as to_chosen from submissions where submission_id = $1', [id, await idOf(ra3Lead)]);
  expect(sent[0]).toEqual({ status: 'proposed', to_chosen: true });
});

test('a new row the database cannot save goes back to its sender with the reason, and is logged', async ({ browser }) => {
  // No blocking rule asks a new row for its name, so the file passes the checks (Q08 only lowers
  // the score). The approval used to fail with no reason given and nothing logged.
  const sender = await createAccount('nonamelead', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  const approver = await createAccount('nonameapprover', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  afterTest(() => removeMilestones('MS-822', 'MS-823', 'MS-824'));
  const row = (id: string, name: string | null) => ({
    milestone_id: id,
    reform_id: 'RA1',
    ...(name ? { name } : {}),
    milestone_type: 'consultation',
    pathway_stage: 'consultation',
    is_decision_gate: 'no',
    owner_email: sender,
    planned_date: new Date(Date.UTC(2027, 1, 26)),
    status: 'not_started',
    next_action: `Book the room. Test run ${RUN}`,
  });
  // Two complete rows keep the file's score over the pass mark; the third has no name.
  const file = workbook({
    sheets: { Milestones: [row('MS-823', `Consultation in Goma ${RUN}`), row('MS-824', `Consultation in Bukavu ${RUN}`), row('MS-822', null)] },
  });
  const senderPage = await (await browser.newContext()).newPage();
  await signIn(senderPage, sender);
  await senderPage.goto('/uploads');
  await senderPage.getByLabel(FILE_LABEL).setInputFiles({ name: 'no-name.xlsx', mimeType: 'application/octet-stream', buffer: file });
  await chooseApprover(senderPage, approver);
  await senderPage.getByRole('button', { name: 'Upload and check' }).click();
  await senderPage.waitForURL(/\/uploads\/[0-9a-f-]{36}$/);
  const id = uploadIdFrom(senderPage.url());
  await expect(senderPage.getByTestId('summary')).toContainText('waiting for approval');

  const approverPage = await (await browser.newContext()).newPage();
  await signIn(approverPage, approver);
  await approverPage.goto(`/approvals/${id}`);
  await approverPage.getByRole('button', { name: 'Approve' }).click();
  await expect(approverPage.getByTestId('done')).toContainText('it went back to the person who sent it');
  await expect(approverPage.getByTestId('done')).toContainText('such as the name of a new item');
  const rows = await query<{ status: string; review_note: string; created: number }>(
    "select s.status, s.review_note, (select count(*)::int from milestones where milestone_id = 'MS-822') as created from submissions s where s.submission_id = $1",
    [id],
  );
  expect(rows[0]).toMatchObject({ status: 'returned', created: 0 });
  expect(rows[0]!.review_note).toContain('Fill it in and send it again.');
  const logged = await query<{ column: string | null }>("select detail ->> 'column' as column from error_log where path = $1", [`/approvals/${id}`]);
  expect(logged).toEqual([{ column: 'name' }]);

  // The sender's page says it came back, not that it is still waiting.
  await senderPage.reload();
  await expect(senderPage.getByTestId('summary')).toContainText('Returned for changes.');
  await expect(senderPage.getByTestId('summary')).not.toContainText('waiting for approval');
});
