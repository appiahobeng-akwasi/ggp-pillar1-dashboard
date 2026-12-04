// The Gantt chart (decision 204): one reform's workstreams, instruments and milestones by month,
// programme-wide milestones on a chart of their own, French, and what a counterpart may see.
// Changing the plan on the chart (decision 206): dragging, typing dates, the review of what a
// change affects, sending it for approval, and the plan changing only once it is approved.
// Records of this file's own: workstreams WS-RA3-87 and WS-RA3-88, instruments DL-RA3-870 and
// DL-RA3-880, and milestones MS-805 to MS-809 and MS-893.
import { expect, test } from '@playwright/test';
import { addInstrument, addMilestone, addWorkstream, approveAsSecondAdmin, chooseApprover, createAccount, query, removeTestRecords, signIn } from './helpers';

test.afterEach(removeTestRecords);

test('a reform on the chart: its workstream, instrument and milestones, a moved milestone, items under no deliverable, and the programme apart', async ({ page }) => {
  const ws = await addWorkstream('WS-RA3-87', 'RA3');
  const instrument = await addInstrument('DL-RA3-870', ws.id);
  // Planned for March, now forecast for the end of April: a hollow diamond marks March.
  const moved = await addMilestone('MS-805', 'RA3', null, { deliverable_id: instrument.id, planned_date: '2027-03-15', forecast_date: '2027-04-30', status: 'at_risk' });
  const loose = await addMilestone('MS-806', 'RA3', null, { planned_date: '2027-02-01' });
  const programme = await addMilestone('MS-807', null, null, { planned_date: '2027-05-01' });

  await signIn(page, await createAccount('ganttviewer', { role: 'viewer_internal' }));
  await page.goto('/gantt?reform=RA3');
  await expect(page.getByRole('heading', { name: 'Gantt chart', level: 1 })).toBeVisible();
  await expect(page.locator('#reform')).toHaveValue('RA3');
  const chart = page.getByTestId('gantt');
  for (const id of [ws.id, instrument.id, moved.id, loose.id]) await expect(chart.locator(`tr[data-id="${id}"]`)).toHaveCount(1);
  // The milestone sits under its instrument, which sits under its workstream.
  const order = await chart.locator('tbody tr[data-id]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-id')));
  expect(order.indexOf(ws.id)).toBeLessThan(order.indexOf(instrument.id));
  expect(order.indexOf(instrument.id)).toBeLessThan(order.indexOf(moved.id));
  const row = chart.locator(`tr[data-id="${moved.id}"]`);
  await expect(row.getByRole('link', { name: moved.name })).toHaveAttribute('href', `/items/milestone/${moved.id}`);
  await expect(row.locator('path.planned')).toHaveCount(1);
  await expect(row.getByRole('img')).toHaveAttribute('aria-label', /Rating: \w+\..*Planned for/);
  // The rating is named in words, not left to the colour of the diamond.
  await expect(row.locator('.rag')).toHaveCount(1);
  // A milestone under no deliverable comes after its own heading.
  await expect(chart.getByRole('rowheader', { name: 'Not under a deliverable' })).toBeVisible();
  // Programme-wide milestones are never under a reform.
  await expect(chart.locator(`tr[data-id="${programme.id}"]`)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'How to read the chart' })).toBeVisible();

  await page.locator('#reform').selectOption('programme');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/\/gantt\?reform=programme$/);
  await expect(page.getByText('Programme-wide milestones belong to no reform, so they have a chart of their own.')).toBeVisible();
  await expect(page.getByTestId('gantt').locator(`tr[data-id="${programme.id}"]`)).toHaveCount(1);
  await expect(page.getByTestId('gantt').locator(`tr[data-id="${moved.id}"]`)).toHaveCount(0);

  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Diagramme de Gantt', level: 1 })).toBeVisible();
});

test('a counterpart charts only their own reforms (row-level security)', async ({ page }) => {
  const ws = await addWorkstream('WS-RA3-87', 'RA3');
  await signIn(page, await createAccount('ganttcp', { role: 'viewer_counterpart', scope: [{ reformId: 'RA1', canApprove: false }] }));
  await page.goto('/gantt?reform=RA3');
  // RA3 is not theirs, so it is not offered and its chart is not drawn: the page falls back to RA1.
  await expect(page.locator('#reform option[value="RA3"]')).toHaveCount(0);
  await expect(page.locator('#reform')).toHaveValue('RA1');
  await expect(page.locator(`tr[data-id="${ws.id}"]`)).toHaveCount(0);
});

test('a reform lead moves a milestone on the chart, sees what it affects, and sends it for approval; the plan changes once approved', async ({ page }) => {
  // Complete records, so the check passes on the dates alone.
  const complete = { owner_institution: 'MINAGRI', next_action: 'Hold the validation workshop.', last_confirmed_at: new Date().toISOString() };
  const ws = await addWorkstream('WS-RA3-88', 'RA3', { ...complete, start_date: '2026-07-01', due_date: '2027-06-30', progress_pct: 40 });
  const instrument = await addInstrument('DL-RA3-880', ws.id, { ...complete, start_date: '2026-07-01', due_date: '2027-06-30', acceptance_criteria: 'Signed by the minister.' });
  // The decision gate of the validation stage, which RA3 has not started.
  const gate = await addMilestone('MS-808', 'RA3', null, {
    ...complete,
    deliverable_id: instrument.id,
    planned_date: '2027-03-15',
    pathway_stage: 'validation',
    is_decision_gate: true,
    acceptance_criteria: 'The workshop endorses the text.',
  });
  const lead = await createAccount('ganttlead', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);
  await page.goto('/gantt?reform=RA3');
  const chart = page.getByTestId('gantt');
  const toggle = page.getByTestId('gantt-edit');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#gantt-edit-hint')).toBeVisible();

  // Dragging the diamond shows its new date, outlined over its old place; Undo puts it back.
  const shape = chart.locator(`tr[data-id="${gate.id}"] svg.row-chart`);
  // The mouse presses where the page shows the diamond, so it must be on screen first.
  await shape.locator('.shape .diamond').scrollIntoViewIfNeeded();
  const box = (await shape.locator('.shape .diamond').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(shape.locator('.proposed')).toHaveCount(1);
  const changes = page.getByTestId('gantt-changes');
  await expect(changes).toContainText('1 change not sent yet');
  await changes.getByRole('button', { name: 'Undo' }).click();
  await expect(shape.locator('.proposed')).toHaveCount(0);
  await expect(changes).toBeHidden();

  // With the keyboard: Enter opens a box to type the date.
  await shape.focus();
  await page.keyboard.press('Enter');
  const editor = page.getByTestId('gantt-editor');
  await expect(editor).toBeVisible();
  // A milestone has a planned date only.
  await expect(editor.getByLabel('Start date')).toBeHidden();
  await editor.getByLabel('Planned date').fill('2027-07-20');
  await editor.getByRole('button', { name: 'Apply' }).click();
  await expect(editor).toBeHidden();
  await expect(changes).toContainText('1 change not sent yet');

  // The review: what changed, and what it affects, in words.
  await page.getByTestId('gantt-review-open').click();
  const review = page.getByTestId('gantt-review');
  await expect(page.getByTestId('gantt-review-headline')).toHaveText('You changed 1 item. It affects 3 other items or stages.');
  await expect(review).toContainText(`${gate.id} now ends on`);
  await expect(review).toContainText(/is the decision gate of stage 5/);
  // The instrument and its workstream are offered to move with it, ticked.
  const extend = review.locator('input[data-extend]');
  await expect(extend).toHaveCount(2);
  for (const tick of await extend.all()) await expect(tick).toBeChecked();
  await review.getByLabel('Why are the dates changing?').fill('The validation workshop moved to July.');
  await chooseApprover(review);
  await page.getByTestId('gantt-send').click();
  await expect(page).toHaveURL(/\/gantt\?reform=RA3&sent=1/);
  await expect(page.getByTestId('gantt-sent')).toContainText('for approval');
  await expect(chart.locator(`tr[data-id="${gate.id}"]`).getByTestId('gantt-pending')).toBeVisible();

  // One update with three rows, waiting for approval; nothing has moved yet.
  type Row = { entity: string; id: string; fields: Record<string, unknown> };
  const [sent] = await query<{ submission_id: string; status: string; payload: { rows: Row[] } }>(
    'select s.submission_id, s.status, s.payload from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 order by s.created_at desc limit 1',
    [lead],
  );
  expect(sent!.status).toBe('proposed');
  const reason = 'The validation workshop moved to July.';
  expect(sent!.payload.rows.map((r) => [r.entity, r.id, r.fields])).toEqual([
    ['milestone', gate.id, { planned_date: '2027-07-20', date_change_reason: reason }],
    ['deliverable', instrument.id, { due_date: '2027-07-20', date_change_reason: reason }],
    ['workstream', ws.id, { due_date: '2027-07-20', date_change_reason: reason }],
  ]);
  const plan = () =>
    query<{ planned: string; due: string; ws_due: string }>(
      `select m.planned_date::text as planned, d.due_date::text as due, w.due_date::text as ws_due
         from milestones m, deliverables d, workstreams w where m.milestone_id = $1 and d.deliverable_id = $2 and w.workstream_id = $3`,
      [gate.id, instrument.id, ws.id],
    );
  expect((await plan())[0]).toEqual({ planned: '2027-03-15', due: '2027-06-30', ws_due: '2027-06-30' });
  await approveAsSecondAdmin(sent!.submission_id);
  expect((await plan())[0]).toEqual({ planned: '2027-07-20', due: '2027-07-20', ws_due: '2027-07-20' });

  // The changes kept on the device went with the send.
  await page.goto('/gantt?reform=RA3');
  await page.getByTestId('gantt-edit').click();
  await expect(page.getByTestId('gantt-changes')).toBeHidden();
});

test('the review asks for what the check needs, and it is filled in right there: nothing to open elsewhere (decision 209)', async ({ page }) => {
  // A record nobody has kept up: no next action, no institution named.
  const stale = await addMilestone('MS-809', 'RA3', null, { planned_date: '2027-02-15' });
  const lead = await createAccount('ganttlead2', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);
  await page.goto('/gantt?reform=RA3');
  await page.getByTestId('gantt-edit').click();
  const shape = page.getByTestId('gantt').locator(`tr[data-id="${stale.id}"] svg.row-chart`);
  await shape.focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.getByTestId('gantt-review-open').click();
  const review = page.getByTestId('gantt-review');
  await expect(page.getByTestId('gantt-review-headline')).toHaveText('You changed 1 item. It affects nothing else.');

  // Before anything is sent, the review says what the check will want, with a box for it.
  const needs = page.getByTestId('gantt-needs');
  await expect(needs).toContainText('Before you send');
  await expect(needs.getByLabel('Next action')).toBeVisible();
  await review.getByLabel('Why are the dates changing?').fill('Moved a week.');
  await chooseApprover(review);

  // Sent without filling it in: refused, nothing waits for approval, and the boxes stay here.
  await page.getByTestId('gantt-send').click();
  await expect(page.getByTestId('gantt-review-error')).toContainText('Fill in what it asks for under Before you send');
  // The first box to fill in takes the focus.
  await expect(needs.locator('[data-fix-field]').first()).toBeFocused();
  const latest = () =>
    query<{ status: string; fields: Record<string, unknown> }>(
      `select s.status, s.payload -> 'rows' -> 0 -> 'fields' as fields
         from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 order by s.created_at desc limit 1`,
      [lead],
    );
  expect((await latest())[0]!.status).toBe('rejected_by_gate');

  // One detail filled in, the other not: refused again, and the answer stays in its box, to go
  // with the next send, though the check no longer asks for it.
  await needs.getByLabel('Next action').fill('Hold the validation workshop.');
  await page.getByTestId('gantt-send').click();
  await expect(page.getByTestId('gantt-review-error')).toBeVisible();
  await expect(needs.getByLabel('Next action')).toHaveValue('Hold the validation workshop.');

  // Filled in on the review, and sent with the dates.
  await needs.getByLabel('Institutional owner').fill('MINAGRI');
  await page.getByTestId('gantt-send').click();
  await expect(page.getByTestId('gantt-sent')).toBeVisible();
  const [sent] = await latest();
  expect(sent!.status).toBe('proposed');
  expect(sent!.fields).toMatchObject({ planned_date: '2027-02-22', next_action: 'Hold the validation workshop.', owner_institution: 'MINAGRI' });
});

test('a delayed item with no blocker: the review asks what is blocking it, and the answer goes with the new dates', async ({ page }) => {
  const late = await addMilestone('MS-893', 'RA3', null, {
    planned_date: '2027-03-15',
    status: 'delayed',
    owner_institution: 'MINAGRI',
    next_action: 'Hold the validation workshop.',
    last_confirmed_at: new Date().toISOString(),
  });
  const lead = await createAccount('ganttlead6', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: false }] });
  await signIn(page, lead);
  await page.goto('/gantt?reform=RA3');
  await page.getByTestId('gantt-edit').click();
  await page.getByTestId('gantt').locator(`tr[data-id="${late.id}"] svg.row-chart`).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await page.getByTestId('gantt-review-open').click();
  const review = page.getByTestId('gantt-review');
  const needs = page.getByTestId('gantt-needs');
  await needs.getByLabel('What is blocking or delaying it').fill('The ministry has not yet named its focal point.');
  await review.getByLabel('Why are the dates changing?').fill('Waiting for the ministry.');
  await chooseApprover(review);
  await page.getByTestId('gantt-send').click();
  await expect(page.getByTestId('gantt-sent')).toBeVisible();
  const [sent] = await query<{ status: string; fields: Record<string, unknown> }>(
    `select s.status, s.payload -> 'rows' -> 0 -> 'fields' as fields
       from submissions s join app_users u on u.user_id = s.submitted_by where u.email = $1 order by s.created_at desc limit 1`,
    [lead],
  );
  expect(sent).toMatchObject({ status: 'proposed', fields: { planned_date: '2027-03-22', blocker: 'The ministry has not yet named its focal point.' } });
});

test('a viewer reads the chart by weeks, months or quarters, and cannot change it', async ({ page }) => {
  const ws = await addWorkstream('WS-RA3-87', 'RA3');
  await signIn(page, await createAccount('ganttzoom', { role: 'viewer_internal' }));
  await page.goto('/gantt?reform=RA3');
  await expect(page.getByTestId('gantt-edit')).toHaveCount(0);
  const width = async () => Number(await page.locator('thead svg').getAttribute('width'));
  const months = await width();
  const zoom = page.getByTestId('gantt-zoom');
  await expect(zoom.getByRole('link', { name: 'Months' })).toHaveAttribute('aria-current', 'page');
  await zoom.getByRole('link', { name: 'Weeks' }).click();
  await expect(page).toHaveURL(/zoom=weeks/);
  expect(await width()).toBeGreaterThan(months);
  await zoom.getByRole('link', { name: 'Quarters' }).click();
  await expect(page).toHaveURL(/zoom=quarters/);
  expect(await width()).toBeLessThan(months);

  // The server refuses a change from someone who may not make one, whatever the page shows.
  const response = await page.request.post('/api/gantt', {
    data: { action: 'review', chart: 'RA3', edits: [{ kind: 'workstream', id: ws.id, start: '2026-08-01', end: '2027-06-30', version: 'x' }] },
  });
  expect(response.status()).toBe(422);
  expect(((await response.json()) as { message: string }).message).toContain('You cannot change dates on this chart');
});
