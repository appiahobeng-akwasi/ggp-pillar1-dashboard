// On-screen evidence upload on the Pathway stage side panel: a reform lead attaches a file to a
// stage without touching Excel, goes through the gate and approval, MERL validates it, and the
// stage gate's evidence check turns green. Counterparts read the entry without the form or file.
import { expect, test } from '@playwright/test';
import { randomInt } from 'node:crypto';
import { docx, png } from '../support/files';
import { chooseApprover, createAccount, query, RUN, signIn, signInAdmin } from './helpers';

const TITLE = `Signed RA1 Reform Charter (${RUN})`;

test.afterAll(async () => {
  const rows = await query<{ id: string }>('select evidence_id as id from evidence_items where title = $1', [TITLE]);
  const ids = rows.map((r) => r.id);
  if (ids.length > 0) {
    await query('delete from evidence_links where evidence_id = any($1::text[])', [ids]);
    await query('delete from evidence_items where evidence_id = any($1::text[])', [ids]);
  }
});

test('a reform lead attaches stage evidence on screen; once approved and validated the stage gate check turns met', async ({ browser }) => {
  test.setTimeout(90_000);
  const lead = await createAccount('stageevlead', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: false }] });
  const admin = await createAccount('stageevadmin', { role: 'programme_admin' });
  const merl = await createAccount('stageevmerl', { role: 'merl_officer' });
  const counterpart = await createAccount('stageevcp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] });

  const leadPage = await (await browser.newContext()).newPage();
  await signIn(leadPage, lead);
  await leadPage.goto('/pathway?reform=RA1&stage=PT-002');

  const section = leadPage.getByTestId('stage-evidence');
  await expect(section).toBeVisible();
  await expect(section).toContainText('No evidence linked yet.');

  // Empty send: refused with a plain message.
  await section.locator('details summary').click();
  const form = leadPage.getByTestId('stage-evidence-form');
  await chooseApprover(form, admin);
  await form.getByTestId('stage-evidence-send').click();
  await expect(leadPage.getByTestId('stage-evidence-error')).toContainText('Attach a file or enter a web link');

  // A macro Word document is refused before creating a submission.
  await form.locator('input[name="evidence_file"]').setInputFiles({
    name: 'bad-charter.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: docx(true),
  });
  await form.locator('input[name="evidence_title"]').fill(TITLE);
  await form.locator('select[name="evidence_type"]').selectOption('signed_agreement');
  await form.locator('input[name="evidence_date"]').fill('2026-12-01');
  await form.locator('input[name="evidence_source"]').fill('MINAGRI');
  await chooseApprover(form, admin);
  await form.getByTestId('stage-evidence-send').click();
  await expect(leadPage.getByTestId('stage-evidence-error')).toContainText('macros');

  // Attach a real PNG image (unique dimensions so SHA-256 never collides across runs) and send!
  await expect(form.locator('datalist#institution-suggestions option').first()).toBeAttached();
  await form.locator('input[name="evidence_file"]').setInputFiles({
    name: 'ra1-charter-scan.png',
    mimeType: 'image/png',
    buffer: png(randomInt(200, 600), randomInt(200, 600)),
  });
  await form.locator('input[name="evidence_title"]').fill(TITLE);
  await form.locator('select[name="evidence_type"]').selectOption('signed_agreement');
  await form.locator('input[name="evidence_date"]').fill('2026-12-01');
  await form.locator('input[name="evidence_source"]').fill('MINAGRI');
  await chooseApprover(form, admin);
  await form.getByTestId('stage-evidence-send').click();
  await expect(leadPage.getByTestId('stage-evidence-sent')).toBeVisible();

  const [submission] = await query<{ id: string }>(
    `select s.submission_id::text as id from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.status = 'proposed' order by s.created_at desc limit 1`,
    [lead],
  );
  expect(submission).toBeTruthy();

  // Programme Admin previews the file in Approvals and approves.
  const adminPage = await (await browser.newContext()).newPage();
  await signInAdmin(adminPage, admin);
  await adminPage.goto(`/approvals/${submission!.id}`);
  await expect(adminPage.locator('main')).toContainText(TITLE);
  await adminPage.getByRole('link', { name: 'Show preview' }).click();
  const previewSrc = await adminPage.locator('img.preview').getAttribute('src');
  const previewRes = await adminPage.request.get(previewSrc!);
  expect(previewRes.status()).toBe(200);
  expect(previewRes.headers()['content-type']).toMatch(/^image\//);
  await adminPage.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(adminPage.getByTestId('done')).toContainText('Approved');

  // Back on Pathway: evidence shows as linked (Not yet validated), stage gate still open (0 of 1).
  await leadPage.goto('/pathway?reform=RA1&stage=PT-002');
  const list = leadPage.getByTestId('stage-evidence-list');
  await expect(list).toContainText(TITLE);
  await expect(list).toContainText('Not yet validated');
  const fileHref = await list.getByRole('link', { name: TITLE }).getAttribute('href');
  expect(fileHref).toMatch(/^\/evidence\/EV-\d+/);
  const evId = /^\/evidence\/(EV-\d+)/.exec(fileHref!)![1]!;
  await expect(leadPage.getByTestId('stage-gate').locator('li[data-check="evidence"]')).toHaveAttribute('data-met', 'false');

  // MERL Officer opens the stage, follows the queue link, and validates the evidence.
  const merlPage = await (await browser.newContext()).newPage();
  await signIn(merlPage, merl);
  await merlPage.goto('/pathway?reform=RA1&stage=PT-002');
  await merlPage.getByTestId('stage-evidence-validate').click();
  await expect(merlPage).toHaveURL(/\/evidence\?status=pending$/);
  await merlPage.locator(`li[data-evidence="${evId}"]`).getByRole('button', { name: 'Mark validated' }).click();
  await expect(merlPage.getByTestId('evidence-done')).toContainText('Evidence marked as validated.');

  // Stage gate check_evidence is now MET!
  await leadPage.goto('/pathway?reform=RA1&stage=PT-002');
  await expect(leadPage.getByTestId('stage-evidence-list')).toContainText('Validated');
  const evCheck = leadPage.getByTestId('stage-gate').locator('li[data-check="evidence"]');
  await expect(evCheck).toHaveAttribute('data-met', 'true');
  await expect(evCheck).toContainText('1 of 1 evidence items validated.');

  // Government counterpart sees the title and status, never the upload form or restricted file link.
  const cpPage = await (await browser.newContext()).newPage();
  await signIn(cpPage, counterpart);
  await cpPage.goto('/pathway?reform=RA1&stage=PT-002');
  await expect(cpPage.getByTestId('stage-evidence-list')).toContainText(TITLE);
  await expect(cpPage.getByTestId('stage-evidence-list')).toContainText('Validated');
  await expect(cpPage.getByTestId('stage-evidence-list').locator('a[href^="/evidence/"]')).toHaveCount(0);
  await expect(cpPage.getByTestId('stage-evidence-form')).toHaveCount(0);

  // French labels render cleanly.
  await leadPage.goto('/pathway?reform=RA1');
  await leadPage.getByRole('button', { name: 'FR', exact: true }).click();
  await leadPage.goto('/pathway?reform=RA1&stage=PT-002');
  await expect(leadPage.getByTestId('stage-evidence')).toContainText("Preuves de l'étape");
  await expect(leadPage.getByTestId('stage-evidence')).toContainText('Joindre une preuve à cette étape');
});

test('a contributor attaches a web-link evidence item to a stage without JavaScript', async ({ browser }) => {
  const contrib = await createAccount('stageevnojs', { role: 'contributor', scope: [{ reformId: 'RA1', canApprove: false }] });
  const lead = await createAccount('stageevapprover', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: true }] });
  const withJs = await (await browser.newContext()).newPage();
  await signIn(withJs, contrib);
  const plainCtx = await browser.newContext({ javaScriptEnabled: false });
  await plainCtx.addCookies(await withJs.context().cookies());
  const plain = await plainCtx.newPage();

  await plain.goto('/pathway?reform=RA1&stage=PT-002');
  await plain.getByTestId('stage-evidence').locator('details summary').click();
  const form = plain.getByTestId('stage-evidence-form');
  await form.locator('input[name="evidence_title"]').fill(`RA1 Ministerial Circular Link (${RUN})`);
  await form.locator('select[name="evidence_type"]').selectOption('circular');
  await form.locator('input[name="evidence_date"]').fill('2026-12-02');
  await form.locator('input[name="evidence_source"]').fill('BCC');
  await form.locator('input[name="evidence_url"]').fill('https://example.org/ra1-circular.pdf');
  await chooseApprover(form, lead);
  await form.getByTestId('stage-evidence-send').click();
  await expect(plain.getByTestId('stage-evidence-sent')).toBeVisible();

  // Cleanup the proposed submission so other tests see an untouched approvals queue.
  await query(
    `update submissions set status = 'withdrawn'
      where submitted_by = (select user_id from app_users where email = $1) and status = 'proposed'`,
    [contrib],
  );
  await plainCtx.close();
  await withJs.close();
});
