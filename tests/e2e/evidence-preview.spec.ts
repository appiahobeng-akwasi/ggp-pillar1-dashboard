// Attached files are previewed in the dashboard instead of being saved to the reader's device
// (decision 214). A reform lead attaches a PDF, a photo, a spreadsheet and a Word document; the
// approver reads each one beside the decision and approves without leaving the page, and
// Download still downloads. The same preview is in the evidence queue, where a MERL officer
// validates, and on the evidence page that record pages link to. People who may not open a file
// get nothing.
import { expect, test, type Page } from '@playwright/test';
import { randomInt } from 'node:crypto';
import * as XLSX from 'xlsx';
import { docxWith, pdfPage, png, wordParagraph } from '../support/files';
import { chooseApprover, createAccount, query, RUN, signIn, signInAdmin } from './helpers';

// The full Chromium, which has the browser's PDF reader. The slimmer browser the other tests use
// has none and saves every PDF it is given, so it cannot show whether a PDF previews in the page.
test.use({ channel: 'chromium' });

const TITLE = (kind: string) => `Preview ${kind} (${RUN})`;

function workbook(): Buffer {
  const book = XLSX.utils.book_new();
  const rows: unknown[][] = [['Item', 'USD', 'Note'], ['Seeds', 1200.5, `<script>window.fromFile = 1</script> ${RUN}`]];
  for (let r = 3; r <= 150; r++) rows.push([`Line ${r}`, r, '']);
  // One cell far to the right, past the 20 columns shown, with nothing between.
  rows[0]![22] = 'Far column';
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'Budget');
  // A blank row between two filled ones: the file stores nothing for it.
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Checked by MINAGRI'], [], ['Second note']]), 'Notes');
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx', compression: true }) as Buffer;
}

const FILES = [
  { kind: 'pdf', name: 'decree.pdf', mimeType: 'application/pdf', buffer: () => pdfPage(['Ministerial order', `Signed in Kinshasa (${RUN})`]) },
  { kind: 'photo', name: 'scan.png', mimeType: 'image/png', buffer: () => png(randomInt(200, 600), randomInt(200, 600)) },
  { kind: 'sheet', name: 'budget.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: workbook },
  {
    kind: 'word',
    name: 'letter.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: () => docxWith(wordParagraph('Letter of agreement', 'Heading1') + wordParagraph(`The ministry agrees <b>in full</b> (${RUN}).`)),
  },
] as const;

test.afterAll(async () => {
  const titles = FILES.map((f) => TITLE(f.kind));
  const ids = (await query<{ id: string }>('select evidence_id as id from evidence_items where title = any($1::text[])', [titles])).map((r) => r.id);
  if (ids.length > 0) {
    await query('delete from evidence_links where evidence_id = any($1::text[])', [ids]);
    await query('delete from evidence_items where evidence_id = any($1::text[])', [ids]);
  }
});

/** Clicks a link that must save a file, and returns the name the browser was given for it. */
async function downloaded(page: Page, click: () => Promise<void>): Promise<string> {
  const [download] = await Promise.all([page.waitForEvent('download'), click()]);
  return download.suggestedFilename();
}

test('a reviewer previews a PDF, a photo, a spreadsheet and a Word document in the page, and can still download', async ({ browser }) => {
  test.setTimeout(180_000);
  const lead = await createAccount('pvlead', { role: 'reform_lead', scope: [{ reformId: 'RA1', canApprove: false }] });
  const admin = await createAccount('pvadmin', { role: 'programme_admin' });
  const merl = await createAccount('pvmerl', { role: 'merl_officer' });
  const otherLead = await createAccount('pvother', { role: 'reform_lead', scope: [{ reformId: 'RA2', canApprove: true }] });
  const counterpart = await createAccount('pvcp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] });

  // The reform lead attaches the four files to a stage, one update each.
  const leadPage = await (await browser.newContext()).newPage();
  await signIn(leadPage, lead);
  for (const file of FILES) {
    await leadPage.goto('/pathway?reform=RA1&stage=PT-002');
    await leadPage.getByTestId('stage-evidence').locator('details summary').click();
    const form = leadPage.getByTestId('stage-evidence-form');
    await expect(form.locator('datalist#institution-suggestions option').first()).toBeAttached();
    await form.locator('input[name="evidence_file"]').setInputFiles({ name: file.name, mimeType: file.mimeType, buffer: file.buffer() });
    await form.locator('input[name="evidence_title"]').fill(TITLE(file.kind));
    await form.locator('select[name="evidence_type"]').selectOption('signed_agreement');
    await form.locator('input[name="evidence_date"]').fill('2026-12-01');
    await form.locator('input[name="evidence_source"]').fill('MINAGRI');
    await chooseApprover(form, admin);
    await form.getByTestId('stage-evidence-send').click();
    await expect(leadPage.getByTestId('stage-evidence-sent')).toBeVisible();
  }
  const submissions = await query<{ id: string; title: string }>(
    `select s.submission_id::text as id, s.payload -> 'rows' -> 0 -> 'fields' ->> 'title' as title
       from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.status = 'proposed'`,
    [lead],
  );
  const submissionFor = (kind: string) => submissions.find((s) => s.title === TITLE(kind))!.id;

  const page = await (await browser.newContext()).newPage();
  await signInAdmin(page, admin);
  const pane = page.locator('.evidence-pane');
  const box = page.getByTestId('file-preview');
  /** Opens an update and asks for the preview of its file. Nothing may be downloaded by that. */
  const openPreview = async (kind: string) => {
    let saved = 0;
    const count = () => (saved += 1);
    page.on('download', count);
    await page.goto(`/approvals/${submissionFor(kind)}`);
    await expect(box).toHaveCount(0);
    await pane.getByRole('link', { name: 'Show preview' }).click();
    await expect(page).toHaveURL(new RegExp(`/approvals/${submissionFor(kind)}\\?preview=`));
    await expect(box).toBeVisible();
    await page.waitForLoadState('load');
    // The decision is still on the page, beside the file.
    await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
    page.off('download', count);
    expect(saved, 'asking for a preview downloads nothing').toBe(0);
  };

  // PDF: the browser's own reader, in a frame, from an address of this site that sends a PDF and
  // nothing else. Only that response may be framed; the page itself still may not.
  await openPreview('pdf');
  await expect(box).toHaveAttribute('data-kind', 'pdf');
  const frame = box.getByTestId('pdf-frame');
  const frameSrc = (await frame.getAttribute('src'))!.split('#')[0]!;
  expect(frameSrc).toMatch(new RegExp(`^/approvals/${submissionFor('pdf')}/file\\?path=.+&inline=1$`));
  // The browser's own PDF reader opened inside the frame (Chromium runs it as a built-in extension).
  await expect.poll(() => page.frames().some((f) => f.url().startsWith('chrome-extension://'))).toBe(true);
  // A sandboxed frame would be safer still, but browsers switch their PDF reader off in one.
  expect(await frame.getAttribute('sandbox')).toBeNull();
  const sentPdf = await page.request.get(frameSrc);
  expect(sentPdf.status()).toBe(200);
  expect(sentPdf.headers()).toMatchObject({
    'content-type': 'application/pdf',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'SAMEORIGIN',
    'content-security-policy': "frame-ancestors 'self'",
    'cache-control': 'private, no-store',
  });
  expect(sentPdf.headers()['content-disposition']).toMatch(/^inline; filename=".+\.pdf"$/);
  expect((await sentPdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
  expect((await page.request.get(page.url())).headers()['x-frame-options']).toBe('DENY');
  await expect(box.getByTestId('open-new-tab')).toHaveAttribute('href', frameSrc);
  // Download is a separate action, and it does download.
  expect(await downloaded(page, () => box.getByTestId('download-file').click())).toMatch(/\.pdf$/);
  // Closing the preview brings the waiting list back.
  await page.getByTestId('close-preview').click();
  await expect(box).toHaveCount(0);
  expect(await downloaded(page, () => pane.getByTestId('download-file').click())).toMatch(/\.pdf$/);

  // Photo: the picture itself, as before.
  await openPreview('photo');
  await expect(box).toHaveAttribute('data-kind', 'image');
  await expect.poll(() => box.locator('img.preview').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect(await downloaded(page, () => box.getByTestId('download-file').click())).toMatch(/\.png$/);

  // Spreadsheet: a table the server made. The first 100 rows, and the page says so; the other
  // sheet is one link away. A cell that holds markup is shown as text and runs nothing.
  await openPreview('sheet');
  await expect(box).toHaveAttribute('data-kind', 'sheet');
  const table = box.getByTestId('sheet-table');
  await expect(table.locator('tbody tr')).toHaveCount(100);
  await expect(table.locator('tbody tr').nth(1)).toContainText('Seeds');
  await expect(table.locator('tbody tr').nth(1)).toContainText('1200.5');
  await expect(table.locator('tbody tr').nth(1)).toContainText('<script>window.fromFile = 1</script>');
  expect(await page.evaluate(() => (window as { fromFile?: number }).fromFile)).toBeUndefined();
  await expect(box.getByTestId('preview-limits')).toContainText('Showing the first 100 of 150 rows.');
  // The table is three columns wide, and the page still says a column further right was left out.
  await expect(table.locator('thead th')).toHaveCount(3);
  await expect(table).not.toContainText('Far column');
  await expect(box.getByTestId('preview-limits')).toContainText('Showing the first 20 of 23 columns.');
  await box.getByRole('link', { name: 'Notes' }).click();
  await expect(box.getByTestId('sheet-table')).toContainText('Checked by MINAGRI');
  // A blank row in the file is a blank row in the table, not an error page.
  await expect(box.getByTestId('sheet-table').locator('tbody tr')).toHaveCount(3);
  await expect(box.getByTestId('sheet-table').locator('tbody tr').nth(2)).toContainText('Second note');
  await expect(box.getByTestId('preview-limits')).not.toContainText('Showing the first');
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeVisible();
  expect(await downloaded(page, () => box.getByTestId('download-file').click())).toMatch(/\.xlsx$/);

  // Word: the document's text, with a note that it is text only. Markup in it stays text.
  await openPreview('word');
  await expect(box).toHaveAttribute('data-kind', 'document');
  const text = box.getByTestId('document-text');
  await expect(text.getByRole('heading', { name: 'Letter of agreement' })).toBeVisible();
  await expect(text).toContainText(`The ministry agrees <b>in full</b> (${RUN}).`);
  await expect(text.locator('b')).toHaveCount(0);
  await expect(box.getByTestId('preview-limits')).toContainText('Text only');
  expect(await downloaded(page, () => box.getByTestId('download-file').click())).toMatch(/\.docx$/);

  // The approver decides with the file open, and never left the page.
  await openPreview('pdf');
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByTestId('done')).toContainText('Approved');

  // Someone who may not review the update gets no file, in the page or as a download.
  const otherPage = await (await browser.newContext()).newPage();
  await signIn(otherPage, otherLead);
  expect((await otherPage.request.get(frameSrc)).status()).toBe(404);
  expect((await otherPage.request.get(frameSrc.replace('&inline=1', ''), { maxRedirects: 0 })).status()).toBe(404);

  // The evidence queue: a MERL officer reads the file in its card, then validates on the same page.
  const [approved] = await query<{ id: string }>('select evidence_id as id from evidence_items where title = $1', [TITLE('pdf')]);
  const evidenceId = approved!.id;
  const merlPage = await (await browser.newContext()).newPage();
  await signIn(merlPage, merl);
  await merlPage.goto('/evidence?status=pending');
  const card = merlPage.locator(`li[data-evidence="${evidenceId}"]`);
  await card.getByRole('link', { name: 'Show preview' }).click();
  await expect(merlPage).toHaveURL(new RegExp(`/evidence\\?status=pending&preview=${evidenceId}`));
  const queueFrame = card.getByTestId('pdf-frame');
  await expect(queueFrame).toHaveAttribute('src', new RegExp(`^/evidence/${evidenceId}\\?inline=1(#|$)`));
  expect((await merlPage.request.get(`/evidence/${evidenceId}?inline=1`)).headers()['content-type']).toBe('application/pdf');
  expect(await downloaded(merlPage, () => card.getByTestId('file-preview').getByTestId('download-file').click())).toMatch(/\.pdf$/);
  await card.getByRole('button', { name: 'Mark validated' }).click();
  await expect(merlPage.getByTestId('evidence-done')).toContainText('Evidence marked as validated.');

  // A record's page links to the evidence page, where the file is previewed, not downloaded.
  await leadPage.goto('/pathway?reform=RA1&stage=PT-002');
  await leadPage.getByTestId('stage-evidence-list').getByRole('link', { name: TITLE('pdf') }).click();
  await expect(leadPage).toHaveURL(new RegExp(`/evidence/${evidenceId}/view$`));
  await expect(leadPage.getByRole('heading', { level: 1 })).toHaveText(TITLE('pdf'));
  await expect(leadPage.getByTestId('evidence-facts')).toContainText('MINAGRI');
  await expect(leadPage.getByTestId('pdf-frame')).toHaveAttribute('src', new RegExp(`^/evidence/${evidenceId}\\?inline=1(#|$)`));
  expect(await downloaded(leadPage, () => leadPage.getByTestId('download-file').click())).toMatch(/\.pdf$/);

  // Restricted evidence is not a counterpart's to read: no page, no file.
  const counterpartPage = await (await browser.newContext()).newPage();
  await signIn(counterpartPage, counterpart);
  const refused = await counterpartPage.goto(`/evidence/${evidenceId}/view`);
  expect(refused!.status()).toBe(404);
  await expect(counterpartPage.getByTestId('evidence-not-found')).toBeVisible();
  await expect(counterpartPage.getByTestId('file-preview')).toHaveCount(0);
  expect((await counterpartPage.request.get(`/evidence/${evidenceId}?inline=1`)).status()).toBe(404);
  expect((await counterpartPage.request.get(`/evidence/${evidenceId}`, { maxRedirects: 0 })).status()).toBe(404);
});
