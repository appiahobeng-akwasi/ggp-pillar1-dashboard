// The four remaining views (spec 01 section 8, decisions 58 to 60): Portfolio, Risk and
// bottleneck, MERL, and Governance and adaptation; what counterparts see; the regrouped menu.
import { expect, test } from '@playwright/test';
import { addAdaptation, addDecision, addMilestone, addReadiness, addRisk, addRows, createAccount, keepRows, query, removeTestRecords, signIn, signInAdmin } from './helpers';

// Records of this file's own: readiness assessments RD-801 to RD-803, risks RK-801 to RK-803,
// milestone MS-876, decisions DC-801 to DC-803, adaptations AD-801 and AD-802, two who-does-what rows.
test.afterEach(removeTestRecords);

test('Portfolio: readiness with the proposed score, stages and the distribution', async ({ page }) => {
  // An assessment for each reform, dated today so it is the latest. Two highs and four mediums
  // score 78 on the proposed method (14 of 18); one high, four mediums and a low score 67.
  const ready = { political_commitment: 'high', institutional_ownership: 'high', technical_readiness: 'medium', financial_readiness: 'medium', stakeholder_alignment: 'medium', implementation_capacity: 'medium' };
  await addReadiness('RD-801', 'RA1', { ...ready, overall_score_source: 72 });
  await addReadiness('RD-802', 'RA2', { ...ready, overall_score_source: 68 });
  await addReadiness('RD-803', 'RA3', { ...ready, institutional_ownership: 'medium', financial_readiness: 'low', overall_score_source: 64 });
  await signIn(page, await createAccount('pfviewer', { role: 'viewer_internal' }));
  await page.getByTestId('nav-views').getByRole('link', { name: 'Portfolio' }).click();
  await expect(page.getByRole('heading', { name: 'Portfolio', level: 1 })).toBeVisible();
  await expect(page.getByTestId('as-of')).toContainText('items have not been confirmed for over 30 days');
  await expect(page.locator('[data-testid="readiness"] tr[data-reform="RA1"]')).toContainText('78');
  await expect(page.locator('[data-testid="readiness"] tr[data-reform="RA1"]')).toContainText('Source: 72');
  await expect(page.getByTestId('score-method')).toContainText('Proposed method, not yet agreed');
  // Readiness bands (decision 105): a tint and a name from the score; the ring sweeps in.
  const gauges = page.getByTestId('readiness-gauges');
  await expect(gauges.locator('li[data-band="ready"]')).toHaveCount(2);
  await expect(gauges.locator('li[data-band="getting_there"]')).toContainText('Getting there');
  await expect(gauges.locator('li').first().getByTestId('band')).toHaveText('Ready');
  await expect(gauges.locator('.ring-sweep')).toHaveCount(3);
  await expect(gauges.locator('svg[role="img"]').first()).toHaveAttribute('aria-label', /Ready\.$/);
  // Where each reform is on its pathway is on Executive and Pathway, not here (decision 103).
  await expect(page.locator('[data-testid="pathway-grid"], .tracks')).toHaveCount(0);
  await expect(page.getByText('No item waits for an item in another reform.')).toBeVisible();
  await page.getByLabel('Reform', { exact: true }).selectOption('RA3');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('[data-testid="readiness"] tbody tr')).toHaveCount(1);
  await expect(page.locator('[data-testid="readiness"] tr[data-reform="RA3"]')).toHaveCount(1);
});

test('Risks: level tiles, the register with its side panel, one heatmap at a time, bottlenecks (decision 90)', async ({ page }) => {
  // Three risks of this test's own: the highest there can be (5 by 5), a low one whose review
  // date has passed, and a medium one. And an overdue item with no owner, for the bottlenecks.
  const top = await addRisk('RK-801', ['RA1'], { likelihood: 5, impact: 5 });
  await addRisk('RK-802', ['RA2'], { likelihood: 2, impact: 2, review_date: '2026-10-01' });
  await addRisk('RK-803', ['RA3'], { likelihood: 3, impact: 3 });
  await addMilestone('MS-876', 'RA1', null);
  await signIn(page, await createAccount('rkviewer', { role: 'viewer_internal' }));
  await page.goto('/risks');
  for (const id of ['level-high', 'level-medium', 'level-low', 'reviews-overdue']) await expect(page.getByTestId(id)).toContainText(/\d+/);
  // The tiles count what the records hold.
  const [counts] = await query<{ high: number; medium: number; low: number }>(
    `select count(*) filter (where inherent_score >= 15)::int as high, count(*) filter (where inherent_score between 8 and 14)::int as medium,
            count(*) filter (where inherent_score < 8)::int as low
       from risks where status <> 'closed'`,
  );
  await expect(page.getByTestId('level-high')).toContainText(String(counts!.high));
  await expect(page.getByTestId('level-medium')).toContainText(String(counts!.medium));
  await expect(page.getByTestId('level-low')).toContainText(String(counts!.low));
  const rows = page.locator('[data-testid="risk-list"] tbody tr');
  const all = await rows.count();
  expect(all).toBeGreaterThanOrEqual(3);

  // A risk opens in the side panel with the detail the register leaves out.
  await page.locator(`tr[data-risk="${top.id}"]`).getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(`risk=${top.id}`));
  await expect(page.getByTestId('risk-facts')).toContainText('25 (likelihood 5 × impact 5)');
  await expect(page.getByTestId('risk-facts')).toContainText('Mitigation');
  await page.getByTestId('side-panel').getByRole('link', { name: 'Close' }).click();
  await expect(page).not.toHaveURL(/risk=/);

  // The heatmap tab shows one map at a time; a square lists its risks in the register.
  const tabs = page.getByRole('navigation', { name: 'Sections of the risk view' });
  await tabs.getByRole('link', { name: /Heatmap/ }).click();
  await expect(page.getByTestId('heatmap-inherent')).toBeVisible();
  await expect(page.getByTestId('heatmap-residual')).toHaveCount(0);
  // Beside the map, what it means: the two scales, the score, the two maps and the colour bands.
  const defs = page.getByTestId('heatmap-definitions');
  await expect(defs.getByRole('heading', { name: 'How to read the heatmap' })).toBeVisible();
  for (const text of ['Likelihood', 'Impact', 'Score', 'Inherent risk', 'Residual risk', 'High (15 and over)', 'Medium (8 to 14)', 'Low (under 8)']) await expect(defs).toContainText(text);
  await page.getByRole('navigation', { name: 'Which heatmap' }).getByRole('link', { name: 'Residual risk' }).click();
  await expect(page.getByTestId('heatmap-residual')).toBeVisible();
  await page.getByRole('navigation', { name: 'Which heatmap' }).getByRole('link', { name: 'Inherent risk' }).click();
  await page.getByTestId('heatmap-inherent').getByRole('link', { name: /likelihood 5 and impact 5/ }).click();
  await expect(page).toHaveURL(/tab=register/);
  await expect(page.locator(`[data-testid="risk-list"] tbody tr[data-risk="${top.id}"]`)).toBeVisible();
  expect(await rows.count()).toBeLessThan(all);
  await page.getByRole('link', { name: 'Show all' }).click();

  // The overdue tile filters the register, and the filters keep the tab.
  await page.getByTestId('reviews-overdue').click();
  await expect(page.locator('[data-testid="risk-list"] tbody tr').first().getByTestId('review-overdue')).toBeVisible();
  await expect(page.locator('[data-testid="risk-list"] tbody tr[data-risk="RK-802"]')).toBeVisible();
  await expect(page.locator(`[data-testid="risk-list"] tbody tr[data-risk="${top.id}"]`)).toHaveCount(0);
  await page.getByLabel('Status', { exact: true }).selectOption('all');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/tab=register/);

  await tabs.getByRole('link', { name: /Bottlenecks/ }).click();
  await expect(page.getByTestId('bottlenecks-owner')).toBeVisible();
  await expect(page.getByTestId('bottlenecks-how')).toContainText('has a blocker written on it or is past its due date');
  await expect(page.getByTestId('bottlenecks-institution')).toContainText('No institution recorded');
});

test('MERL: tiles, indicators by level, the unconfirmed life-of-programme target in the panel, breakdowns, learning (decision 90)', async ({ page }) => {
  await signIn(page, await createAccount('mlviewer', { role: 'viewer_internal' }));
  await page.goto('/merl');
  const rows = page.locator('[data-testid="indicators"] tbody tr');
  expect(await rows.count()).toBeGreaterThan(10);
  await expect(page.getByTestId('tile-indicators')).toContainText(String(await rows.count()));
  await expect(page.locator('[data-indicator="O1.2"]')).toContainText('Proxy');
  // Life-of-programme targets are unconfirmed, so the panel says so instead of a number.
  await page.locator('[data-indicator="O1.2"]').getByRole('link').click();
  await expect(page.getByTestId('lop')).toHaveText('Not confirmed');
  await expect(page.getByTestId('indicator-facts')).toContainText('Baseline');
  await expect(page.getByTestId('indicator-cadence')).toBeVisible();
  await expect(page.getByTestId('indicator-freshness')).toBeVisible();
  await expect(page.getByTestId('indicator-source')).toBeVisible();
  await page.getByTestId('side-panel').getByRole('link', { name: 'Close' }).click();

  const tabs = page.getByRole('navigation', { name: 'Sections of the Monitoring & Evaluation view' });
  await tabs.getByRole('link', { name: /Breakdowns/ }).click();
  await expect(page.locator('[data-dimension="gender"]')).toContainText('Women with a financial account');
  await tabs.getByRole('link', { name: /Learning log/ }).click();
  await expect(page.getByTestId('learning').getByRole('link')).toHaveCount(7);
  await page.getByTestId('learning').getByRole('link').first().click();
  await expect(page.getByTestId('learning-facts')).toContainText('What it means');

  await page.goto('/merl');
  await page.getByLabel('Result level').selectOption('output');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('[data-indicator="O1.1"]')).toHaveCount(0);
});

test('Governance: tiles, one tab at a time, a decision and an adaptation in the side panel (decision 90)', async ({ page }) => {
  // Decisions of this test's own: one open and linked to two reforms with its follow-up overdue,
  // one open, one implemented. Two adaptations, and a who-does-what row for RA1 and for RA2.
  await addDecision('DC-801', ['RA1', 'RA2'], { follow_up_due: '2026-10-01' });
  const second = await addDecision('DC-802', ['RA3']);
  const done = await addDecision('DC-803', ['RA1'], { status: 'implemented' });
  await addAdaptation('AD-801', ['RA1']);
  await addAdaptation('AD-802', ['RA2'], { change_approved: true, approval_date: '2026-11-02', approved_by: 'Test approver', rationale: 'Test rationale' });
  await addRows('governance_raci', 'raci_id', [
    { raci_id: 'E2E-RA1', reform_id: 'RA1', activity: 'Update the reform register (test)', responsible: 'Reform lead' },
    { raci_id: 'E2E-RA2', reform_id: 'RA2', activity: 'Approve the insurance reform note (test)', responsible: 'ARCA' },
  ]);
  const [n] = await query<{ open: number; total: number; adaptations: number }>(
    "select (select count(*)::int from decisions where status in ('open', 'in_progress', 'on_hold')) as open, (select count(*)::int from decisions) as total, (select count(*)::int from adaptations) as adaptations",
  );
  await signIn(page, await createAccount('gvviewer', { role: 'viewer_internal' }));
  await page.goto('/governance');
  const tabs = page.getByRole('navigation', { name: 'Sections of the Decisions and actions view' });
  // Open decisions only at first, each counted once however many reforms it is linked to.
  expect(n!.open).toBeGreaterThanOrEqual(2);
  await expect(tabs.getByRole('link', { name: /Decisions/ }).locator('.tab-pill')).toHaveText(String(n!.open));
  await expect(page.getByTestId('open-decisions')).toContainText(String(n!.open));
  await expect(page.locator('tr[data-decision="DC-801"]')).toHaveCount(1);
  await expect(page.locator('tr[data-decision="DC-801"]').getByTestId('follow-up-overdue')).toBeVisible();
  await expect(page.locator(`tr[data-decision="${done.id}"]`)).toHaveCount(0);

  // A decision opens with its reason and follow-up; the table keeps one line each.
  await page.locator(`tr[data-decision="${second.id}"]`).getByRole('link').click();
  await expect(page.getByTestId('decision-facts')).toContainText('Because');
  await expect(page.getByTestId('decision-facts')).toContainText('Follow-up');
  await page.getByTestId('side-panel').getByRole('link', { name: 'Close' }).click();

  await page.getByLabel('Decision status').selectOption('all');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(tabs.getByRole('link', { name: /Decisions/ }).locator('.tab-pill')).toHaveText(String(n!.total));
  await expect(page.locator(`tr[data-decision="${done.id}"]`)).toHaveCount(1);

  await tabs.getByRole('link', { name: /Adaptations/ }).click();
  await expect(page.locator('[data-testid="adaptations"] tbody tr')).toHaveCount(n!.adaptations);
  await page.locator('tr[data-adaptation="AD-801"]').getByRole('link').click();
  await expect(page.getByTestId('adaptation-facts')).toContainText('Original plan');

  await page.goto('/governance?tab=raci');
  await expect(page.getByTestId('raci')).toContainText('Update the reform register (test)');
  await page.getByRole('navigation', { name: 'Which reform' }).getByRole('link', { name: 'RA2' }).click();
  await expect(page.getByTestId('raci')).toContainText('Approve the insurance reform note (test)');

  await page.goto('/governance?tab=reviews');
  await expect(page.getByText('No review meeting is in the calendar yet.')).toBeVisible();
});

test('counterparts see Executive, Pathway, Risks and Governance for their reforms; Portfolio and MERL are closed to them (decisions 103 and 149)', async ({ page }) => {
  await signIn(page, await createAccount('cpviews', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  const views = page.getByTestId('nav-views');
  for (const name of ['Executive', 'Pathway', 'Risks', 'Decisions and actions']) await expect(views.getByRole('link', { name })).toBeVisible();
  for (const name of ['Portfolio', 'Monitoring & Evaluation']) await expect(views.getByRole('link', { name })).toHaveCount(0);
  await page.goto('/portfolio');
  await expect(page.getByTestId('readiness')).toHaveCount(0);
  await expect(page.getByText('Readiness and dependencies are for programme staff only.')).toBeVisible();
  await page.goto('/merl');
  await expect(page.getByText('Indicators and learning are for programme staff only.')).toBeVisible();
  // Proposed (decision 149): Risks and Governance open for their own reforms, and say so.
  for (const [path, heading] of [
    ['/risks', 'Risks and bottlenecks'],
    ['/governance', 'Decisions and actions'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
    await expect(page.getByTestId('counterpart-note')).toHaveText('This view is limited to your reforms. It names institutions, not people.');
  }
});

test('the sidebar: work, the eight views and the executive report, admin; Admin opens the hub', async ({ page }) => {
  await signInAdmin(page, await createAccount('navadmin', { role: 'programme_admin' }));
  // The eight views (the Gantt chart is decision 204, Connections decision 213), plus the
  // executive report after Executive for programme staff (decision 178).
  const views = page.getByTestId('nav-views');
  await expect(views.getByRole('link')).toHaveCount(9);
  await expect(views.getByRole('link', { name: 'Connections', exact: true })).toHaveAttribute('href', '/connections');
  await expect(views.getByRole('link', { name: 'Gantt chart', exact: true })).toHaveAttribute('href', '/gantt');
  await expect(views.getByRole('link', { name: 'Executive report', exact: true })).toHaveAttribute('href', '/reports/executive');
  for (const name of ['My items', 'Approvals', 'Bulk upload', 'For someone else', 'Reviews']) await expect(page.getByTestId('nav-work').getByRole('link', { name })).toBeVisible();
  for (const name of ['Data quality', 'People and access', 'Tasks', 'Errors']) await expect(page.getByTestId('nav-admin').getByRole('link', { name, exact: true })).toBeVisible();
  await page.getByTestId('nav-admin').getByRole('link', { name: 'Admin', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Admin', level: 1 })).toBeVisible();
  for (const name of ['Users and access', 'People without accounts', 'Scheduled tasks']) await expect(page.getByRole('main').getByRole('link', { name, exact: true })).toBeVisible();
});

test('each view dates its own data (decision 92)', async ({ page }) => {
  await signIn(page, await createAccount('asofviewer', { role: 'viewer_internal' }));
  const expected: Array<[string, string, RegExp]> = [
    ['/executive', 'delivery', /confirmed|Never/i],
    ['/risks', 'risks', /Risk register last changed on|No open risk/],
    ['/merl', 'merl', /Latest approved indicator value|No indicator value has been approved/],
    ['/governance', 'governance', /Decision log last changed on|No decision or adaptation/],
    ['/portfolio', 'portfolio', /Readiness last assessed on|No readiness assessment/],
  ];
  for (const [path, kind, text] of expected) {
    await page.goto(path);
    const asOf = page.getByTestId('as-of');
    await expect(asOf).toHaveAttribute('data-kind', kind);
    await expect(asOf).toContainText(text);
  }
});

test('one source for the current stage: Executive names every stage in progress, in French too (decision 103)', async ({ page }) => {
  // RA1 with two stages under way at once: technical design and consultation. Its stage records
  // are put back as they were afterwards.
  const stages = await query<{ id: string; stage: string }>("select stage_record_id as id, stage from reform_stages where reform_id = 'RA1' and stage in ('technical_design', 'consultation')");
  expect(stages).toHaveLength(2);
  await keepRows('reform_stages', 'stage_record_id', stages.map((st) => st.id));
  await query("update reform_stages set status = 'in_progress', entry_date = '2026-08-01', exit_date = null where reform_id = 'RA1' and stage = 'technical_design'");
  await query("update reform_stages set status = 'in_progress', entry_date = '2026-11-02', exit_date = null where reform_id = 'RA1' and stage = 'consultation'");
  await signIn(page, await createAccount('stagesource', { role: 'viewer_internal' }));
  await page.goto('/executive');
  await expect(page.locator('[data-reform="RA1"] [data-testid="stage-now"]')).toHaveText(/^Technical design · .+ \+ Consultation · /);
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('[data-reform="RA1"] [data-testid="stage-now"]')).toHaveText(/^Conception technique · .+ \+ Consultation · /);
});

test('MERL breakdowns on one graduated scale: province grid, gender gaps, numbers on request (decision 101)', async ({ page }) => {
  await signIn(page, await createAccount('merlgrid', { role: 'viewer_internal' }));
  await page.goto('/merl?tab=breakdowns');

  // Climate-smart adoption: one row per practice, one bar per province, ticks at 0, 25, 50, 75, 100.
  const grid = page.locator('[data-dimension="csa_adoption"][data-shape="grid"]');
  const chart = grid.locator('.gb-grid');
  await expect(chart.locator('thead th')).toHaveCount(5);
  await expect(chart.locator('tbody tr')).toHaveCount(7);
  await expect(chart.locator('tbody tr').first().locator('svg[role="img"]')).toHaveCount(4);
  await expect(grid.locator('svg[role="img"]').first().locator('.gb-tick')).toHaveCount(5);
  // Hairlines every 5% between the main marks (decision 106): 19 inner marks, less the 3 main ones.
  await expect(grid.locator('svg[role="img"]').first().locator('.gb-minor')).toHaveCount(16);

  // The MERL sections are tabs, the open one marked (decision 106; plain underlined since decision 115).
  const tabNav = page.getByRole('navigation', { name: 'Sections of the Monitoring & Evaluation view' });
  await expect(tabNav).toHaveClass(/shaded/);
  await expect(tabNav.getByRole('link', { name: /Breakdowns/ })).toHaveAttribute('aria-current', 'page');
  await expect(grid.locator('svg[aria-label="Kongo Central: 45% to 60%"]')).toHaveCount(1);
  await expect(chart.locator('thead .gb-axis').first()).toHaveText('050100%');

  // No figures printed beside the bars; they are in the labels and in "Show the numbers".
  await expect(page.locator('.range-value')).toHaveCount(0);
  await grid.getByText('Show the numbers').click();
  await expect(grid.locator('.data-table')).toContainText('45% to 60%');

  // Gender: women and men of the same measure on one line, so the gap shows.
  const gender = page.locator('[data-dimension="gender"]');
  await expect(gender.locator('svg[aria-label^="With a financial account: women 41%, men 53%"]')).toHaveCount(1);
  await expect(gender.locator('svg[aria-label^="Women labour force participation"]')).toHaveCount(1);
  await expect(gender).toContainText('Filled dot: women. Ring: men.');

  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(gender).toContainText('Point plein : femmes.');

  await page.setViewportSize({ width: 375, height: 812 });
  await page.reload();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
