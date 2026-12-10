// Connections (decision 213): the graph of how the records link. Exploring (a dot opens the side
// panel; "near this"; the filters; search), the Gaps view for programme staff, what a government
// counterpart sees, a crowded graph, French, no JavaScript, the motion, and the Slow 3G budget.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { addDecision, addInstrument, addMilestone, addRisk, addWorkstream, afterTest, createAccount, query, removeTestRecords, signIn, weighPage } from './helpers';

// Records of this file's own, all in RA2: workstream WS-RA2-84 (with an institution), instrument
// DL-RA2-840, milestones MS-817 (with evidence) and MS-818 (with none), the programme-wide
// milestone MS-819, risk RK-840 and decision DC-840 (each linked to the reform only), evidence
// EV-9840 (external, linked to MS-817 and the instrument) and EV-9841 (internal, linked to nothing).
// One test adds activities AC-RA2-8400 to AC-RA2-8489 under the instrument, removed with it.
test.afterEach(removeTestRecords);

const OWNER = 'Test insurance authority';
const key = { ws: 'workstream:WS-RA2-84', dl: 'deliverable:DL-RA2-840', ms: 'milestone:MS-817', bare: 'milestone:MS-818', wide: 'milestone:MS-819', risk: 'risk:RK-840', decision: 'decision:DC-840', ev: 'evidence:EV-9840', loose: 'evidence:EV-9841' };

async function addEvidence(id: string, access: 'external' | 'internal', links: [string, string][]): Promise<void> {
  const remove = async () => {
    await query('delete from evidence_links where evidence_id = $1', [id]);
    await query('delete from evidence_items where evidence_id = $1', [id]);
  };
  await remove();
  await query("insert into evidence_items (evidence_id, title, evidence_type, evidence_date, source_institution, access_level) values ($1, $2, 'report', '2026-11-02', 'Test ministry', $3)", [id, `Test evidence ${id}`, access]);
  for (const [type, object] of links) await query('insert into evidence_links (evidence_id, object_type, object_id) values ($1, $2, $3)', [id, type, object]);
  afterTest(remove);
}

async function addRecords(): Promise<void> {
  const fresh = { planned_date: '2027-06-30', last_confirmed_at: new Date().toISOString() };
  const ws = await addWorkstream('WS-RA2-84', 'RA2', { owner_institution: OWNER });
  const dl = await addInstrument('DL-RA2-840', ws.id);
  await addMilestone('MS-817', 'RA2', null, { ...fresh, deliverable_id: dl.id });
  await addMilestone('MS-818', 'RA2', null, { ...fresh, deliverable_id: dl.id });
  await addMilestone('MS-819', null, null, fresh);
  await addRisk('RK-840', ['RA2']);
  await addDecision('DC-840', ['RA2']);
  await addEvidence('EV-9840', 'external', [
    ['milestone', 'MS-817'],
    ['deliverable', 'DL-RA2-840'],
  ]);
  await addEvidence('EV-9841', 'internal', []);
}

/** Pieces of evidence linked to nothing (EV-9850 onwards): each one is a record with a gap. Returns their IDs. */
async function addLooseEvidence(count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, (_, i) => `EV-${9850 + i}`);
  const remove = () => query('delete from evidence_items where evidence_id = any($1::text[])', [ids]).then(() => undefined);
  await remove();
  afterTest(remove);
  await query("insert into evidence_items (evidence_id, title, evidence_type, access_level) select id, 'Test evidence ' || id || ' with a title of the usual length for a record', 'report', 'internal' from unnest($1::text[]) as id", [ids]);
  return ids;
}

async function asStaff(page: Page, label: string): Promise<void> {
  await signIn(page, await createAccount(label, { role: 'viewer_internal' }));
}

const graph = (page: Page) => page.getByTestId('link-graph');
const dots = (page: Page) => graph(page).locator('[data-body] > a');
/** A record's dot: the link whose address ends with that record as its item. */
const dot = (page: Page, k: string) => graph(page).locator(`a[href$="${new URLSearchParams({ item: k }).toString()}"]`);

/** A second browser window with the same sign-in and other settings (no JavaScript, a phone). */
async function sameSignIn(browser: Browser, page: Page, options: Parameters<Browser['newContext']>[0]): Promise<Page> {
  const context = await browser.newContext(options);
  await context.addCookies(await page.context().cookies());
  return context.newPage();
}

test('exploring: a dot opens the panel with its links; "near this" redraws around it', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lgexplore');
  await page.getByTestId('nav-views').getByRole('link', { name: 'Connections', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Connections', level: 1 })).toBeVisible();
  await expect(graph(page)).toHaveAttribute('aria-label', 'Graph of the records and the links between them');
  await expect(page.getByTestId('link-summary')).toContainText(/Records: \d+\. Links: \d+\./);

  // One reform, so nothing is folded away. The keyboard reaches a dot, and Enter opens it.
  await page.goto('/connections?reform=RA2');
  await dot(page, key.dl).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/item=deliverable%3ADL-RA2-840/);
  const panel = page.getByTestId('side-panel');
  await expect(panel.getByRole('heading', { name: 'DL-RA2-840', level: 2 })).toBeVisible();
  // The institution comes down from the workstream.
  await expect(panel.getByTestId('link-facts')).toContainText(OWNER);
  const links = panel.getByTestId('panel-links');
  for (const heading of ['Part of', 'Contains', 'Supported by']) await expect(links.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  for (const id of ['WS-RA2-84', 'MS-817', 'MS-818', 'EV-9840']) await expect(links.getByRole('link', { name: id, exact: true })).toBeVisible();
  await expect(panel.getByTestId('link-open-record')).toHaveAttribute('href', '/items/deliverable/DL-RA2-840');
  await expect(dot(page, key.dl)).toHaveClass(/open/);
  // Each link is named from the open record's side: a milestone is part of its instrument.
  await page.goto(`/connections?reform=RA2&item=${encodeURIComponent(key.bare)}`);
  await expect(page.getByTestId('side-panel').getByTestId('panel-links').getByRole('heading', { name: 'Part of', exact: true })).toBeVisible();
  await expect(page.getByTestId('side-panel').getByTestId('panel-links').getByRole('heading', { name: 'Contains', exact: true })).toHaveCount(0);
  await page.goto(`/connections?reform=RA2&item=${encodeURIComponent(key.dl)}`);

  // A link in the panel opens that record's panel.
  await links.getByRole('link', { name: 'EV-9840', exact: true }).click();
  await expect(page.getByTestId('side-panel').getByRole('heading', { name: 'EV-9840', level: 2 })).toBeVisible();
  await expect(page.getByTestId('side-panel').getByTestId('panel-links').getByRole('heading', { name: 'Supports', exact: true })).toBeVisible();

  // Near this: the record and everything within two links of it.
  await page.getByTestId('link-near').click();
  await expect(page.getByTestId('near-note')).toContainText('Showing only what is within two links of EV-9840.');
  for (const k of [key.ev, key.ms, key.dl, key.ws, key.bare]) await expect(dot(page, k)).toHaveCount(1);
  for (const k of [key.risk, key.wide]) await expect(dot(page, k)).toHaveCount(0);
  await page.getByTestId('near-note').getByRole('link', { name: 'Show everything' }).click();
  await expect(page.getByTestId('near-note')).toHaveCount(0);
  await expect(dot(page, key.risk)).toHaveCount(1);
});

test('the filters: one reform, a record type switched off, and search, in the graph and the table', async ({ page }) => {
  await addRecords();
  // A name longer than the title a dot shows: its last word is past the cut.
  await query("update milestones set name = 'Test milestone whose name runs well past the length that a dot shows, ending in zanzibar' where milestone_id = 'MS-818'");
  await asStaff(page, 'lgfilter');
  await page.goto('/connections');
  // Programme-wide milestones are on the whole graph, joined to no reform.
  await expect(dot(page, key.wide)).toHaveCount(1);
  const filter = page.getByTestId('link-filter');
  await filter.getByLabel('Reform').selectOption('RA2');
  await filter.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/reform=RA2/);
  await expect(dot(page, 'reform:RA2')).toHaveCount(1);
  await expect(dot(page, 'reform:RA1')).toHaveCount(0);
  await expect(dot(page, key.wide)).toHaveCount(0);
  // The institution is a dot of its own, joined to the workstream that names it.
  await expect(dot(page, `institution:${OWNER}`)).toHaveCount(1);

  await filter.getByLabel('Evidence').uncheck();
  await filter.getByRole('button', { name: 'Apply' }).click();
  await expect(dot(page, key.ev)).toHaveCount(0);
  await expect(dot(page, key.ms)).toHaveCount(1);
  // The page's own links carry the choice in its short form.
  await expect(dot(page, key.ms)).toHaveAttribute('href', '/connections?reform=RA2&hide=evidence&item=milestone%3AMS-817');
  await page.goto('/connections?reform=RA2&hide=evidence');
  await expect(filter.getByLabel('Evidence')).not.toBeChecked();
  await expect(filter.getByLabel('Risk')).toBeChecked();

  // Every box cleared means reforms only: the boxes stay cleared, and the usual set does not come back.
  for (const box of await filter.getByRole('checkbox').all()) await box.uncheck();
  await filter.getByRole('button', { name: 'Apply' }).click();
  await expect(dot(page, 'reform:RA2')).toHaveCount(1);
  await expect(dots(page)).toHaveCount(1);
  for (const box of await filter.getByRole('checkbox').all()) await expect(box).not.toBeChecked();
  // The page's own links keep that choice, and ticking a box brings its records back.
  await expect(dot(page, 'reform:RA2')).toHaveAttribute('href', /hide=/);
  await filter.getByLabel('Milestone').check();
  await filter.getByRole('button', { name: 'Apply' }).click();
  await expect(dot(page, key.ms)).toHaveCount(1);
  await expect(filter.getByLabel('Risk')).not.toBeChecked();
  await page.goto('/connections?reform=RA2&hide=evidence');

  // As you type, the graph marks what the search finds once it is sent: the whole name counts,
  // not only the part a dot's title shows.
  await expect(dot(page, key.bare).locator('title')).not.toContainText('zanzibar');
  await filter.getByLabel('Find a record').fill('zanzibar');
  await expect(dot(page, key.bare)).toHaveClass(/hit/);
  await expect(dot(page, key.ms)).not.toHaveClass(/hit/);
  await filter.getByLabel('Find a record').press('Enter');
  await expect(page).toHaveURL(/q=zanzibar/);
  await expect(dot(page, key.bare)).toHaveClass(/hit/);
  await expect(dot(page, key.ms)).not.toHaveClass(/hit/);

  await filter.getByLabel('Find a record').fill('ms-818');
  await filter.getByLabel('Find a record').press('Enter');
  await expect(page).toHaveURL(/q=ms-818/);
  await expect(dot(page, key.bare)).toHaveClass(/hit/);
  await expect(dot(page, key.ms)).not.toHaveClass(/hit/);
  const rows = page.getByTestId('link-table').locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('MS-818');
  await expect(rows).toContainText('Milestone');

  await page.goto('/connections?q=nothing-is-called-this');
  await expect(page.getByTestId('link-none')).toHaveText('No record matches.');
});

test('the Gaps view rings what is not connected, counts each gap and points to the rule', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lggaps');
  await page.goto('/connections?reform=RA2');
  await expect(page.getByTestId('link-summary')).toContainText(/Records with a gap: \d+\./);
  await page.getByTestId('link-view').getByRole('link', { name: 'Gaps', exact: true }).click();
  await expect(page).toHaveURL(/view=gaps/);
  await expect(graph(page)).toHaveClass(/lg-gaps/);
  // A milestone with no evidence has a gap; the one with evidence and an inherited institution has none.
  await expect(dot(page, key.bare)).toHaveClass(/gap/);
  await expect(dot(page, key.ms)).not.toHaveClass(/gap/);
  await expect(dot(page, key.risk)).toHaveClass(/gap/);
  const counts = page.getByTestId('gap-counts');
  await expect(counts.locator('[data-gap="no_evidence"]')).toContainText(/No evidence: \d+/);

  await counts.locator('[data-gap="reform_only"]').click();
  await expect(page).toHaveURL(/gap=reform_only/);
  await expect(dot(page, key.risk)).toHaveClass(/gap/);
  await expect(dot(page, key.decision)).toHaveClass(/gap/);
  await expect(dot(page, key.bare)).not.toHaveClass(/gap/);
  const rows = page.getByTestId('link-table').locator('tbody tr');
  await expect(rows.filter({ hasText: 'RK-840' })).toContainText('Linked only to a reform');
  await expect(rows.filter({ hasText: 'MS-818' })).toHaveCount(0);

  // The panel names a record's gaps. Where the check has a rule for the same fact, it links to it.
  // A read-only viewer sees no repair links; a reform lead sees governed repair links (decision 228).
  await page.goto(`/connections?view=gaps&item=${encodeURIComponent(key.loose)}`);
  const gaps = page.getByTestId('side-panel').getByTestId('panel-gaps');
  await expect(gaps).toContainText('Linked to nothing');
  await expect(gaps.getByRole('link', { name: 'See rule B16' })).toHaveAttribute('href', '/rules?open=B16');
  await expect(gaps.getByTestId('gap-fix-link')).toHaveCount(0);
  await page.goto(`/connections?view=gaps&item=${encodeURIComponent(key.wide)}`);
  await expect(page.getByTestId('side-panel').getByTestId('panel-gaps')).toContainText('No institutional owner');

  const lead = await createAccount('lgfixlead', { role: 'reform_lead', scope: [{ reformId: 'RA2', canApprove: true }] });
  await page.context().clearCookies();
  await signIn(page, lead);
  await page.goto(`/connections?view=gaps&item=${encodeURIComponent(key.bare)}`);
  await expect(page.getByTestId('side-panel').getByTestId('gap-fix-link').first()).toHaveAttribute('href', '/items/milestone/MS-818#evidence-uploads');
});

test('a government counterpart explores their own reform, with no gaps and nothing kept from them hinted at', async ({ page }) => {
  await addRecords();
  await addWorkstream('WS-RA1-84', 'RA1');
  await signIn(page, await createAccount('lgcounterpart', { role: 'viewer_counterpart', scope: [{ reformId: 'RA2', canApprove: false }] }));
  await page.getByTestId('nav-views').getByRole('link', { name: 'Connections', exact: true }).click();
  await expect(page.getByTestId('counterpart-note')).toBeVisible();
  for (const k of ['reform:RA2', key.ws, key.dl, key.ms, key.risk, key.decision, key.ev]) await expect(dot(page, k)).toHaveCount(1);
  // Another reform, and evidence for programme staff only, are not there.
  for (const k of ['reform:RA1', 'workstream:WS-RA1-84', key.loose]) await expect(dot(page, k)).toHaveCount(0);
  // No Gaps view, no count of gaps, no Gaps column, no tick box for indicators.
  await expect(page.getByTestId('link-view')).toHaveCount(0);
  await expect(page.getByTestId('link-summary')).not.toContainText('gap');
  await expect(page.getByTestId('link-table').getByRole('columnheader', { name: 'Gaps' })).toHaveCount(0);
  await expect(page.getByTestId('link-filter').getByLabel('Indicator')).toHaveCount(0);
  await page.goto('/connections?view=gaps');
  await expect(graph(page)).not.toHaveClass(/lg-gaps/);
  await expect(page.getByTestId('gap-counts')).toHaveCount(0);
  // Asking for a record they may not read says only that it is not on this graph.
  await page.goto(`/connections?item=${encodeURIComponent(key.loose)}`);
  await expect(page.getByTestId('link-not-here')).toHaveText('That record is not on this graph.');
  await expect(page.getByTestId('side-panel')).toHaveCount(0);
  await page.goto(`/connections?item=${encodeURIComponent(key.dl)}`);
  await expect(page.getByTestId('side-panel').getByTestId('panel-gaps')).toHaveCount(0);
});

test('a crowded graph folds activities and milestones into their deliverable; the table still lists them all', async ({ page }) => {
  await addRecords();
  // Ninety activities under one instrument: more dots than one drawing holds before it is thinned.
  await query("insert into activities (activity_id, deliverable_id, name, status) select 'AC-RA2-84' || lpad(i::text, 2, '0'), 'DL-RA2-840', 'Test activity ' || i, 'on_track' from generate_series(0, 89) as i");
  await asStaff(page, 'lgcrowded');
  await page.goto('/connections?reform=RA2');
  await expect(page.getByTestId('link-folded')).toContainText('activities and milestones are folded into their deliverable');
  await expect(dot(page, 'activity:AC-RA2-8400')).toHaveCount(0);
  await expect(dot(page, key.ms)).toHaveCount(0);
  // The deliverable stands for them: 90 activities and two milestones.
  await expect(dot(page, key.dl).locator('text')).toHaveText('DL-RA2-840 +92');
  await expect(dot(page, key.dl).locator('title')).toHaveText(/\(activities and milestones folded in: 92\)$/);
  expect(await dots(page).count()).toBeLessThanOrEqual(80);
  // The summary and the table are about every record, folded or not.
  const records = Number(/Records: (\d+)\./.exec((await page.getByTestId('link-summary').textContent()) ?? '')?.[1]);
  expect(records).toBeGreaterThan(92);
  await expect(page.getByTestId('link-table').locator('tbody tr')).toHaveCount(50);
  await expect(page.locator('#link-table .pager')).toContainText(`Page 1 of ${Math.ceil(records / 50)}`);

  // Typing matches a dot's own ID and name, not the note about what is folded into it.
  const find = page.getByTestId('link-filter').getByLabel('Find a record');
  await find.fill('dl-ra2-840');
  await expect(dot(page, key.dl)).toHaveClass(/hit/);
  await find.fill('folded in');
  await expect(dot(page, key.dl)).not.toHaveClass(/hit/);

  // Searching for a folded record lights the deliverable it is in, and the table finds the record.
  await page.goto('/connections?reform=RA2&q=AC-RA2-8407');
  await expect(dot(page, key.dl)).toHaveClass(/hit/);
  await expect(page.getByTestId('link-table').locator('tbody tr')).toHaveCount(1);
  // Opening it from the table draws its own dot again, with its panel.
  await page.getByTestId('link-table').getByRole('link', { name: 'AC-RA2-8407', exact: true }).click();
  await expect(page.getByTestId('side-panel').getByRole('heading', { name: 'AC-RA2-8407', level: 2 })).toBeVisible();
  await expect(dot(page, 'activity:AC-RA2-8407')).toHaveClass(/open/);
  await expect(dot(page, key.dl).locator('text')).toHaveText('DL-RA2-840 +91');
  // In the Gaps view the deliverable is ringed for the gaps of what is folded into it.
  await page.goto('/connections?reform=RA2&view=gaps&gap=no_evidence');
  await expect(dot(page, key.dl)).toHaveClass(/gap/);
  await expect(page.getByTestId('gap-counts').locator('[data-gap="no_evidence"]')).toContainText(/No evidence: (9[1-9]|\d{3})/);
});

test('in a Gaps view too full to draw, the record that is open still has its dot', async ({ page }) => {
  await addRecords();
  // More records with a gap than one drawing holds, so some of them are left out.
  const loose = await addLooseEvidence(100);
  await asStaff(page, 'lgcapopen');
  await page.goto('/connections?view=gaps');
  await expect(dots(page)).toHaveCount(80);
  await expect(page.getByTestId('link-capped')).toContainText('The graph draws the 80 records with the most links');
  let leftOut: string | null = null;
  for (const id of loose) if ((await dot(page, `evidence:${id}`).count()) === 0) leftOut = id;
  expect(leftOut).not.toBeNull();
  // Opened by its address, as the table's link does, it is drawn, with its panel.
  await page.goto(`/connections?${new URLSearchParams({ view: 'gaps', item: `evidence:${leftOut}` }).toString()}`);
  await expect(dot(page, `evidence:${leftOut}`)).toHaveClass(/open/);
  await expect(page.getByTestId('side-panel').getByRole('heading', { name: leftOut!, level: 2 })).toBeVisible();
  await expect(dots(page)).toHaveCount(80);
});

test('in French the page is Liens, with its labels in French', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lgfrench');
  await page.request.post('/api/lang', { form: { lang: 'fr', return_to: '/connections' } });
  await page.goto(`/connections?view=gaps&item=${encodeURIComponent(key.bare)}`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('heading', { name: 'Liens', level: 1 })).toBeVisible();
  await expect(page.getByTestId('nav-views').getByRole('link', { name: 'Liens', exact: true })).toHaveAttribute('href', '/connections');
  await expect(page.getByTestId('link-view').getByRole('link', { name: 'Lacunes', exact: true })).toBeVisible();
  await expect(page.getByTestId('side-panel').getByTestId('panel-gaps')).toContainText('Aucune preuve');
  await expect(page.getByTestId('side-panel').getByTestId('panel-links').getByRole('heading', { name: 'Fait partie de', exact: true })).toBeVisible();
});

test('with no JavaScript every dot is still a link, and the filters and search still work', async ({ page, browser }) => {
  await addRecords();
  await asStaff(page, 'lgnojs');
  const plain = await sameSignIn(browser, page, { javaScriptEnabled: false });
  await plain.goto('/connections?reform=RA2');
  await expect(dot(plain, key.dl)).toHaveAttribute('href', /item=deliverable%3ADL-RA2-840/);
  await dot(plain, key.dl).focus();
  await plain.keyboard.press('Enter');
  await expect(plain.getByTestId('side-panel').getByRole('heading', { name: 'DL-RA2-840', level: 2 })).toBeVisible();
  await plain.getByTestId('side-panel').getByTestId('link-near').click();
  await expect(plain.getByTestId('near-note')).toBeVisible();
  await plain.getByTestId('link-filter').getByLabel('Find a record').fill('MS-817');
  await plain.getByTestId('link-filter').getByRole('button', { name: 'Apply' }).click();
  await expect(dot(plain, key.ms)).toHaveClass(/hit/);
  await plain.context().close();
});

const transformOf = (page: Page) => graph(page).locator('[data-body]').evaluate((el) => (el as SVGGElement).style.transform);
/** Moves the mouse to a corner of the graph, inside its empty margin, where there is no dot. */
async function pointAtCorner(page: Page): Promise<void> {
  const box = (await graph(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.04);
  await page.mouse.move(box.x + box.width * 0.03, box.y + box.height * 0.04, { steps: 4 });
}

test('for people who ask for reduced motion the graph holds still; a dot and its neighbours still light up', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lgstill');
  await page.goto('/connections?reform=RA2');
  await pointAtCorner(page);
  await page.waitForTimeout(300);
  expect(await transformOf(page)).toBe('');
  // The keyboard lights a dot and what it is linked to; the rest step back.
  await dot(page, key.dl).focus();
  await expect(graph(page)).toHaveClass(/lg-focus/);
  for (const k of [key.dl, key.ws, key.ms, key.ev]) await expect(dot(page, k)).toHaveClass(/\bon\b/);
  await expect(dot(page, key.risk)).not.toHaveClass(/\bon\b/);
  // Search marks matches as you type, before the form is sent.
  await page.getByTestId('link-filter').getByLabel('Find a record').fill('ev-9840');
  await expect(dot(page, key.ev)).toHaveClass(/hit/);
  await expect(dot(page, key.ms)).not.toHaveClass(/hit/);
  await expect(page).not.toHaveURL(/q=/);
});

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the whole graph follows the pointer, comes to rest, and goes back when the pointer leaves', async ({ page }) => {
    await addRecords();
    await asStaff(page, 'lgmotion');
    await page.goto('/connections?reform=RA2');
    await pointAtCorner(page);
    // Towards the top left corner: both offsets are negative, and the move settles on one value.
    await expect.poll(() => transformOf(page)).toMatch(/^translate\(-\d+(\.\d+)?px, -\d+(\.\d+)?px\)$/);
    await expect
      .poll(async () => {
        const first = await transformOf(page);
        await page.waitForTimeout(250);
        return first === (await transformOf(page));
      })
      .toBe(true);
    // It never travels further than the room the frame leaves, so nothing is cut off.
    const room = Number(await graph(page).getAttribute('data-room'));
    const [x, y] = (await transformOf(page)).match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.abs(x!)).toBeLessThanOrEqual(room);
    expect(Math.abs(y!)).toBeLessThanOrEqual(room);
    await page.mouse.move(0, 0);
    await expect.poll(() => transformOf(page)).toBe('translate(0px, 0px)');
  });
});

test('interactive Obsidian controls: live HUD, zoom dock, labels toggle, and node drag without navigating', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lgcontrols');
  await page.goto('/connections?reform=RA2');

  const dock = page.locator('[data-lg-controls]');
  await expect(dock).toBeVisible();
  const pct = dock.locator('[data-lg-reset]');
  await expect(pct).toHaveText('100%');

  // Zoom in via dock, toggle all labels, then reset cleanly.
  await dock.locator('[data-lg-zoom="in"]').click();
  await expect(pct).toHaveText('125%');
  const labelsBtn = dock.locator('[data-lg-labels]');
  await labelsBtn.click();
  await expect(labelsBtn).toHaveAttribute('aria-pressed', 'true');
  await expect(graph(page)).toHaveClass(/lg-all-labels/);
  await dock.locator('[data-lg-reset-all]').click();
  await expect(pct).toHaveText('100%');

  // Focusing a node updates the floating HUD with its title and link count.
  await dot(page, key.dl).focus();
  await expect(page.locator('[data-lg-hud-title]')).toContainText('DL-RA2-840');
  await expect(page.locator('[data-lg-hud-meta]')).toContainText(/Deliverable · \d+ links?/);

  // Dragging a node repositions it smoothly without triggering link navigation.
  const target = dot(page, key.dl);
  const box = (await target.locator('.lg-core').boundingBox())!;
  const beforeUrl = page.url();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 25, { steps: 6 });
  await page.mouse.up();
  await expect(page).toHaveURL(beforeUrl);
  const draggedTransform = await target.evaluate((el) => (el as SVGAElement).style.transform);
  expect(draggedTransform).toMatch(/^translate\(/);
});

test('on a phone over Slow 3G the heaviest view is usable within 8 seconds, under 150 KB', async ({ page, browser }) => {
  await addRecords();
  // The heaviest this page gets: the Gaps view with as many dots as one drawing holds, each one
  // ringed, and a full page of the table. Fifty pieces of evidence linked to nothing see to that.
  await addLooseEvidence(50);
  await asStaff(page, 'lg3g');
  const phone = await sameSignIn(browser, page, { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const cdp = await phone.context().newCDPSession(phone);
  await cdp.send('Network.enable');
  // Chrome DevTools' "Slow 3G": 2 s latency, 400 kbit/s each way.
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: 50_000, uploadThroughput: 50_000 });
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  // The budget counts what travels from a host that compresses text (decision 212); the time is
  // still that of the uncompressed page this server sends.
  const weigh = weighPage(phone);
  await phone.goto('/connections?view=gaps', { waitUntil: 'load', timeout: 30_000 });
  const measured = await weigh();
  console.log(`/connections?view=gaps on Slow 3G: ${Math.round(measured.loadMs)} ms, ${Math.round(measured.bytes / 1024)} KB compressed (${Math.round(measured.rawBytes / 1024)} KB uncompressed), ${measured.scripts} scripts (${measured.scriptBytes} bytes)`);
  expect(measured.loadMs).toBeLessThan(8000);
  expect(measured.bytes).toBeLessThan(150 * 1024);
  // The shared shortcut script and the graph's own, which is small enough to travel inside the page.
  expect(measured.scripts).toBeLessThanOrEqual(2);
  expect(measured.scriptBytes).toBeLessThan(2 * 1024);
  // The page measured is a full one: the drawing at its limit and saying so, and 50 rows.
  await expect(dots(phone)).toHaveCount(80);
  await expect(phone.getByTestId('link-capped')).toContainText('The graph draws the 80 records with the most links');
  await expect(phone.getByTestId('link-table').locator('tbody tr')).toHaveCount(50);
  await phone.context().close();
});
