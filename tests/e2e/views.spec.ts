// Build step 10 acceptance: the Executive and Pathway views, the sample RA1 structure (spec 13.2
// when real data is missing), counterparts' limited view, and the Slow 3G budget (spec 13.3,
// decision 41).
import { expect, test } from '@playwright/test';
import { addAction, addDecision, addInstrument, addMilestone, addRisk, addWorkstream, createAccount, createPerson, query, removeTestRecords, RUN, sampleData, signIn } from './helpers';

// Milestones of this file's own: MS-860 to MS-875, and MS-721 to MS-749 and MS-780 to MS-797 for
// the Slow 3G budget, with workstreams WS-RA1-85, WS-RA2-85 and WS-RA3-85 and their instruments
// DL-RA1-850, DL-RA2-850 and DL-RA3-850; for the Executive page's budget also risks RK-870 to
// RK-874, decisions DC-870 to DC-874 and actions AN-8870 to AN-8875.
test.afterEach(removeTestRecords);

// Today in Kinshasa (UTC+1), plus n days.
const inDays = (n: number) => new Date(Date.now() + 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

test('the Executive view: a row per reform, programme-wide milestones apart, data as of, the trend', async ({ page }) => {
  // The programme-wide panel shows only while there is a programme-wide milestone (decision 145).
  await addMilestone('MS-873', null, null);
  const viewer = await createAccount('exviewer', { role: 'viewer_internal' });
  await signIn(page, viewer);
  // Signing in opens Executive (decision 200).
  await expect(page).toHaveURL(/\/executive$/);
  for (const reform of ['RA1', 'RA2', 'RA3']) await expect(page.locator(`[data-reform="${reform}"]`)).toBeVisible();
  await expect(page.getByTestId('exec-tiles')).toContainText('Open high risks');
  await expect(page.getByTestId('attention')).toBeVisible();
  // The date in the header is when items were last confirmed; screen readers hear what it is.
  const asOf = page.getByTestId('as-of');
  await expect(asOf).toContainText('Latest confirmed update');
  await expect(page.getByRole('heading', { name: 'Programme-wide milestones' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Update quality score, by month' })).toBeVisible();
  // The Programme Director's list shows only while an escalation at level 3 or above is open
  // (decision 115), as a short table: ID, item, reform, owner and days late (decision 136).
  const [open] = await query<{ n: number }>('select count(*)::int as n from escalations where level >= 3 and resolved_at is null');
  if (open!.n === 0) await expect(page.getByTestId('escalations')).toHaveCount(0);
  // Seven milestones of this test's own, all overdue. The first, in RA1, has no named owner, only
  // the owner as the source recorded it (decision 137), and goes in at level 4, so it sorts first
  // whatever else is open. The second, in RA2, has a named person. The other five go in at level 3
  // with the second, so the list is longer than its first five rows.
  const named = await createPerson('exowner');
  const target = await addMilestone('MS-860', 'RA1', null, { planned_date: '2026-08-01', owner_text: 'MINAGRI / TBI' });
  const second = await addMilestone('MS-861', 'RA2', named.email, { planned_date: '2026-08-15' });
  const others = ['MS-862', 'MS-863', 'MS-864', 'MS-865', 'MS-866'];
  for (const [i, id] of others.entries()) await addMilestone(id, i % 2 === 0 ? 'RA2' : 'RA3', null, { planned_date: '2026-09-15' });
  // The escalations go with the milestones when the test ends.
  await query("insert into escalations (object_type, object_id, level, reason) values ('milestone', $1, 4, 'overdue_14')", [target.id]);
  await query("insert into escalations (object_type, object_id, level, reason) select 'milestone', id, 3, 'overdue_14' from unnest($1::text[]) as id", [[second.id, ...others]]);
  const [late] = await query<{ days_overdue: number }>("select days_overdue::int from v_delivery_flags where object_type = 'milestone' and object_id = $1", [target.id]);
  await page.reload();
  const list = page.getByTestId('escalations');
  await expect(list.getByRole('heading', { name: "Programme Director's list" })).toBeVisible();
  await expect(list).toContainText('An item leaves the list once it is completed or given a new date.');
  const [now] = await query<{ n: number }>('select count(*)::int as n from escalations where level >= 3 and resolved_at is null');
  expect(now!.n).toBeGreaterThan(5);
  await expect(page.getByTestId('escalation-count')).toHaveText(`${now!.n} open`);
  // The first five show; the first is the one at the highest level, with what a reader needs to act.
  const rows = page.getByTestId('escalation-rows').locator('tbody tr');
  await expect(rows).toHaveCount(5);
  const first = rows.first();
  await expect(first.getByRole('link', { name: target.id })).toHaveAttribute('href', `/items/milestone/${target.id}`);
  await expect(first.locator('.esc-item')).toContainText(target.name);
  await expect(first.locator('.esc-item')).toContainText('Level 4');
  await expect(first.locator('.esc-reform')).toHaveText('RA1');
  await expect(first.locator('.esc-owner')).toContainText('No owner');
  await expect(first.locator('.esc-owner .esc-recorded')).toHaveText('Recorded as: MINAGRI / TBI');
  // A named person is shown alone, without the recorded text.
  const namedRow = list.locator(`[data-escalation="${second.id}"]`);
  await expect(namedRow.locator('.esc-owner')).toHaveText(named.name);
  await expect(namedRow.locator('.esc-recorded')).toHaveCount(0);
  await expect(first.locator('.esc-late')).toHaveText(`${late!.days_overdue} days`);
  // The rest sit behind "Show more".
  const more = page.getByTestId('escalation-more');
  await expect(more).toBeHidden();
  await list.getByText(`Show ${now!.n - 5} more`).click();
  await expect(more.locator('tbody tr')).toHaveCount(now!.n - 5);
  // Its columns line up under the first five rows.
  const lefts = (testId: string) => page.getByTestId(testId).locator('tbody tr').first().locator('td').evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().left)));
  expect(await lefts('escalation-more')).toEqual(await lefts('escalation-rows'));
  // The list follows the reform filter.
  await page.goto('/executive?reform=RA2');
  await expect(page.getByTestId('escalations').locator(`[data-escalation="${target.id}"]`)).toHaveCount(0);
  await expect(page.getByTestId('escalations').locator(`[data-escalation="${second.id}"]`)).toHaveCount(1);
  for (const cell of await page.getByTestId('escalations').locator('td.esc-reform').allTextContents()) expect(cell).toBe('RA2');
  await page.goto('/executive');
  await page.locator('[data-reform="RA2"]').getByRole('link', { name: 'See the pathway' }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA2$/);
});

test('the Pathway view: the board, a stepper per reform, a stage in the side panel, and filters (decision 89)', async ({ page }) => {
  const viewer = await createAccount('pwviewer', { role: 'viewer_internal' });
  await signIn(page, viewer);
  await page.goto('/pathway?reform=RA1');
  // No all-reforms board (decision 103): the chosen reform's own stepper, nothing else.
  await expect(page.locator('[data-board-reform]')).toHaveCount(0);
  await expect(page.locator('[data-reform="RA1"] .stepper [data-stage]')).toHaveCount(7);
  await expect(page.locator('[data-reform="RA2"]')).toHaveCount(0);
  await expect(page.locator('[data-reform="programme"]')).toHaveCount(0);
  await expect(page.locator('[data-reform="RA1"]').getByTestId('position')).toHaveText(/^(Stages? [\d, and]+ of 7|All 7 stages complete|Not started)$/);
  // Every dot and step says in words which reform, which stage and its status.
  for (const link of await page.locator('[data-board-reform="RA1"] td[data-stage] a').all()) {
    await expect(link).toHaveAccessibleName(/^RA1, .+: (Complete|In progress|Not started|Blocked)/);
  }

  // Decision 162: a stage on the way still recorded as not started says "Not marked done", and a
  // note under the stage path points to it.
  const steps = page.locator('[data-reform="RA1"] .stepper [data-stage]');
  const states = await steps.evaluateAll((els) => els.map((el) => el.getAttribute('data-state')));
  const furthest = states.reduce((at, state, i) => (state !== 'todo' ? i : at), -1);
  for (let i = 0; i < states.length; i++) {
    const skipped = states[i] === 'todo' && i < furthest;
    if (skipped) {
      await expect(steps.nth(i)).toHaveAttribute('data-not-marked-done', 'true');
      await expect(steps.nth(i)).toContainText('Not marked done');
    } else {
      await expect(steps.nth(i)).not.toHaveAttribute('data-not-marked-done');
    }
    // Decision 191: a stage not started that cannot start yet, because a stage before it is not
    // complete, says so to screen readers.
    const locked = states[i] === 'todo' && !skipped && states.slice(0, i).some((before) => before !== 'done');
    if (locked) {
      await expect(steps.nth(i)).toHaveClass(/step-locked/);
      await expect(steps.nth(i).getByRole('link')).toHaveAccessibleName(/, locked$/);
    } else {
      await expect(steps.nth(i)).not.toHaveClass(/step-locked/);
    }
  }
  const gaps = states.filter((state, i) => state === 'todo' && i < furthest).length;
  await expect(page.locator('[data-reform="RA1"]').getByTestId('stage-gap')).toHaveCount(gaps > 0 ? 1 : 0);
  if (gaps > 0) await expect(page.locator('[data-reform="RA1"]').getByTestId('stage-gap')).toContainText('Not marked done:');

  // A stage opens in the side panel and closes back to the same filters.
  await page.locator('[data-reform="RA1"] .stepper [data-stage]').nth(4).getByRole('link').click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1&stage=[\w-]+$/);
  const panel = page.getByTestId('side-panel');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(/^RA1: /);
  await expect(panel.getByTestId('stage-facts')).toContainText('Stage 5 of 7');
  await expect(panel.getByTestId('stage-status')).toHaveText(/^(Complete|In progress|Not started|Blocked)$/);
  await panel.getByRole('link', { name: 'Close' }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA1$/);

  // An unknown stage says so instead of failing.
  await page.goto('/pathway?stage=PT-999');
  await expect(page.getByTestId('side-panel')).toContainText('That stage was not found.');

  // Programme-wide milestones are on Executive only (decision 103).
  await page.goto('/pathway');
  await expect(page.locator('[data-reform="programme"]')).toHaveCount(0);
  await expect(page.locator('section.reform[data-reform]')).toHaveCount(3);
  await page.getByRole('navigation', { name: 'Reform' }).getByRole('link', { name: 'RA3', exact: true }).click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA3$/);
  await page.getByLabel('Status', { exact: true }).selectOption('complete');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/reform=RA3/);
  await expect(page).toHaveURL(/status=complete/);
  const items = page.locator('[data-reform="RA3"] [data-item]');
  const count = await items.count();
  for (let i = 0; i < count; i++) await expect(items.nth(i).locator('.rag')).toHaveText('Blue');
});

test('the Pathway delivery table: overdue first, six rows or fewer all shown, in French too', async ({ page }) => {
  // Six milestones of one owner in RA1, two of them overdue. Filtering by that owner leaves these
  // six in RA1's table, whatever else the reform holds.
  const owner = await createPerson('pwowner');
  const planned = { 'MS-867': inDays(40), 'MS-868': '2026-09-15', 'MS-869': inDays(20), 'MS-870': '2026-08-01', 'MS-871': inDays(60), 'MS-872': inDays(10) };
  for (const [id, date] of Object.entries(planned)) await addMilestone(id, 'RA1', owner.email, { planned_date: date, status: date < inDays(0) ? 'delayed' : 'on_track' });
  const viewer = await createAccount('pwtable', { role: 'viewer_internal' });
  await signIn(page, viewer);
  await page.goto(`/pathway?owner=${owner.personId}`);
  // A table never folds one row away, so all six show and there is no "Show more" (the folding
  // rule itself is in tests/unit/pathway.test.ts).
  const programme = page.locator('[data-reform="RA1"]');
  const rows = programme.locator('[data-item]');
  await expect(rows).toHaveCount(6);
  await expect(programme.locator('details.dt-more')).toHaveCount(0);

  // Overdue rows come first, the most overdue at the top.
  expect(await rows.evaluateAll((all) => all.map((r) => r.getAttribute('data-item')))).toEqual(['MS-870', 'MS-868', 'MS-872', 'MS-869', 'MS-867', 'MS-871']);
  const late = await rows.evaluateAll((all) => all.map((r) => Number(/\d+/.exec(r.querySelector('.dt-late')?.textContent ?? '')?.[0] ?? 0)));
  const firstOnTime = late.indexOf(0);
  expect(firstOnTime).toBe(2);
  const overdue = late.slice(0, firstOnTime);
  expect(overdue).toEqual([...overdue].sort((a, b) => b - a));
  expect(late.slice(firstOnTime).every((d) => d === 0)).toBe(true);

  // The side panel in French, from a step of RA2's stepper.
  // (The open panel covers the header, so switch language first.)
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await page.locator('[data-reform="RA2"] .stepper [data-stage] a.step-link').nth(2).click();
  await expect(page.getByTestId('stage-facts')).toContainText('Étape 3 sur 7');
  await expect(page.getByTestId('side-panel').getByRole('heading', { level: 2 })).toHaveText(/^RA2 : Conception technique/);
});

test('the Pathway filter is the institutional owner, not a named person (decision 146)', async ({ page }) => {
  // Two milestones in RA1 under an instrument of a test institution, and one that names none.
  const institution = `Test finance authority / to confirm (${RUN})`;
  const ws = await addWorkstream('WS-RA1-85', 'RA1', { owner_institution: institution });
  const instrument = await addInstrument('DL-RA1-850', ws.id);
  await addMilestone('MS-874', 'RA1', null, { deliverable_id: instrument.id });
  const unowned = await addMilestone('MS-875', 'RA1', null);
  await signIn(page, await createAccount('pwinst', { role: 'viewer_internal' }));
  await page.goto('/pathway?reform=RA1');
  const filters = page.getByRole('form', { name: 'Filter the pathway' });
  await expect(filters.locator('select[name="owner"]')).toHaveCount(0);
  await expect(filters.getByLabel('Owner', { exact: true })).toHaveCount(0);
  const select = filters.getByLabel('Institutional owner');
  // The choices are the institutions the items name, once each, then "Not set".
  const named = await query<{ institution: string }>('select distinct institution from v_delivery_flags where institution is not null order by 1');
  await expect(select.locator('option')).toHaveCount(named.length + 2);
  await expect(select.locator('option').last()).toHaveText('Not set');
  await select.selectOption(institution);
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/reform=RA1/);
  await expect(select).toHaveValue(institution);
  // The workstream, its instrument and the milestone under it: all the test institution's.
  const items = page.locator('[data-reform="RA1"] tr[data-item]');
  await expect(items).toHaveCount(1);
  await expect(items.first()).toHaveAttribute('data-item', 'MS-874');
  await expect(page.locator('[data-reform="RA1"]')).not.toContainText(unowned.name);
  // Items that name no institution.
  await select.selectOption({ label: 'Not set' });
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/institution=none/);
  await expect(page.locator(`[data-reform="RA1"] tr[data-item="${unowned.id}"]`)).toHaveCount(1);
  await expect(page.locator('[data-reform="RA1"] tr[data-item="MS-874"]')).toHaveCount(0);
  // An institution that was not offered is ignored.
  await page.goto('/pathway?reform=RA1&institution=Nobody');
  await expect(select).toHaveValue('');
  await expect(page.locator('[data-reform="RA1"] tr[data-item="MS-874"]')).toHaveCount(1);
  // In French the label is the institution's, too.
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByLabel('Institution responsable')).toBeVisible();
});

test('the Pathway view on a phone: no sideways scrolling, the stepper as a list', async ({ browser }) => {
  const viewer = await createAccount('pwphone', { role: 'viewer_internal' });
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await signIn(page, viewer);
  await page.goto('/pathway');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  // The stepper stacks: each step sits below the one before it.
  const steps = page.locator('[data-reform="RA1"] .stepper [data-stage]');
  const first = await steps.nth(0).boundingBox();
  const second = await steps.nth(1).boundingBox();
  expect(second!.y).toBeGreaterThan(first!.y + first!.height - 1);
  await context.close();
});

test('the sample RA1 structure shows end to end, labelled Sample everywhere, and is removed cleanly', async ({ page }) => {
  // The sample sits beside the reform's real structure, in the ID range kept for it (decision 139).
  await sampleData('remove');
  await sampleData('load');
  try {
    const viewer = await createAccount('smviewer', { role: 'viewer_internal' });
    await signIn(page, viewer);
    await page.goto('/pathway?reform=RA1');
    const ra1 = page.locator('[data-reform="RA1"]');
    await expect(ra1.locator('.notice')).toContainText('sample workstreams (placeholders)');
    const workstreams = ra1.locator('details.level > summary').filter({ hasText: 'Workstream' });
    await expect(workstreams.filter({ hasText: 'Sample workstream' })).toHaveCount(2);
    for (const id of ['WS-RA1-91', 'DL-RA1-901', 'AC-RA1-9001', 'MS-901']) await expect(ra1).toContainText(id);
    await expect(ra1.locator('[data-item="MS-901"]')).toContainText('Sample owner A');
    await expect(ra1.locator('[data-item="MS-901"] .sample')).toHaveText('Sample');
    await expect(page.locator('[data-reform="RA1"] .sample').first()).toBeVisible();
    // Every sample workstream is labelled, and no real one is.
    const [real] = await query<{ n: number }>("select count(*)::int as n from workstreams where reform_id = 'RA1' and not is_sample and archived_at is null");
    await expect(workstreams).toHaveCount(2 + real!.n);
    await expect(workstreams.locator('.sample')).toHaveCount(2);
    await page.goto('/executive');
    await expect(page.locator('[data-reform="RA1"] .xp-tags .sample')).toHaveText('Sample');
    // The reform now lists its workstreams (decision 145): each sample one is labelled, the real one is not.
    await expect(page.locator('[data-reform="RA1"] [data-workstream]')).toHaveCount(2 + real!.n);
    await expect(page.locator('[data-reform="RA1"] [data-workstream] .sample')).toHaveText(['Sample', 'Sample']);
    await expect(page.locator('[data-reform="RA1"] [data-workstream="WS-RA1-91"] .sample')).toHaveCount(1);
    await page.goto('/items/milestone/MS-901');
    await expect(page.getByRole('heading', { level: 1 }).locator('.sample')).toHaveText('Sample');
  } finally {
    await sampleData('remove');
  }
  await page.goto('/pathway?reform=RA1');
  await expect(page.locator('[data-reform="RA1"]')).not.toContainText('MS-901');
  await expect(page.locator('[data-reform="RA1"] .sample')).toHaveCount(0);
  const left = await query<{ n: number }>("select (select count(*) from workstreams where is_sample)::int + (select count(*) from deliverables where is_sample)::int + (select count(*) from activities where is_sample)::int + (select count(*) from milestones where is_sample)::int as n");
  expect(left[0]!.n).toBe(0);
});

// Proposed (decision 149): the tiles and lists are there for a counterpart too, holding their own
// reform's records; tests/e2e/counterpart.spec.ts checks what is in them.
test('a government counterpart sees their reform only, with the tiles and lists for its risks and decisions', async ({ page }) => {
  const counterpart = await createAccount('excounterpart', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] });
  await signIn(page, counterpart);
  await page.goto('/executive');
  await expect(page.locator('[data-reform]')).toHaveCount(1);
  await expect(page.getByTestId('exec-tiles')).toContainText('Open high risks');
  await expect(page.getByTestId('exec-tiles')).toContainText('Decisions pending');
  await expect(page.getByTestId('attention')).toBeVisible();
  await expect(page.getByTestId('escalations')).toHaveCount(0);
  await expect(page.getByTestId('counterpart-note')).toHaveText('This view is limited to your reforms. It names institutions, not people.');
});

test.describe('on a phone over Slow 3G (decision 41)', () => {
  // My items as a reform lead's "My reforms": the hero ring and a full table (docs/08 v0.2).
  // Pathway twice: all reforms together, and one reform on its own, which shows everything (decision 144).
  // Help is the guide (tests/e2e/help.spec.ts): text only, and it must stay light.
  // The Gantt chart draws RA3, the reform with the most items (decision 204).
  for (const path of ['/executive', '/pathway', '/pathway?reform=RA3', '/gantt?reform=RA3', '/portfolio', '/risks', '/merl', '/governance', '/my-items?tab=reforms', '/help']) {
    test(`${path} is usable within 8 seconds, under 150 KB, with only the shared shortcut script`, async ({ browser }) => {
      const viewer = path.startsWith('/my-items')
        ? await createAccount('3gmyitems', { role: 'reform_lead', scope: ['RA1', 'RA2', 'RA3'].map((reformId) => ({ reformId, canApprove: true })) })
        : await createAccount(`3g${path.slice(1, 4)}${path.includes('=') ? 'one' : ''}`, { role: 'viewer_internal' });
      if (path.startsWith('/pathway')) {
        // Beside what the programme holds, each reform gets a workstream with an instrument and six
        // milestones of the heaviest kind this page has: overdue, with a named person under the
        // institution, at a stage of the instrument's track (MS-780 to MS-797). So all reforms
        // together show a full first table and the link under every reform, and RA3 on its own
        // shows all of it.
        const owner = await createPerson(`3gpwowner${path.includes('=') ? 'one' : ''}`);
        for (const [r, reformId] of ['RA1', 'RA2', 'RA3'].entries()) {
          const ws = await addWorkstream(`WS-${reformId}-85`, reformId, { owner_institution: 'Test ministry / relevant services to confirm' });
          const instrument = await addInstrument(`DL-${reformId}-850`, ws.id, { instrument_type: 'ministerial_order' });
          const stages = ['reform_agreed', 'technical_design', 'consultation', 'validation', 'approval', 'implementation'];
          for (const [i, stage] of stages.entries()) {
            await addMilestone(`MS-${780 + r * 6 + i}`, reformId, owner.email, { deliverable_id: instrument.id, pathway_stage: stage, status: 'delayed', planned_date: '2026-09-15' });
          }
        }
      }
      if (path === '/executive') {
        // A full Executive page (decision 145), heavier than the programme's records make it today:
        // five high risks and five decisions waiting with their texts, six open actions, seven
        // overdue milestones under an instrument with a long institution name (so the overdue list
        // is full and the Programme Director's list has its five rows and "Show more"), a second
        // workstream in RA1 (so two reforms list their workstreams) and a programme-wide milestone
        // (so its panel and its row show).
        const long = 'Test ministry of fisheries / relevant public institutions to confirm';
        const ws = await addWorkstream('WS-RA1-85', 'RA1', { owner_institution: long });
        const instrument = await addInstrument('DL-RA1-850', ws.id, { instrument_type: 'ministerial_order' });
        const late: string[] = [];
        for (let i = 0; i < 7; i += 1) late.push((await addMilestone(`MS-${721 + i}`, 'RA1', null, { deliverable_id: instrument.id, status: 'delayed', planned_date: '2026-09-15' })).id);
        await addMilestone('MS-728', null, null, { planned_date: inDays(20) });
        await query("insert into escalations (object_type, object_id, level, reason) select 'milestone', id, 3, 'overdue_14' from unnest($1::text[]) as id", [late]);
        const text = 'Counterpart capacity delays validation of the framework and the consultation that follows it';
        for (let i = 0; i < 5; i += 1) {
          await addRisk(`RK-${870 + i}`, ['RA1', 'RA3'], { likelihood: 5, impact: 5, description: `${text} (test ${i})`, mitigation: 'Agree a validation calendar with the institution and name a focal point for each instrument' });
          const decision = await addDecision(`DC-${870 + i}`, ['RA1', 'RA2'], { summary: `Decide whether the cooperative reform is its own workstream or sits in each value chain (test ${i})`, follow_up_due: '2026-01-05' });
          await addAction(`AN-${8870 + i}`, { source_type: 'decision', source_id: decision.id, owner_institution: long, due_date: '2026-01-05', description: `Share the options note with the ministry and confirm the validation route (test ${i})` });
        }
        await addAction('AN-8875', { source_type: 'review', source_id: instrument.id, owner_institution: long, due_date: '2026-01-06' });
      }
      if (path.startsWith('/my-items')) {
        // A full page of the heaviest rows this table has: 20 items of the lead's reforms, each
        // overdue, stale and with a named owner (MS-730 to MS-749). The budget holds for a full page.
        const owner = await createPerson('3gowner');
        for (let i = 0; i < 20; i += 1) await addMilestone(`MS-${730 + i}`, ['RA1', 'RA2', 'RA3'][i % 3]!, owner.email);
      }
      const signInContext = await browser.newContext();
      await signIn(await signInContext.newPage(), viewer);
      const cookies = await signInContext.cookies();
      await signInContext.close();

      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      await context.addCookies(cookies);
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      // Chrome DevTools' "Slow 3G": 2 s latency, 400 kbit/s each way.
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: 50_000, uploadThroughput: 50_000 });
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });

      await page.goto(path, { waitUntil: 'load', timeout: 30_000 });
      const measured = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
        const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
        return {
          loadMs: nav.loadEventEnd - nav.startTime,
          bytes: nav.transferSize + resources.reduce((sum, r) => sum + r.transferSize, 0),
          // The one shared script (decision 70): module scripts the page loads, and their size.
          scripts: [...document.scripts].filter((s) => s.type !== 'application/json').length,
          scriptBytes: resources.filter((r) => r.initiatorType === 'script').reduce((sum, r) => sum + r.transferSize, 0),
        };
      });
      console.log(`${path} on Slow 3G: ${Math.round(measured.loadMs)} ms, ${Math.round(measured.bytes / 1024)} KB, ${measured.scripts} script (${measured.scriptBytes} bytes)`);
      expect(measured.loadMs).toBeLessThan(8000);
      expect(measured.bytes).toBeLessThan(150 * 1024);
      expect(measured.scripts).toBeLessThanOrEqual(1);
      expect(measured.scriptBytes).toBeLessThan(2 * 1024);
      if (path.startsWith('/my-items')) await expect(page.getByTestId('items').locator('tbody tr')).toHaveCount(20);
      if (path === '/executive') {
        // The page measured is a full one: every tile, every list at its five rows, both extra panels.
        await expect(page.locator('[data-tile]')).toHaveCount(6);
        await expect(page.getByTestId('exec-filters').locator('select')).toHaveCount(6);
        await expect(page.locator('[data-reform]')).toHaveCount(3);
        expect(await page.locator('[data-workstream]').count()).toBeGreaterThanOrEqual(6);
        await expect(page.getByTestId('attention-risks').locator('tbody tr')).toHaveCount(5);
        await expect(page.getByTestId('attention-decisions').locator('tbody tr')).toHaveCount(5);
        await expect(page.locator('#xp-overdue [data-milestone]')).toHaveCount(5);
        await expect(page.locator('#xp-upcoming [data-milestone]')).toHaveCount(5);
        await expect(page.getByTestId('milestones-more')).toHaveCount(1);
        await expect(page.getByTestId('actions').locator('[data-action]')).toHaveCount(5);
        await expect(page.getByTestId('escalation-rows').locator('tbody tr')).toHaveCount(5);
        expect(await page.getByTestId('escalation-more').locator('tbody tr').count()).toBeGreaterThanOrEqual(2);
        await expect(page.locator('.programme-panel li')).toHaveCount(1);
        await expect(page.getByTestId('delivery-by-reform').locator('tr[data-row="programme"]')).toHaveCount(1);
      }
      if (path === '/pathway') {
        // The page measured is a full one: three reforms, each with its instruments, five rows and the link.
        await expect(page.getByTestId('instruments')).toHaveCount(3);
        await expect(page.locator('tr[data-instrument]')).toHaveCount((await query<{ n: number }>('select count(*)::int as n from v_instruments'))[0]!.n);
        await expect(page.locator('tr[data-item]')).toHaveCount(15);
        await expect(page.getByTestId('see-all')).toHaveCount(3);
      }
      if (path === '/pathway?reform=RA3') {
        const [leaves] = await query<{ n: number }>("select count(*)::int as n from v_delivery_flags where reform_id = 'RA3' and object_type in ('activity', 'milestone')");
        await expect(page.locator('tr[data-item]')).toHaveCount(leaves!.n);
        await expect(page.locator('tr[data-instrument="DL-RA3-850"] .it-now')).toHaveText('Implementation, under way (7 of 7)');
      }
      await context.close();
    });
  }
});
