// The Executive view (decisions 130 and 145): the filters, tiles that link to their records, each
// reform's share of milestones completed with its workstreams, delivery by reform with
// programme-wide milestones in their own row while there is one, what needs attention, the
// milestones overdue and next due, and the open actions. The high risks are one click from the
// risk register wherever they are counted (decision 194).
import { expect, test, type Page } from '@playwright/test';
import { addAction, addDecision, addInstrument, addMilestone, addRisk, addWorkstream, createAccount, keepRows, query, removeTestRecords, RUN, signIn } from './helpers';

// Records of this file's own: milestones MS-750 to MS-769, MS-890 and MS-891; workstreams
// WS-RA2-82, WS-RA2-83 and WS-RA3-82 with instruments DL-RA2-820 and DL-RA3-820; risks RK-890 to
// RK-892; decisions DC-890 and DC-891; actions AN-8900 to AN-8909.
test.afterEach(removeTestRecords);

// Today in Kinshasa (UTC+1), plus n days.
const inDays = (n: number) => new Date(Date.now() + 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const tileFigure = (page: Page, name: string) => page.locator(`[data-tile="${name}"] .stat-value`);
const noSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

const OPEN = "m.archived_at is null and m.status not in ('complete', 'cancelled')";

test('the tiles and the delivery table give the same figures as the records', async ({ page }) => {
  // Two programme-wide milestones, one completed and one overdue, so their row has figures of
  // its own; a high risk and a decision waiting, so those tiles count something.
  await addMilestone('MS-890', null, null, { status: 'complete', planned_date: '2026-09-15', actual_date: '2026-09-15' });
  await addMilestone('MS-891', null, null, { status: 'delayed', planned_date: '2026-09-15' });
  await addRisk('RK-890', ['RA1']);
  await addDecision('DC-890', ['RA1', 'RA2']);
  await signIn(page, await createAccount('execfig', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const [n] = await query<{ total: number; completed: number; overdue: number; due: number; programme_completed: number; ra1_total: number; ra1_completed: number; risks: number; decisions: number }>(
    `select (select count(*)::int from milestones m where m.archived_at is null and m.status <> 'cancelled') as total,
            (select count(*)::int from milestones m where m.archived_at is null and m.status = 'complete') as completed,
            (select count(*)::int from milestones m where ${OPEN} and m.planned_date < current_date) as overdue,
            (select count(*)::int from milestones m where ${OPEN} and m.planned_date between current_date and current_date + 30) as due,
            (select count(*)::int from milestones m where m.archived_at is null and m.status = 'complete' and m.reform_id is null) as programme_completed,
            (select count(*)::int from milestones m where m.archived_at is null and m.status <> 'cancelled' and m.reform_id = 'RA1') as ra1_total,
            (select count(*)::int from milestones m where m.archived_at is null and m.status = 'complete' and m.reform_id = 'RA1') as ra1_completed,
            (select count(*)::int from risks where status <> 'closed' and inherent_score >= 15) as risks,
            (select count(*)::int from decisions where status in ('open', 'in_progress', 'on_hold')) as decisions`,
  );
  const tile = (name: string) => tileFigure(page, name);
  await expect(tile('reforms')).toHaveText('3');
  await expect(tile('overdue')).toHaveText(String(n!.overdue));
  await expect(tile('due')).toHaveText(String(n!.due));
  await expect(tile('risks')).toHaveText(String(n!.risks));
  // Decisions are counted once each, however many reforms they are linked to (CLAUDE.md).
  await expect(tile('decisions')).toHaveText(String(n!.decisions));
  await expect(page.locator('[data-tile="overall"]')).toContainText(`${n!.completed} of ${n!.total} milestones completed`);
  await expect(page.locator('[data-tile="overall"]').getByRole('img')).toHaveAttribute('aria-label', `${Math.round((100 * n!.completed) / n!.total)}% of milestones completed`);

  // Programme-wide milestones have their own row; they are never counted under a reform.
  const table = page.getByTestId('delivery-by-reform');
  await expect(table.locator('tr[data-row="programme"] th')).toHaveText('Programme-wide');
  expect(n!.programme_completed).toBeGreaterThan(0);
  expect(n!.risks).toBeGreaterThan(0);
  expect(n!.decisions).toBeGreaterThan(0);
  await expect(table.locator('tr[data-row="programme"] td').nth(2)).toHaveText(String(n!.programme_completed));
  await expect(table.locator('tr[data-row="RA1"] td').nth(2)).toHaveText(String(n!.ra1_completed));
  await expect(page.locator('[data-reform="RA1"] .xp-count strong')).toHaveText(`${n!.ra1_completed} / ${n!.ra1_total}`);
  await expect(table.locator('tr[data-row="total"] td').nth(1)).toHaveText(String(n!.overdue));
  await expect(table.locator('tr[data-row="total"] td').nth(2)).toHaveText(String(n!.completed));
});

test('what needs attention: open high risks and pending decisions, each a link to its record', async ({ page }) => {
  // A high risk (5 by 5, so no risk scores higher), one well under the line (10) and a decision waiting.
  const high = await addRisk('RK-890', ['RA1'], { likelihood: 5, impact: 5 });
  const medium = await addRisk('RK-891', ['RA1'], { likelihood: 2, impact: 5 });
  const waiting = await addDecision('DC-890', ['RA1']);
  await signIn(page, await createAccount('execatt', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const [risk] = await query<{ risk_id: string; description: string }>("select risk_id, description from risks where status <> 'closed' and inherent_score >= 15 order by inherent_score desc, risk_id limit 1");
  const risks = page.getByTestId('attention-risks');
  await expect(risks.locator('tbody tr').first()).toContainText(risk!.description);
  await expect(risks).toContainText(high.description);
  // A risk scoring under 15 is not a high risk.
  await expect(risks).not.toContainText(medium.description);
  // No more than five of each; the rest are one link away.
  expect(await risks.locator('tbody tr').count()).toBeLessThanOrEqual(5);
  const decisions = page.getByTestId('attention-decisions');
  expect(await decisions.locator('tbody tr').count()).toBeLessThanOrEqual(5);
  await expect(decisions).toContainText(waiting.summary);
  await expect(decisions.getByRole('link', { name: waiting.id })).toHaveAttribute('href', `/governance?decision=${waiting.id}`);
  await risks.getByRole('link', { name: risk!.risk_id }).click();
  await expect(page).toHaveURL(new RegExp(`/risks\\?risk=${risk!.risk_id}$`));
});

test('filters narrow the figures; a choice that was not offered is ignored', async ({ page }) => {
  // A decision waiting in each of two reforms, so the reform filter has something to leave out,
  // and a programme-wide milestone, which belongs to no reform.
  const inRa2 = await addDecision('DC-890', ['RA2']);
  const inRa1 = await addDecision('DC-891', ['RA1']);
  await addMilestone('MS-890', null, null);
  await signIn(page, await createAccount('execfil', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.getByTestId('attention-decisions')).toContainText(inRa1.summary);
  await expect(page.getByRole('heading', { name: 'Programme-wide milestones' })).toBeVisible();
  // The filters come first, above the tiles they drive (decision 145), and offer no named person.
  const filters = page.getByTestId('exec-filters');
  expect((await filters.boundingBox())!.y).toBeLessThan((await page.getByTestId('exec-tiles').boundingBox())!.y);
  await expect(filters.locator('select')).toHaveCount(6);
  for (const name of ['Reform', 'Workstream', 'Reform stage', 'Milestone status', 'Institutional owner', 'Reporting period']) await expect(filters.getByLabel(name, { exact: false }).first()).toBeVisible();
  await expect(filters.locator('select[name="owner"]')).toHaveCount(0);
  await filters.locator('select[name="reform"]').selectOption('RA2');
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/reform=RA2/);
  await expect(page.locator('[data-reform]')).toHaveCount(1);
  await expect(page.locator('[data-reform="RA2"]')).toBeVisible();
  await expect(tileFigure(page, 'reforms')).toHaveText('1');
  const table = page.getByTestId('delivery-by-reform');
  await expect(table.locator('tbody tr')).toHaveCount(1);
  // A programme-wide milestone belongs to no reform, so a reform filter leaves that row out.
  await expect(table.locator('tr[data-row="programme"]')).toHaveCount(0);
  await expect(page.getByTestId('exec-filter-note')).toContainText('not filtered');
  // The filter in use is marked; the others are not.
  await expect(filters.locator('label[for="xf-reform"]')).toHaveClass(/\bon\b/);
  await expect(filters.locator('label[for="xf-stage"]')).not.toHaveClass(/\bon\b/);
  // One focus ring, round the whole pill: the list inside draws none of its own.
  await filters.locator('select[name="stage"]').focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  expect(await filters.locator('select[name="stage"]').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
  expect(await filters.locator('label[for="xf-stage"]').evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
  // Every risk and decision listed is linked to the chosen reform.
  await expect(page.getByTestId('attention-decisions')).toContainText(inRa2.summary);
  await expect(page.getByTestId('attention-decisions')).not.toContainText(inRa1.summary);
  for (const cell of await page.getByTestId('attention-decisions').locator('tbody td:nth-child(3)').allTextContents()) expect(cell).toContain('RA2');
  // The programme-wide list follows the filters too (decision 145): it belongs to no reform, so
  // a reform filter leaves it out. Only the quality score is not filtered.
  await expect(page.getByRole('heading', { name: 'Programme-wide milestones' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Update quality score, by month' })).toBeVisible();

  await filters.getByRole('link', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/executive$/);
  await expect(page.locator('[data-reform]')).toHaveCount(3);

  // A stage: only the reforms in it now.
  const [inStage] = await query<{ n: number }>("select count(distinct reform_id)::int as n from reform_stages where stage = 'consultation' and status in ('in_progress', 'blocked')");
  await page.goto('/executive?stage=consultation');
  await expect(page.locator('[data-reform]')).toHaveCount(inStage!.n);

  await page.goto("/executive?reform=RA9&workstream=WS-RA9-01&stage=%3Cscript%3E&owner=nobody&institution=%27--&period=2026-Q9&status=x");
  await expect(page.locator('[data-reform]')).toHaveCount(3);
  await expect(page.getByTestId('exec-filter-note')).toHaveCount(0);
});

test('each tile is a link to its records; the high risks open the register; the pending-decision tile leads to the decision record', async ({ page }) => {
  await addMilestone('MS-750', 'RA1', null, { planned_date: '2026-09-15', status: 'delayed' });
  await addMilestone('MS-751', 'RA1', null, { planned_date: inDays(9), last_confirmed_at: new Date().toISOString() });
  await addRisk('RK-890', ['RA1']);
  // The follow-up is due before any other, so this decision is in the five listed.
  const waiting = await addDecision('DC-890', ['RA1'], { follow_up_due: '2026-01-05' });
  await signIn(page, await createAccount('exectile', { role: 'viewer_internal' }));
  await page.goto('/executive?reform=RA1');
  // Each tile is one labelled figure, and the figure is the link (the address keeps its filters).
  const targets = { reforms: 'xp-progress', due: 'xp-upcoming', overdue: 'xp-overdue', decisions: 'xp-decisions' };
  const names = { reforms: 'Reforms tracked', risks: 'Open high risks', due: 'Milestones due', overdue: 'Milestones overdue', decisions: 'Decisions pending' };
  for (const [tile, target] of Object.entries(targets)) {
    const link = page.locator(`[data-tile="${tile}"] a`);
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute('href', `#${target}`);
    await expect(link).toHaveAccessibleName(new RegExp(`^${names[tile as keyof typeof names]}.* \\d+$`));
    await expect(page.locator(`#${target}`)).toHaveCount(1);
  }
  // The high risks open the risk register at the risks the tile counts, the reform carried (decision 194).
  await expect(page.locator('[data-tile="risks"] a')).toHaveAttribute('href', '/risks?reform=RA1&level=high');
  await expect(page.locator('[data-tile="risks"] a')).toHaveAccessibleName(/^Open high risks \d+$/);
  await expect(page.locator('[data-tile="overall"] a')).toHaveAttribute('href', '#xp-progress');
  await expect(page.locator('[data-tile="overall"] a')).toHaveAccessibleName(/^Overall reform progress \d+ of \d+ milestones completed$/);
  // The whole tile is the target, not only the figure.
  await page.locator('[data-tile="overdue"]').click({ position: { x: 8, y: 8 } });
  await expect(page).toHaveURL(/\/executive\?reform=RA1#xp-overdue$/);
  await expect(page.locator('#xp-overdue')).toBeInViewport();
  await expect(page.locator('#xp-overdue [data-milestone="MS-750"]')).toBeVisible();
  await page.locator('[data-tile="due"] a').click();
  await expect(page).toHaveURL(/#xp-upcoming$/);
  await expect(page.locator('#xp-upcoming [data-milestone="MS-751"]')).toBeVisible();
  // With the keyboard too.
  await page.locator('[data-tile="reforms"] a').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#xp-progress$/);
  // Portfolio to record: the decisions tile, the list, the decision itself.
  await page.locator('[data-tile="decisions"] a').click();
  await expect(page).toHaveURL(/#xp-decisions$/);
  await expect(page.locator('#xp-decisions')).toBeInViewport();
  await page.getByTestId('attention-decisions').getByRole('link', { name: waiting.id }).click();
  await expect(page).toHaveURL(new RegExp(`/governance\\?decision=${waiting.id}$`));
  await expect(page.getByTestId('side-panel')).toContainText(waiting.summary);
});

test('the high risks are one click from the register: the tile, the list and each reform (decision 194)', async ({ page }) => {
  // A high risk in RA1 (5 by 4) and one under the line (10), which the register leaves out at the high level.
  const high = await addRisk('RK-890', ['RA1']);
  const medium = await addRisk('RK-891', ['RA1'], { likelihood: 2, impact: 5 });
  await signIn(page, await createAccount('execrisk', { role: 'viewer_internal' }));
  await page.goto('/executive?reform=RA1');
  const counted = Number(await tileFigure(page, 'risks').textContent());
  expect(counted).toBeGreaterThan(0);
  // The list always ends with a link to the register, not only when more than five are listed.
  await expect(page.getByTestId('open-risk-register')).toHaveAttribute('href', '/risks?reform=RA1');
  await expect(page.getByTestId('open-risk-register')).toHaveText('Open the risk register');
  await expect(page.getByTestId('risks-more')).toHaveCount(counted > 5 ? 1 : 0);
  // The reform's row counts its open high risks, a link to them in the register.
  const inRow = page.locator('[data-reform="RA1"] [data-count="risks"]');
  await expect(inRow).toHaveAttribute('href', '/risks?reform=RA1&level=high');
  await expect(inRow).toHaveAccessibleName(`High risks: ${counted} (RA1)`);

  // The tile opens the register at exactly the risks it counts: the high one, not the medium one.
  await page.locator('[data-tile="risks"] a').click();
  await expect(page).toHaveURL(/\/risks\?reform=RA1&level=high$/);
  const list = page.getByTestId('risk-list');
  await expect(list.locator('tbody tr')).toHaveCount(counted);
  await expect(list.locator(`tr[data-risk="${high.id}"]`)).toBeVisible();
  await expect(list.locator(`tr[data-risk="${medium.id}"]`)).toHaveCount(0);
  // The level in use shows twice: the High tile is selected and the Level list says High.
  await expect(page.getByTestId('level-high')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('select[name="level"]')).toHaveValue('high');
  await expect(page.locator('select[name="reform"]')).toHaveValue('RA1');
  // Selecting the tile again lists every level; the Level list chooses one too, without JavaScript.
  await page.getByTestId('level-high').click();
  await expect(page).toHaveURL(/\/risks\?reform=RA1&tab=register$/);
  await expect(list.locator(`tr[data-risk="${medium.id}"]`)).toBeVisible();
  await page.locator('select[name="level"]').selectOption('medium');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/level=medium/);
  await expect(list.locator(`tr[data-risk="${medium.id}"]`)).toBeVisible();
  await expect(list.locator(`tr[data-risk="${high.id}"]`)).toHaveCount(0);
  await expect(page.getByTestId('level-medium')).toHaveAttribute('aria-current', 'true');

  // The register has no stage filter: with a stage chosen, the tile leads to the list on this page.
  await page.goto('/executive?stage=consultation');
  await expect(page.locator('[data-tile="risks"] a')).toHaveAttribute('href', '#xp-risks');
  await expect(page.getByTestId('open-risk-register')).toHaveAttribute('href', '/risks');
});

test('reforms tracked: how many have not started, are ongoing and are completed, from their stage records', async ({ page }) => {
  // RA1 with no stage begun and RA2 with its final stage (implementation) complete; put back afterwards.
  const stages = await query<{ id: string }>("select stage_record_id as id from reform_stages where reform_id in ('RA1', 'RA2')");
  await keepRows('reform_stages', 'stage_record_id', stages.map((st) => st.id));
  await query("update reform_stages set status = 'not_started', entry_date = null, exit_date = null where reform_id = 'RA1'");
  await query("update reform_stages set status = 'complete' where reform_id = 'RA2' and stage = 'implementation'");
  // The rule, worked out again from the records (decision 145).
  const [n] = await query<{ not_started: number; ongoing: number; completed: number }>(
    `with r as (
       select x.reform_id,
              exists (select 1 from reform_stages s where s.reform_id = x.reform_id and s.stage = 'implementation' and s.status = 'complete') as done,
              exists (select 1 from reform_stages s where s.reform_id = x.reform_id and s.status in ('in_progress', 'blocked', 'complete')) as begun
         from reforms x)
     select (count(*) filter (where not done and not begun))::int as not_started,
            (count(*) filter (where not done and begun))::int as ongoing,
            (count(*) filter (where done))::int as completed from r`,
  );
  expect(n!.not_started).toBeGreaterThan(0);
  expect(n!.completed).toBeGreaterThan(0);
  await signIn(page, await createAccount('execsplit', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const split = page.getByTestId('reform-split').locator('span');
  await expect(split).toHaveText([`${n!.not_started} not started`, `${n!.ongoing} ongoing`, `${n!.completed} completed`]);
  expect(n!.not_started + n!.ongoing + n!.completed).toBe(Number(await tileFigure(page, 'reforms').textContent()));
  // Under a reform filter the line counts the reforms shown.
  await page.goto('/executive?reform=RA2');
  await expect(split).toHaveText(['0 not started', '0 ongoing', '1 completed']);
  await page.goto('/executive?reform=RA1');
  await expect(split).toHaveText(['1 not started', '0 ongoing', '0 completed']);
});

test('reform progress by workstream: a row each under a reform with more than one, none under a reform with one', async ({ page }) => {
  // RA2 gets two workstreams of this test's own, so it has more than one whatever else it holds:
  // one with an instrument and two milestones (one complete), one with no milestones at all. A
  // third milestone sits under no instrument: it counts for the reform only.
  const institution = `Test insurance authority (${RUN})`;
  const withMilestones = await addWorkstream('WS-RA2-82', 'RA2', { owner_institution: institution });
  const empty = await addWorkstream('WS-RA2-83', 'RA2');
  const instrument = await addInstrument('DL-RA2-820', withMilestones.id);
  await addMilestone('MS-752', 'RA2', null, { deliverable_id: instrument.id, status: 'complete', actual_date: '2026-09-15' });
  await addMilestone('MS-753', 'RA2', null, { deliverable_id: instrument.id, planned_date: inDays(40) });
  await addMilestone('MS-754', 'RA2', null, { planned_date: inDays(41) });
  await signIn(page, await createAccount('execws', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const counts = await query<{ reform_id: string; n: number }>('select r.reform_id, (select count(*)::int from workstreams w where w.reform_id = r.reform_id and w.archived_at is null) as n from reforms r');
  expect(counts.some((c) => c.n > 1)).toBe(true);
  for (const c of counts) await expect(page.locator(`[data-reform="${c.reform_id}"] [data-workstream]`), c.reform_id).toHaveCount(c.n > 1 ? c.n : 0);
  const row = page.locator(`[data-reform="RA2"] [data-workstream="${withMilestones.id}"]`);
  await expect(row.getByRole('link', { name: withMilestones.name })).toHaveAttribute('href', `/items/workstream/${withMilestones.id}`);
  await expect(row.locator('.xp-ws-inst')).toHaveText(institution);
  await expect(row.getByRole('img', { name: '50% of milestones completed' })).toBeVisible();
  await expect(row.locator('.xp-ws-fig')).toHaveText('50% 1 / 2');
  // No milestones: it says so and shows no 0%.
  const emptyRow = page.locator(`[data-reform="RA2"] [data-workstream="${empty.id}"]`);
  await expect(emptyRow).toContainText('No milestones yet');
  await expect(emptyRow.locator('.xp-ws-inst')).toHaveText('Institution not set');
  await expect(emptyRow.locator('.xp-ws-fig, .xp-ws-bar')).toHaveCount(0);
  // The workstreams' milestones are among the reform's; the one under no instrument is the reform's only.
  const [ra2] = await query<{ total: number; in_workstreams: number }>(
    `select count(*)::int as total, (count(*) filter (where m.deliverable_id is not null))::int as in_workstreams
       from milestones m where m.reform_id = 'RA2' and m.archived_at is null and m.status <> 'cancelled'`,
  );
  await expect(page.locator('[data-reform="RA2"] .xp-count strong')).toHaveText(new RegExp(` / ${ra2!.total}$`));
  const totals = await page.locator('[data-reform="RA2"] .xp-ws-fig').allTextContents();
  expect(totals.reduce((sum, text) => sum + Number(/ \/ (\d+)$/.exec(text)![1]), 0)).toBe(ra2!.in_workstreams);
  expect(ra2!.in_workstreams).toBeLessThan(ra2!.total);
});

test('the workstream and institution filters narrow every tile and panel alike, and the figures match the records', async ({ page }) => {
  const institution = `Test fisheries service / to confirm (${RUN})`;
  const ws = await addWorkstream('WS-RA3-82', 'RA3', { owner_institution: institution });
  const instrument = await addInstrument('DL-RA3-820', ws.id);
  await addMilestone('MS-755', 'RA3', null, { deliverable_id: instrument.id, status: 'complete', actual_date: '2026-09-15' });
  const late = await addMilestone('MS-756', 'RA3', null, { deliverable_id: instrument.id, status: 'delayed', planned_date: '2026-09-15' });
  const soon = await addMilestone('MS-757', 'RA3', null, { deliverable_id: instrument.id, planned_date: inDays(10), last_confirmed_at: new Date().toISOString() });
  // A milestone of the same reform under no instrument, and one of another reform that names no institution.
  await addMilestone('MS-758', 'RA3', null, { planned_date: '2026-09-16' });
  const unowned = await addMilestone('MS-759', 'RA1', null, { planned_date: '2026-09-17' });
  const riskRa3 = await addRisk('RK-890', ['RA3'], { likelihood: 5, impact: 5 });
  const riskRa1 = await addRisk('RK-891', ['RA1'], { likelihood: 5, impact: 5 });
  const decisionRa3 = await addDecision('DC-890', ['RA3'], { follow_up_due: '2026-01-05' });
  const decisionRa1 = await addDecision('DC-891', ['RA1'], { follow_up_due: '2026-01-06' });
  // Three actions, each overdue before any other so they are in the five listed: one from the RA3
  // decision for the test institution, one from the RA1 decision for another, one with no source.
  const actionRa3 = await addAction('AN-8900', { source_type: 'decision', source_id: decisionRa3.id, owner_institution: institution, due_date: '2026-01-05' });
  const actionRa1 = await addAction('AN-8901', { source_type: 'decision', source_id: decisionRa1.id, owner_institution: 'Another test institution', due_date: '2026-01-06' });
  const actionLoose = await addAction('AN-8902', { due_date: '2026-01-07' });
  await query("insert into escalations (object_type, object_id, level, reason) select 'milestone', id, 4, 'overdue_14' from unnest($1::text[]) as id", [[late.id, unowned.id]]);
  await signIn(page, await createAccount('execnarrow', { role: 'viewer_internal' }));

  // ---- One workstream -------------------------------------------------------------------------
  await page.goto('/executive');
  const filters = page.getByTestId('exec-filters');
  // Every workstream is offered, each with its reform's code.
  const offered = await query<{ n: number }>('select count(*)::int as n from workstreams where archived_at is null');
  await expect(filters.locator('select[name="workstream"] option')).toHaveCount(offered[0]!.n + 1);
  await expect(filters.locator(`select[name="workstream"] option[value="${ws.id}"]`)).toHaveText(`RA3 · ${ws.name}`);
  await filters.locator('select[name="workstream"]').selectOption(ws.id);
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(new RegExp(`workstream=${ws.id}`));
  // The workstream brings its reform with it, and only that reform's workstreams are now offered.
  await expect(filters.locator('select[name="reform"]')).toHaveValue('RA3');
  for (const text of await filters.locator('select[name="workstream"] option:not([value=""])').allTextContents()) expect(text).toMatch(/^RA3 · /);
  const [w] = await query<{ total: number; completed: number; overdue: number; due: number; stale: number; risks: number; decisions: number; actions: number }>(
    `select count(*)::int as total, (count(*) filter (where f.status = 'complete'))::int as completed,
            (count(*) filter (where f.days_overdue > 0))::int as overdue,
            (count(*) filter (where f.days_to_due between 0 and 30))::int as due,
            (count(*) filter (where f.is_stale and f.status <> 'complete'))::int as stale,
            (select count(*)::int from risks k where k.status <> 'closed' and k.inherent_score >= 15 and exists (select 1 from risk_links l where l.risk_id = k.risk_id and l.object_type = 'reform' and l.object_id = 'RA3')) as risks,
            (select count(*)::int from decisions x where x.status in ('open', 'in_progress', 'on_hold') and exists (select 1 from decision_links l where l.decision_id = x.decision_id and l.object_type = 'reform' and l.object_id = 'RA3')) as decisions,
            (select count(*)::int from actions a where a.status = 'open' and (
               exists (select 1 from decision_links l where a.source_type = 'decision' and l.decision_id = a.source_id and l.object_type = 'reform' and l.object_id = 'RA3')
               or exists (select 1 from v_delivery_flags i where i.object_id = a.source_id and i.reform_id = 'RA3'))) as actions
       from v_delivery_flags f join deliverables d on d.deliverable_id = f.deliverable_id
      where f.object_type = 'milestone' and f.status <> 'cancelled' and d.workstream_id = $1`,
    [ws.id],
  );
  expect(w).toMatchObject({ total: 3, completed: 1, overdue: 1, due: 1 });
  await expect(tileFigure(page, 'reforms')).toHaveText('1');
  await expect(tileFigure(page, 'overdue')).toHaveText(String(w!.overdue));
  await expect(tileFigure(page, 'due')).toHaveText(String(w!.due));
  await expect(page.locator('[data-tile="overall"]')).toContainText(`${w!.completed} of ${w!.total} milestones completed`);
  await expect(page.locator('[data-tile="overall"]').getByRole('img')).toHaveAttribute('aria-label', '33% of milestones completed');
  // Risks, decisions and actions follow the reform the workstream belongs to.
  await expect(tileFigure(page, 'risks')).toHaveText(String(w!.risks));
  await expect(tileFigure(page, 'decisions')).toHaveText(String(w!.decisions));
  await expect(page.getByTestId('attention-risks')).toContainText(riskRa3.description);
  await expect(page.getByTestId('attention-risks')).not.toContainText(riskRa1.description);
  await expect(page.getByTestId('attention-decisions')).toContainText(decisionRa3.summary);
  await expect(page.getByTestId('attention-decisions')).not.toContainText(decisionRa1.summary);
  const actions = page.getByTestId('actions');
  await expect(actions.locator('.xp-head-note')).toHaveText(`${w!.actions} open`);
  await expect(actions.locator(`[data-action="${actionRa3.id}"]`)).toHaveCount(1);
  await expect(actions.locator(`[data-action="${actionRa1.id}"], [data-action="${actionLoose.id}"]`)).toHaveCount(0);
  // Reform progress, the delivery table and the milestone lists show the same milestones.
  await expect(page.locator('[data-reform]')).toHaveCount(1);
  await expect(page.locator('[data-reform="RA3"] .xp-count strong')).toHaveText(`${w!.completed} / ${w!.total}`);
  await expect(page.locator('[data-reform="RA3"] [data-workstream]')).toHaveCount(1);
  await expect(page.locator(`[data-workstream="${ws.id}"] .xp-ws-fig`)).toHaveText(`33% ${w!.completed} / ${w!.total}`);
  const table = page.getByTestId('delivery-by-reform');
  await expect(table.locator('tr[data-row="RA3"] td')).toHaveText([String(w!.due), String(w!.overdue), String(w!.completed), String(w!.stale)]);
  await expect(table.locator('tr[data-row="total"] td')).toHaveText([String(w!.due), String(w!.overdue), String(w!.completed), String(w!.stale)]);
  const lists = page.getByTestId('milestone-lists');
  await expect(lists.locator('[data-milestone]')).toHaveCount(2);
  await expect(lists.locator(`#xp-overdue [data-milestone="${late.id}"]`)).toHaveCount(1);
  await expect(lists.locator(`#xp-upcoming [data-milestone="${soon.id}"]`)).toHaveCount(1);
  const list = page.getByTestId('escalations');
  await expect(list.locator(`[data-escalation="${late.id}"]`)).toHaveCount(1);
  await expect(list.locator(`[data-escalation="${unowned.id}"]`)).toHaveCount(0);
  // The note says what is not filtered, and how risks and decisions follow a workstream.
  const note = page.getByTestId('exec-filter-note');
  await expect(note).toContainText('The update quality score is not filtered.');
  await expect(note).toContainText('A workstream counts as its reform.');

  // A workstream of another reform than the one chosen is ignored.
  await page.goto(`/executive?reform=RA1&workstream=${ws.id}`);
  await expect(filters.locator('select[name="reform"]')).toHaveValue('RA1');
  await expect(filters.locator('select[name="workstream"]')).toHaveValue('');
  await expect(page.locator('[data-reform]')).toHaveCount(1);
  await expect(page.locator('[data-reform="RA1"]')).toBeVisible();

  // ---- One institution --------------------------------------------------------------------------
  await page.goto('/executive');
  const [all] = await query<{ risks: number; decisions: number }>("select (select count(*)::int from risks where status <> 'closed' and inherent_score >= 15) as risks, (select count(*)::int from decisions where status in ('open', 'in_progress', 'on_hold')) as decisions");
  await filters.locator('select[name="institution"]').selectOption(institution);
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(filters.locator('select[name="institution"]')).toHaveValue(institution);
  const tally = (where: string, params: unknown[] = []) =>
    query<{ total: number; completed: number; overdue: number; due: number }>(
      `select count(*)::int as total, (count(*) filter (where status = 'complete'))::int as completed, (count(*) filter (where days_overdue > 0))::int as overdue,
              (count(*) filter (where days_to_due between 0 and 30))::int as due
         from v_delivery_flags where object_type = 'milestone' and status <> 'cancelled' and ${where}`,
      params,
    ).then((rows) => rows[0]!);
  const owned = await tally('institution = $1', [institution]);
  expect(owned).toMatchObject({ total: 3, completed: 1, overdue: 1, due: 1 });
  await expect(tileFigure(page, 'overdue')).toHaveText(String(owned.overdue));
  await expect(tileFigure(page, 'due')).toHaveText(String(owned.due));
  await expect(page.locator('[data-tile="overall"]')).toContainText(`${owned.completed} of ${owned.total} milestones completed`);
  await expect(table.locator('tr[data-row="total"] td').nth(1)).toHaveText(String(owned.overdue));
  await expect(lists.locator('[data-milestone]')).toHaveCount(2);
  for (const cell of await lists.locator('[data-milestone] td:nth-child(4)').allTextContents()) expect(cell).toBe(institution);
  // Risks and decisions are linked to reforms, not institutions: they are not narrowed, and the note says so.
  await expect(tileFigure(page, 'risks')).toHaveText(String(all!.risks));
  await expect(tileFigure(page, 'decisions')).toHaveText(String(all!.decisions));
  await expect(note).toContainText('Risks and decisions are linked to reforms, so they follow the reform and stage filters only.');
  // Actions and the Programme Director's list name an institution, so they follow it.
  await expect(actions.locator('[data-action]')).toHaveCount(1);
  await expect(actions.locator(`[data-action="${actionRa3.id}"]`)).toContainText(institution);
  await expect(list.locator('[data-escalation]')).toHaveCount(1);
  await expect(list.locator(`[data-escalation="${late.id}"] .esc-owner`)).toHaveText(institution);

  // ---- No institution set ------------------------------------------------------------------------
  await filters.locator('select[name="institution"]').selectOption({ label: 'Not set' });
  await filters.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/institution=none/);
  const unset = await tally('institution is null');
  expect(unset.overdue).toBeGreaterThanOrEqual(2);
  await expect(tileFigure(page, 'overdue')).toHaveText(String(unset.overdue));
  await expect(page.locator('[data-tile="overall"]')).toContainText(`${unset.completed} of ${unset.total} milestones completed`);
  for (const cell of await lists.locator('[data-milestone] td:nth-child(4)').allTextContents()) expect(cell).toBe('Institution not set');
  await expect(list.locator(`[data-escalation="${unowned.id}"]`)).toHaveCount(1);
  await expect(list.locator(`[data-escalation="${late.id}"]`)).toHaveCount(0);
  await expect(actions.locator(`[data-action="${actionLoose.id}"]`)).toHaveCount(1);
  await expect(actions.locator(`[data-action="${actionRa3.id}"]`)).toHaveCount(0);
});

test('milestones overdue and next due: one table, the longest overdue first, then the soonest to come, five of each', async ({ page }) => {
  // Six overdue and six to come in RA2, so each group is longer than its five rows.
  for (let i = 0; i < 6; i += 1) await addMilestone(`MS-${760 + i}`, 'RA2', null, { status: 'delayed', planned_date: `2026-01-${String(10 + i).padStart(2, '0')}` });
  for (let i = 0; i < 4; i += 1) await addMilestone(`MS-${766 + i}`, 'RA2', null, { planned_date: inDays(i), last_confirmed_at: new Date().toISOString() });
  await signIn(page, await createAccount('execlists', { role: 'viewer_internal' }));
  await page.goto('/executive?reform=RA2');
  const expected = async (where: string, order: string) =>
    query<{ object_id: string; name: string; due_date: string; days_overdue: number; days_to_due: number | null; institution: string | null }>(
      `select object_id, name, due_date::text, days_overdue::int, days_to_due::int, institution from v_delivery_flags
        where object_type = 'milestone' and reform_id = 'RA2' and status not in ('complete', 'cancelled') and ${where} order by ${order}, object_id`,
    );
  const overdue = await expected('days_overdue > 0', 'days_overdue desc');
  const upcoming = await expected('days_to_due is not null', 'days_to_due');
  expect(overdue.length).toBeGreaterThan(5);
  expect(upcoming.length).toBeGreaterThanOrEqual(4);
  const lists = page.getByTestId('milestone-lists');
  await expect(lists.getByRole('heading', { name: 'Milestones overdue and next due' })).toBeVisible();
  await expect(lists.getByRole('columnheader')).toHaveText(['ID', 'Milestone', 'Reform', 'Institutional owner', 'Due date', 'Days late or to go']);
  // Overdue comes first in the table, then what is next due.
  const groups = await lists.locator('tbody').evaluateAll((all) => all.map((g) => g.getAttribute('data-group')));
  expect(groups).toEqual(['overdue', 'upcoming']);
  const idsIn = (group: string) => lists.locator(`#xp-${group} [data-milestone]`).evaluateAll((rows) => rows.map((r) => r.getAttribute('data-milestone')));
  expect(await idsIn('overdue')).toEqual(overdue.slice(0, 5).map((m) => m.object_id));
  expect(await idsIn('upcoming')).toEqual(upcoming.slice(0, 5).map((m) => m.object_id));
  // The group heads count everything in the group, and say how many are due in the next 30 days as the tile does.
  await expect(lists.locator('#xp-overdue .xp-group')).toHaveText(`Overdue (${overdue.length})`);
  await expect(tileFigure(page, 'overdue')).toHaveText(String(overdue.length));
  const due = upcoming.filter((m) => m.days_to_due! <= 30).length;
  await expect(lists.locator('#xp-upcoming .xp-group')).toHaveText(`Next due (${upcoming.length}) · ${due} in the next 30 days`);
  await expect(tileFigure(page, 'due')).toHaveText(String(due));
  // A row: the ID as a link to the milestone, its name, reform, institution, date and days.
  const first = lists.locator(`[data-milestone="${overdue[0]!.object_id}"]`);
  await expect(first.getByRole('link', { name: overdue[0]!.object_id })).toHaveAttribute('href', `/items/milestone/${overdue[0]!.object_id}`);
  await expect(first.locator('td').nth(1)).toHaveText(overdue[0]!.name);
  await expect(first.locator('td').nth(2)).toHaveText('RA2');
  await expect(first.locator('td').nth(3)).toHaveText(overdue[0]!.institution ?? 'Institution not set');
  await expect(first.locator('td').nth(5)).toHaveText(`${overdue[0]!.days_overdue} days late`);
  const wording = (n: number) => (n === 0 ? 'Due today' : n === 1 ? '1 day to go' : `${n} days to go`);
  await expect(lists.locator(`[data-milestone="${upcoming[0]!.object_id}"] td`).nth(5)).toHaveText(wording(upcoming[0]!.days_to_due!));
  await expect(lists.locator(`[data-milestone="${upcoming[1]!.object_id}"] td`).nth(5)).toHaveText(wording(upcoming[1]!.days_to_due!));
  // The rest are on the pathway, with the reform filter kept.
  await expect(page.getByTestId('milestones-more')).toHaveAttribute('href', '/pathway?reform=RA2');
  await page.getByTestId('milestones-more').click();
  await expect(page).toHaveURL(/\/pathway\?reform=RA2$/);
  await expect(page.locator(`[data-item="${overdue[5]!.object_id}"]`)).toHaveCount(1);

  // A status filter with nothing open: each group says so, and no "more" link.
  await page.goto('/executive?reform=RA2&status=complete');
  await expect(lists.locator('[data-milestone]')).toHaveCount(0);
  await expect(lists).toContainText('No milestone is overdue.');
  await expect(lists).toContainText('No open milestone has a date still to come.');
  await expect(page.getByTestId('milestones-more')).toHaveCount(0);

  // A period in which only one milestone, in RA1, falls due: the other reforms say that nothing
  // matches the filters, not that they have no milestones yet.
  await addMilestone('MS-769', 'RA1', null, { planned_date: '2099-12-01', last_confirmed_at: new Date().toISOString() });
  await page.goto('/executive?period=2099-Q4');
  await expect(page.locator('[data-reform="RA1"] .xp-count strong')).toHaveText('0 / 1');
  for (const reform of ['RA2', 'RA3']) {
    await expect(page.locator(`[data-reform="${reform}"] .xp-nobar`)).toHaveText('No milestones match the filters');
    await expect(page.locator(`[data-reform="${reform}"]`)).not.toContainText('No milestones yet');
  }
  await expect(lists.locator('[data-milestone]')).toHaveCount(1);
});

test('key management actions: the open ones, overdue first, five rows and a link to the rest; a counterpart sees those of their reform', async ({ page, browser }) => {
  const decision = await addDecision('DC-890', ['RA1']);
  // Six of this test's own, overdue before any other, so the first five rows are theirs.
  const dates = ['2026-01-06', '2026-01-02', '2026-01-04', '2026-01-03', '2026-01-05', '2026-01-07'];
  for (const [i, date] of dates.entries()) await addAction(`AN-${8900 + i}`, { due_date: date, source_type: i === 1 ? 'decision' : 'other', source_id: i === 1 ? decision.id : null, owner_institution: i === 1 ? 'Test ministry' : null });
  await addAction('AN-8906', { status: 'done', due_date: '2026-01-01', completed_at: new Date().toISOString() });
  await addAction('AN-8907', { status: 'cancelled', due_date: '2026-01-01' });
  await signIn(page, await createAccount('execact', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const panel = page.getByTestId('actions');
  await expect(panel.getByRole('heading', { name: /Key management actions/ })).toBeVisible();
  const [open] = await query<{ n: number }>("select count(*)::int as n from actions where status = 'open'");
  await expect(panel.locator('.xp-head-note')).toHaveText(`${open!.n} open`);
  await expect(panel.getByRole('columnheader')).toHaveText(['ID', 'Action', 'Institutional owner', 'Due date']);
  const rows = panel.locator('[data-action]');
  expect(await rows.evaluateAll((all) => all.map((r) => r.getAttribute('data-action')))).toEqual(['AN-8901', 'AN-8903', 'AN-8902', 'AN-8904', 'AN-8900']);
  // A row: what to do, where it came from (a link to that record), the institution and the date, red when overdue.
  const first = rows.first();
  await expect(first.locator('td').nth(1)).toContainText(`Test action AN-8901 (${RUN})`);
  await expect(first.locator('.xp-src')).toHaveText(new RegExp(`^From: Decision\\s+${decision.id}$`));
  await expect(first.getByRole('link', { name: decision.id })).toHaveAttribute('href', `/governance?decision=${decision.id}`);
  await expect(first.locator('td').nth(2)).toHaveText('Test ministry');
  await expect(first.locator('td').nth(3)).toHaveText('2 Jan 2026');
  await expect(first.locator('td').nth(3)).toHaveClass(/n-red/);
  await expect(rows.nth(1).locator('td').nth(2)).toHaveText('Institution not set');
  // Done and cancelled actions are not listed or counted.
  await expect(panel).not.toContainText('AN-8906');
  await expect(panel).not.toContainText('AN-8907');
  // The rest are where actions live.
  const more = panel.getByRole('link', { name: `All open actions (${open!.n})` });
  await expect(more).toHaveAttribute('href', '/governance?tab=actions');
  await more.click();
  await expect(page.getByTestId('actions').locator('tbody tr')).toHaveCount((await query<{ n: number }>('select count(*)::int as n from actions'))[0]!.n);
  // An action follows the reform of the record it came from.
  await page.goto('/executive?reform=RA1');
  await expect(page.getByTestId('actions').locator('[data-action="AN-8901"]')).toHaveCount(1);
  await page.goto('/executive?reform=RA2');
  await expect(page.getByTestId('actions').locator('[data-action="AN-8901"]')).toHaveCount(0);

  // A government counterpart reads the actions that arise in their own reform and no other
  // (proposed, decision 149): here the one from the RA1 decision, not those with no source.
  const counterpart = await browser.newContext();
  const theirs = await counterpart.newPage();
  await signIn(theirs, await createAccount('execactcp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await theirs.goto('/executive');
  await expect(theirs.getByTestId('milestone-lists')).toBeVisible();
  const theirActions = theirs.getByTestId('actions');
  await expect(theirActions.getByRole('heading', { name: /Key management actions/ })).toBeVisible();
  await expect(theirActions.locator('[data-action="AN-8901"]')).toHaveCount(1);
  await expect(theirActions.locator('[data-action="AN-8901"] td').nth(2)).toHaveText('Test ministry');
  for (const other of ['AN-8900', 'AN-8902', 'AN-8903', 'AN-8904', 'AN-8905']) await expect(theirActions.locator(`[data-action="${other}"]`)).toHaveCount(0);
  await counterpart.close();
});

test('programme-wide milestones: the panel and the row show only while there is one', async ({ page }) => {
  // None in the programme's records for the length of the test.
  const programme = (await query<{ id: string }>("select milestone_id as id from milestones where scope = 'programme' and archived_at is null")).map((r) => r.id);
  if (programme.length > 0) {
    await keepRows('milestones', 'milestone_id', programme);
    await query('update milestones set archived_at = now() where milestone_id = any($1::text[])', [programme]);
  }
  await signIn(page, await createAccount('execprog', { role: 'viewer_internal' }));
  await page.goto('/executive');
  const heading = page.getByRole('heading', { name: 'Programme-wide milestones' });
  const row = page.getByTestId('delivery-by-reform').locator('tr[data-row="programme"]');
  await expect(heading).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('Programme-wide');
  // With none, the actions and the quality score share a row.
  const top = async (testId: string) => Math.round((await page.locator(testId).boundingBox())!.y);
  expect(await top('[data-testid="actions"]')).toBe(await top('.quality-panel'));

  const one = await addMilestone('MS-890', null, null, { planned_date: inDays(12), last_confirmed_at: new Date().toISOString() });
  await page.reload();
  await expect(heading).toBeVisible();
  await expect(page.locator('.programme-panel').getByRole('link', { name: one.name })).toHaveAttribute('href', `/items/milestone/${one.id}`);
  await expect(row.locator('th')).toHaveText('Programme-wide');
  await expect(row.locator('td')).toHaveText(['1', '0', '0', '0']);
  // It is in the list of what is next due, named as programme-wide.
  await expect(page.locator(`#xp-upcoming [data-milestone="${one.id}"] td`).nth(2)).toHaveText('Programme-wide');
  // The programme-wide list now sits beside the quality score, under the actions.
  expect(await top('.programme-panel')).toBe(await top('.quality-panel'));
  expect(await top('[data-testid="actions"]')).toBeLessThan(await top('.programme-panel'));
  // It follows the filters: no reform holds it, and a status it does not have leaves the list empty.
  await page.goto('/executive?reform=RA1');
  await expect(heading).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await page.goto('/executive?status=delayed');
  await expect(heading).toBeVisible();
  await expect(page.locator('.programme-panel')).toContainText('Nothing matches these filters.');
  await expect(row.locator('td')).toHaveText(['0', '0', '0', '0']);
});

test('at 1360 px the delivery table shows all four figures; on a phone the page does not scroll sideways', async ({ page }) => {
  // Long names, as the programme writes them, and a programme-wide row.
  const long = 'Test ministry of fisheries / relevant public institutions to confirm';
  const ws = await addWorkstream('WS-RA3-82', 'RA3', { owner_institution: long, name: `Test workstream with a long name for professionalisation (${RUN})` });
  const instrument = await addInstrument('DL-RA3-820', ws.id);
  await addMilestone('MS-755', 'RA3', null, { deliverable_id: instrument.id, status: 'delayed', planned_date: '2026-09-15' });
  await addMilestone('MS-890', null, null);
  await addAction('AN-8900', { owner_institution: long, due_date: '2026-01-05', source_type: 'review', source_id: instrument.id });
  await signIn(page, await createAccount('execwide', { role: 'viewer_internal' }));
  for (const lang of ['en', 'fr']) {
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.goto('/executive');
    if (lang === 'fr') {
      await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    }
    expect(await noSidewaysScroll(page), lang).toBeLessThanOrEqual(0);
    const table = page.getByTestId('delivery-by-reform');
    // Nothing of the table is cut off: its box does not scroll, and every figure of the widest
    // row sits inside the panel.
    const scroll = await table.locator('xpath=..').evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(scroll.scroll, lang).toBeLessThanOrEqual(scroll.client);
    const panel = (await table.locator('xpath=ancestor::section[1]').boundingBox())!;
    await expect(table.locator('thead th')).toHaveCount(5);
    for (const cell of await table.locator('tr[data-row="RA3"] td, thead th, tr[data-row="total"] td').all()) {
      const box = (await cell.boundingBox())!;
      expect(box.width, lang).toBeGreaterThan(40);
      expect(box.x + box.width, lang).toBeLessThanOrEqual(panel.x + panel.width);
    }
    // The delivery table and what needs attention still sit side by side.
    expect(panel.width).toBeLessThan(700);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/executive');
    expect(await noSidewaysScroll(page), `${lang} on a phone`).toBeLessThanOrEqual(0);
    // The wide tables scroll inside their own panels instead.
    await expect(page.locator(`[data-workstream="${ws.id}"]`)).toBeVisible();
    await page.goto(`/executive?workstream=${ws.id}`);
    expect(await noSidewaysScroll(page), `${lang} on a phone, filtered`).toBeLessThanOrEqual(0);
  }
});

test('in the dark theme the tiles, panels and lists keep their colours readable', async ({ page }) => {
  await addMilestone('MS-750', 'RA1', null, { planned_date: '2026-09-15', status: 'delayed' });
  await signIn(page, await createAccount('execdark', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await page.getByRole('banner').getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const colour = (selector: string, property: 'color' | 'backgroundColor') => page.locator(selector).first().evaluate((el, p) => getComputedStyle(el)[p], property);
  // The tile is a soft tint of its colour (decision 160, --color-tint-red in the dark theme); its
  // figure, a link, keeps the tile's colour (red for overdue).
  expect(await colour('[data-tile="overdue"]', 'backgroundColor')).toBe('rgb(42, 26, 24)');
  expect(await colour('[data-tile="overdue"] a', 'color')).toBe('rgb(255, 146, 133)');
  expect(await colour('[data-tile="reforms"] a', 'color')).toBe('rgb(95, 211, 166)');
  expect(await colour('[data-testid="reform-split"]', 'color')).toBe('rgb(165, 176, 169)');
  // The new lists: a tinted band with its own text colour, on the dark surface.
  expect(await colour('#xp-overdue .xp-group', 'color')).toBe('rgb(255, 146, 133)');
  expect(await colour('#xp-overdue .xp-group', 'backgroundColor')).not.toBe('rgb(253, 236, 234)');
  expect(await colour('[data-testid="milestone-lists"]', 'backgroundColor')).toBe('rgb(20, 26, 23)');
  expect(await colour('[data-testid="actions"]', 'backgroundColor')).toBe('rgb(20, 26, 23)');
  await expect(page.locator('#xp-overdue [data-milestone="MS-750"]')).toBeVisible();
});

test('the Executive view in French, and on a phone without sideways scrolling', async ({ page }) => {
  // A programme-wide milestone, so its row and panel show (decision 145), an overdue one and an action.
  await addMilestone('MS-890', null, null);
  await addMilestone('MS-750', 'RA1', null, { planned_date: '2026-09-15', status: 'delayed' });
  await addAction('AN-8900', { due_date: '2026-01-05' });
  await signIn(page, await createAccount('execfr', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByTestId('exec-tiles')).toContainText('Réformes suivies');
  await expect(page.getByRole('heading', { name: /Avancement des réformes/ })).toBeVisible();
  await expect(page.getByTestId('delivery-by-reform')).toContainText('Ensemble du programme');
  await expect(page.getByRole('heading', { name: "Jalons de l'ensemble du programme" })).toBeVisible();
  // What decision 145 added, in French.
  const filters = page.getByTestId('exec-filters');
  for (const label of ['Axe de travail', 'Institution responsable', 'Étape de la réforme']) await expect(filters).toContainText(label);
  await expect(filters.locator('select[name="institution"] option').last()).toHaveText('Non renseigné');
  await expect(page.getByTestId('reform-split').locator('span')).toHaveText([/^\d+ non démarrées$/, /^\d+ en cours$/, /^\d+ achevées$/]);
  await expect(page.getByRole('heading', { name: 'Jalons en retard et prochaines échéances' })).toBeVisible();
  await expect(page.locator('#xp-overdue .xp-group')).toHaveText(/^En retard \(\d+\)$/);
  await expect(page.locator('#xp-overdue [data-milestone="MS-750"] td').nth(5)).toHaveText(/^\d+ jours de retard$/);
  await expect(page.locator('#xp-upcoming .xp-group')).toHaveText(/^Prochaines échéances \(\d+\) · \d+ dans les 30 prochains jours$/);
  await expect(page.getByRole('heading', { name: /Actions clés de gestion/ })).toBeVisible();
  await expect(page.getByTestId('actions').locator('.xp-head-note')).toHaveText(/^\d+ ouvertes$/);
  await expect(page.locator('[data-action="AN-8900"] .xp-src')).toHaveText(/^Origine : Autre\s*$/);
  await page.goto('/executive?institution=none');
  await expect(page.getByTestId('exec-filter-note')).toContainText("La note de qualité des mises à jour n'est pas filtrée.");
  await expect(page.getByTestId('exec-filter-note')).toContainText('Un axe de travail compte comme sa réforme.');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/executive');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});
