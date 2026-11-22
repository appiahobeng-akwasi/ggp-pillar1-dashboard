// Reform instruments and institutional owners (Revised Scope of Work; decisions 142 to 144): the
// instruments section on Pathway, the all-reforms view that links to each reform's own view, the
// instrument's own page, an institution and a kind of instrument proposed and approved, and the
// institution on the Programme Director's list.
// Records of this file's own: workstreams WS-RA2-80, WS-RA3-80 and WS-RA3-81, instruments
// DL-RA2-800, DL-RA3-800 and DL-RA3-801, milestones MS-750 to MS-774.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { addInstrument, addMilestone, addWorkstream, chooseApprover, createAccount, createPerson, query, removeTestRecords, signIn } from './helpers';

test.afterEach(removeTestRecords);

// Today in Kinshasa (UTC+1), plus n days.
const inDays = (n: number) => new Date(Date.now() + 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);
const longDate = (iso: string, locale = 'en-GB') => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

/**
 * Two workstreams in RA3. The first names an institution and holds two instruments: one with no
 * institution or kind of its own and three milestones (one stage done, one under way, one
 * planned), and one with its own institution and kind and no milestone. The second workstream
 * names no institution and holds no instrument.
 */
async function addStructure(updater: string | null = null, institution = 'Test fisheries service') {
  const first = await addWorkstream('WS-RA3-80', 'RA3', { owner_institution: institution });
  const empty = await addWorkstream('WS-RA3-81', 'RA3');
  const instrument = await addInstrument('DL-RA3-800', first.id);
  const typed = await addInstrument('DL-RA3-801', first.id, { owner_institution: 'Test standards bureau', instrument_type: 'decree' });
  const nextDate = inDays(20);
  const fresh = { last_confirmed_at: new Date().toISOString(), owner_text: null };
  const done = await addMilestone('MS-750', 'RA3', null, { ...fresh, deliverable_id: instrument.id, pathway_stage: 'reform_agreed', status: 'complete', planned_date: '2026-08-31', actual_date: '2026-08-31' });
  const next = await addMilestone('MS-751', 'RA3', updater, { ...fresh, deliverable_id: instrument.id, pathway_stage: 'technical_design', status: 'on_track', planned_date: nextDate });
  const planned = await addMilestone('MS-752', 'RA3', null, { ...fresh, deliverable_id: instrument.id, pathway_stage: 'validation', status: 'not_started', planned_date: inDays(90) });
  return { first, empty, instrument, typed, done, next, planned, nextDate };
}

async function signedIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, email);
  return page;
}

test('Pathway lists each reform\'s instruments by workstream: institution, kind, stage and next milestone, in English and French', async ({ page }) => {
  const updater = await createPerson('insupdater');
  const s = await addStructure(updater.email);
  await signIn(page, await createAccount('insviewer', { role: 'viewer_internal' }));
  await page.goto('/pathway?reform=RA3');
  const section = page.locator('[data-reform="RA3"] details[data-fold="ra3-instruments"]');
  await expect(section.getByRole('heading', { name: 'Reform instruments' })).toBeVisible();
  const table = section.getByTestId('instruments');
  await expect(table.locator('thead th')).toHaveText(['Instrument', 'Institutional owner', 'Stage', 'Milestones complete', 'Next milestone']);

  // One group per workstream of the reform, each named, whatever else the reform holds.
  const workstreams = await query<{ workstream_id: string; name: string }>("select workstream_id, name from workstreams where reform_id = 'RA3' and archived_at is null order by workstream_id");
  await expect(table.locator('tbody[data-workstream]')).toHaveCount(workstreams.length);
  for (const ws of workstreams) await expect(table.locator(`tbody[data-workstream="${ws.workstream_id}"] .ins-group`)).toContainText(ws.name);

  // The workstream with its institution, and its two instruments.
  const group = table.locator(`tbody[data-workstream="${s.first.id}"]`);
  await expect(group.locator('.ins-group').getByRole('link', { name: s.first.name })).toHaveAttribute('href', `/items/workstream/${s.first.id}`);
  await expect(group.locator('.ins-group')).toContainText('Test fisheries service');
  await expect(group.locator('tr[data-instrument]')).toHaveCount(2);

  // An instrument with no institution or kind of its own: the workstream's institution, "not set"
  // for the kind, and its stage from its three milestones.
  const row = table.locator(`tr[data-instrument="${s.instrument.id}"]`);
  await expect(row.locator('.ins-name').getByRole('link', { name: s.instrument.name })).toHaveAttribute('href', `/items/deliverable/${s.instrument.id}`);
  await expect(row.locator('.ins-name .ins-sub')).toHaveText('Type not set');
  await expect(row.locator('.ins-inst')).toContainText('Test fisheries service');
  const marks = row.locator('.it-marks');
  await expect(marks).toHaveAttribute('role', 'img');
  await expect(marks).toHaveAttribute('aria-label', 'Reform agreed: Done. Technical design: Under way. Validation: Planned. Other stages: no milestone');
  await expect(marks.locator('i')).toHaveCount(8);
  expect(await marks.locator('i').evaluateAll((all) => all.map((i) => i.className))).toEqual(['', 'is-done', 'is-current', '', 'is-planned', '', '', '']);
  await expect(row.locator('.it-now')).toHaveText('Technical design, under way (3 of 8)');
  await expect(row.locator('.it-now')).toHaveAttribute('data-stage', 'technical_design');
  await expect(row.locator('.ins-ms')).toContainText('1 of 3');
  await expect(row.locator('.ins-next').getByRole('link', { name: s.next.name })).toHaveAttribute('href', `/items/milestone/${s.next.id}`);
  await expect(row.locator('.ins-next .ins-sub')).toHaveText(longDate(s.nextDate));

  // The four states are told apart by shape, not by colour alone: a filled disc, a ring with a
  // dot, a hollow ring and a short dash.
  const shapes = await marks.locator('i').evaluateAll((all) =>
    all.slice(0, 5).map((i) => {
      const c = getComputedStyle(i);
      return { height: c.height, border: c.borderTopWidth, filled: c.backgroundColor !== 'rgba(0, 0, 0, 0)', dot: c.backgroundImage.includes('radial-gradient') };
    }),
  );
  expect(shapes[1]).toMatchObject({ border: '0px', filled: true, dot: false }); // done
  expect(shapes[2]).toMatchObject({ border: '2px', dot: true }); // under way
  expect(shapes[4]).toMatchObject({ border: '2px', filled: false, dot: false }); // planned
  expect(shapes[0]).toMatchObject({ height: '2px', border: '0px' }); // no milestone
  expect(Number.parseFloat(shapes[1]!.height)).toBeGreaterThan(8);
  await expect(section.getByTestId('instrument-key')).toHaveText(/Key\s*Done\s*Under way\s*Planned\s*No milestone/);

  // An instrument with its own institution and kind, and no milestone yet.
  const typed = table.locator(`tr[data-instrument="${s.typed.id}"]`);
  await expect(typed.locator('.ins-name .ins-sub')).toHaveText('Decree');
  await expect(typed.locator('.ins-inst')).toContainText('Test standards bureau');
  await expect(typed.locator('.it-marks')).toHaveAttribute('aria-label', 'No stage has a milestone yet');
  await expect(typed.locator('.it-now')).toHaveText('Not started');
  await expect(typed.locator('.ins-ms')).toContainText('None yet');
  await expect(typed.locator('.ins-next')).toContainText('None planned');

  // A workstream with no instrument still shows, and says so.
  const empty = table.locator(`tbody[data-workstream="${s.empty.id}"]`);
  await expect(empty.locator('.ins-group')).toContainText(s.empty.name);
  await expect(empty.locator('.ins-group')).toContainText('Institution not set');
  await expect(empty.locator('.ins-empty')).toHaveText('No instrument is recorded for this workstream yet.');

  // In the activities and milestones table the owner is the institution; the named person sits under it.
  const owner = page.locator(`[data-reform="RA3"] tr[data-item="${s.next.id}"] [data-owner]`);
  await expect(owner).toContainText('Test fisheries service');
  await expect(owner.locator('.dt-person')).toHaveText(updater.name);
  await expect(page.locator(`[data-reform="RA3"] tr[data-item="${s.planned.id}"] [data-owner]`)).toHaveText('Test fisheries service');

  // In French.
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(section.getByRole('heading', { name: 'Instruments de réforme' })).toBeVisible();
  await expect(table.locator('thead th')).toHaveText(['Instrument', 'Institution responsable', 'Étape', 'Jalons terminés', 'Prochain jalon']);
  await expect(row.locator('.ins-name .ins-sub')).toHaveText('Type non renseigné');
  await expect(row.locator('.it-now')).toHaveText('Conception technique, en cours (3 sur 8)');
  await expect(row.locator('.it-marks')).toHaveAttribute('aria-label', /^Réforme convenue : Terminée\. Conception technique : En cours\. Validation : Prévue\. Autres étapes : aucun jalon$/);
  await expect(row.locator('.ins-ms')).toContainText('1 sur 3');
  await expect(typed.locator('.ins-name .ins-sub')).toHaveText('Décret');
  await expect(typed.locator('.it-now')).toHaveText('Non démarré');
  await expect(empty.locator('.ins-group')).toContainText('Institution non renseignée');
  await expect(empty.locator('.ins-empty')).toHaveText("Aucun instrument n'est encore enregistré pour cet axe de travail.");
});

test('all reforms together show each reform\'s first rows and link to its own view; the rest is not sent (decision 144)', async ({ page, browser }) => {
  // Nine milestones of this test's own in RA2: seven delayed (the first long overdue), two far ahead.
  const ws = await addWorkstream('WS-RA2-80', 'RA2', { owner_institution: 'Test insurer' });
  const instrument = await addInstrument('DL-RA2-800', ws.id);
  const overdue = await addMilestone('MS-755', 'RA2', null, { deliverable_id: instrument.id, status: 'delayed', planned_date: '2026-08-01' });
  for (let i = 1; i < 7; i += 1) await addMilestone(`MS-${755 + i}`, 'RA2', null, { deliverable_id: instrument.id, status: 'delayed', planned_date: inDays(10 + i) });
  await addMilestone('MS-762', 'RA2', null, { status: 'not_started', planned_date: '2031-11-01' });
  const last = await addMilestone('MS-763', 'RA2', null, { status: 'not_started', planned_date: '2031-12-01' });
  const [all] = await query<{ n: number }>("select count(*)::int as n from v_delivery_flags where reform_id = 'RA2' and object_type in ('activity', 'milestone')");
  const [delayed] = await query<{ n: number }>("select count(*)::int as n from v_delivery_flags where reform_id = 'RA2' and object_type in ('activity', 'milestone') and status = 'delayed'");
  expect(all!.n).toBeGreaterThan(6);
  expect(delayed!.n).toBeGreaterThan(6);

  const email = await createAccount('insdrill', { role: 'viewer_internal' });
  await signIn(page, email);
  const response = await page.goto('/pathway');
  const html = await response!.text();
  // Every reform has its stages, its instruments and its first activities and milestones.
  await expect(page.locator('section.reform[data-reform]')).toHaveCount(3);
  await expect(page.getByTestId('instruments')).toHaveCount(3);
  const ra2 = page.locator('[data-reform="RA2"]');
  await expect(ra2.locator('details[data-fold="ra2-stages"] .stepper [data-stage]')).toHaveCount(8);
  await expect(ra2.locator(`tr[data-instrument="${instrument.id}"] .ins-inst`)).toContainText('Test insurer');
  const rows = ra2.locator('details[data-fold="ra2-delivery"] tr[data-item]');
  await expect(rows).toHaveCount(5);
  // The most overdue open item leads; its owner is the workstream's institution.
  await expect(rows.first()).toHaveAttribute('data-item', overdue.id);
  await expect(rows.first().locator('[data-owner]')).toHaveText('Test insurer');
  // The workstream and deliverable tree is on the reform's own view, not here.
  await expect(page.locator('details.level')).toHaveCount(0);
  await expect(page.locator('details.dt-more')).toHaveCount(0);
  // The rows that are not shown are not in the page at all.
  expect(html).not.toContain(last.name);
  expect(html).not.toContain(last.id);
  await expect(page.locator(`[data-item="${last.id}"]`)).toHaveCount(0);

  // A link, reached and followed with the keyboard, opens the reform's own view with everything.
  const link = ra2.getByTestId('see-all').getByRole('link');
  await expect(link).toHaveText(`See all ${all!.n} items`);
  await expect(link).toHaveAttribute('href', '/pathway?reform=RA2');
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/pathway\?reform=RA2$/);
  await expect(page.locator('section.reform[data-reform]')).toHaveCount(1);
  await expect(page.getByTestId('see-all')).toHaveCount(0);
  await expect(page.locator(`tr[data-item="${last.id}"]`)).toHaveCount(1);
  await expect(page.locator('[data-reform="RA2"] tr[data-item]')).toHaveCount(all!.n);
  await expect(page.locator(`details.level:has(> summary a[href="/items/workstream/${ws.id}"])`)).toHaveCount(1);
  await expect(page.locator('[data-reform="RA2"]').getByTestId('instruments')).toHaveCount(1);

  // The link keeps the filters in use.
  await page.goto('/pathway?status=delayed');
  const filtered = page.locator('[data-reform="RA2"]');
  await expect(filtered.locator('tr[data-item]')).toHaveCount(5);
  await expect(filtered.getByTestId('see-all').getByRole('link')).toHaveText(`See all ${delayed!.n} items`);
  await expect(filtered.getByTestId('see-all').getByRole('link')).toHaveAttribute('href', '/pathway?status=delayed&reform=RA2');
  // Under a filter the instruments shown are those with something that matches.
  await expect(filtered.locator(`tr[data-instrument="${instrument.id}"]`)).toHaveCount(1);

  // Without JavaScript the link works the same.
  const cookies = await page.context().cookies();
  const plain = await browser.newContext({ javaScriptEnabled: false });
  await plain.addCookies(cookies);
  const noJs = await plain.newPage();
  await noJs.goto('/pathway');
  await noJs.locator('[data-reform="RA2"]').getByTestId('see-all').getByRole('link').click();
  await expect(noJs).toHaveURL(/\/pathway\?reform=RA2$/);
  await expect(noJs.locator(`tr[data-item="${last.id}"]`)).toHaveCount(1);
  await plain.close();
});

test('an instrument\'s own page: the institution first, the kind, the eight stages and the next milestone', async ({ page }) => {
  const s = await addStructure();
  const loose = await addMilestone('MS-753', 'RA3', null, { owner_text: 'MINAGRI', planned_date: inDays(30) });
  const underTyped = await addMilestone('MS-754', 'RA3', null, { deliverable_id: s.typed.id, planned_date: inDays(30) });
  await signIn(page, await createAccount('inspage', { role: 'viewer_internal' }));
  await page.goto(`/items/deliverable/${s.instrument.id}`);

  // The institution comes before every other fact, and says where it is taken from.
  const institution = page.getByTestId('institution');
  await expect(institution).toContainText('Institutional owner');
  await expect(institution.locator('.institution-name')).toHaveText('Test fisheries service');
  await expect(institution.getByTestId('institution-from').getByRole('link')).toHaveText(`From its workstream (${s.first.id})`);
  await expect(institution.getByTestId('institution-from').getByRole('link')).toHaveAttribute('href', `/items/workstream/${s.first.id}`);
  const person = page.getByTestId('updater');
  await expect(person.locator('dt')).toHaveText('Person who updates this');
  await expect(person.locator('dd')).toHaveText('No person named');
  expect((await institution.boundingBox())!.y).toBeLessThan((await person.boundingBox())!.y);
  await expect(page.getByTestId('instrument-type').locator('dd')).toHaveText('Not set');

  // The eight stages, each named with its state in words, and the stage reached.
  const track = page.getByTestId('instrument-track');
  await expect(track.getByRole('heading', { name: 'Where it is in the reform process' })).toBeVisible();
  await expect(track.getByTestId('instrument-stage')).toHaveText('Technical design, under way (3 of 8)');
  const stages = track.locator('ol.it-list > li');
  await expect(stages).toHaveCount(8);
  expect(await stages.evaluateAll((all) => all.map((li) => li.getAttribute('data-state')))).toEqual(['none', 'done', 'current', 'none', 'planned', 'none', 'none', 'none']);
  await expect(stages.nth(1)).toHaveText(/Reform agreed\s*Done/);
  await expect(stages.nth(2)).toHaveText(/Technical design\s*Under way/);
  await expect(stages.nth(2)).toHaveAttribute('aria-current', 'step');
  await expect(stages.nth(4)).toHaveText(/Validation\s*Planned/);
  await expect(stages.nth(0)).toHaveText(/Problem identified\s*No milestone/);
  await expect(track.getByTestId('instrument-milestones')).toContainText('1 of 3');
  const next = track.getByTestId('instrument-next');
  await expect(next.getByRole('link', { name: s.next.name })).toHaveAttribute('href', `/items/milestone/${s.next.id}`);
  await expect(next).toContainText(longDate(s.nextDate));

  // An instrument with its own institution and kind says so, with nothing inherited.
  await page.goto(`/items/deliverable/${s.typed.id}`);
  await expect(page.getByTestId('institution').locator('.institution-name')).toHaveText('Test standards bureau');
  await expect(page.getByTestId('institution-from')).toHaveCount(0);
  await expect(page.getByTestId('instrument-type').locator('dd')).toHaveText('Decree');
  // Its one milestone names no stage, so no stage is reached; that milestone is still what comes next.
  await expect(page.getByTestId('instrument-track').getByTestId('instrument-stage')).toHaveText('Not started');
  await expect(page.getByTestId('instrument-track').getByTestId('instrument-milestones')).toContainText('0 of 1');
  await expect(page.getByTestId('instrument-track').getByTestId('instrument-next').getByRole('link')).toHaveText(underTyped.name);

  // A milestone takes its instrument's institution, or the workstream's above that; one under no
  // instrument has none, and its older owner text is not shown as an institution.
  await page.goto(`/items/milestone/${underTyped.id}`);
  await expect(page.getByTestId('institution').locator('.institution-name')).toHaveText('Test standards bureau');
  await expect(page.getByTestId('institution-from').getByRole('link')).toHaveText(`From its instrument (${s.typed.id})`);
  await expect(page.getByTestId('instrument-track')).toHaveCount(0);
  await expect(page.getByTestId('instrument-type')).toHaveCount(0);
  await page.goto(`/items/milestone/${s.planned.id}`);
  await expect(page.getByTestId('institution').locator('.institution-name')).toHaveText('Test fisheries service');
  await expect(page.getByTestId('institution-from')).toHaveText('From its workstream');
  await page.goto(`/items/milestone/${loose.id}`);
  await expect(page.getByTestId('institution')).toContainText('No institution recorded');
  await expect(page.getByTestId('institution')).not.toContainText('MINAGRI');

  // In French.
  await page.goto(`/items/deliverable/${s.instrument.id}`);
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByTestId('institution')).toContainText('Institution responsable');
  await expect(page.getByTestId('institution-from')).toHaveText(`Reprise de son axe de travail (${s.first.id})`);
  await expect(page.getByTestId('updater')).toHaveText(/Personne chargée des mises à jour\s*Aucune personne désignée/);
  await expect(page.getByTestId('instrument-type')).toHaveText(/Type d'instrument\s*Non renseigné/);
  await expect(page.getByTestId('instrument-track').getByTestId('instrument-stage')).toHaveText('Conception technique, en cours (3 sur 8)');
  await expect(page.getByTestId('instrument-track').locator('ol.it-list > li').nth(1)).toHaveText(/Réforme convenue\s*Terminée/);
});

test('a contributor proposes an institution and a kind of instrument; someone else approves; the pages then show them', async ({ browser }) => {
  const contributor = await createAccount('inscontrib', { role: 'contributor', scope: [{ reformId: 'RA3', canApprove: false }] });
  const lead = await createAccount('inslead', { role: 'reform_lead', scope: [{ reformId: 'RA3', canApprove: true }] });
  const ws = await addWorkstream('WS-RA3-80', 'RA3', { owner_institution: 'Test fisheries service' });
  // An instrument that is in order (a named person, a next action, acceptance criteria), so the
  // update is judged on the two new fields.
  const [person] = await query<{ person_id: string }>('select person_id from people where email = $1', [contributor]);
  const instrument = await addInstrument('DL-RA3-800', ws.id, {
    owner_person_id: person!.person_id,
    description: 'A test instrument for the browser tests',
    next_action: 'Agree the scope with the ministry',
    evidence_confidence: 'medium',
    acceptance_criteria: 'Scope agreed and validated by the ministry',
  });

  const page = await signedIn(browser, contributor);
  await page.goto(`/items/deliverable/${instrument.id}`);
  await expect(page.getByTestId('institution').locator('.institution-name')).toHaveText('Test fisheries service');
  // A contributor proposes the institution and the kind; naming the person stays with leads and admins.
  await expect(page.getByLabel('Person who updates this')).toHaveCount(0);
  await expect(page.getByLabel('Institutional owner')).toHaveValue('');
  await expect(page.getByLabel('Type of instrument')).toHaveValue('');
  await expect(page.getByLabel('Type of instrument').locator('option')).toHaveCount(13);

  // The gate checks the new field like any other text: code is refused, next to the field.
  await page.getByLabel('Institutional owner').fill('<b>Ministry</b>');
  await chooseApprover(page, lead);
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.locator('#card-status')).toContainText('Not sent yet');
  await expect(page.locator('[data-hint-for="owner_institution"]')).toContainText('is too long or contains code');
  await expect(page.locator('[data-chip-for="owner_institution"]')).toHaveAttribute('data-state', 'error');

  await page.getByLabel('Institutional owner').fill('  Test ministry of fisheries  ');
  await page.getByLabel('Type of instrument').selectOption({ label: 'Ministerial order' });
  await chooseApprover(page, lead);
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByTestId('sent')).toBeVisible();
  // Nothing has changed yet: the update waits for someone else.
  const stored = () => query<{ owner_institution: string | null; instrument_type: string | null }>('select owner_institution, instrument_type from deliverables where deliverable_id = $1', [instrument.id]);
  expect((await stored())[0]).toEqual({ owner_institution: null, instrument_type: null });
  await page.goto(`/items/deliverable/${instrument.id}`);
  await expect(page.getByTestId('instrument-type').locator('dd')).toHaveText('Not set');
  const [submission] = await query<{ id: string; status: string }>(
    `select s.submission_id::text as id, s.status from submissions s join app_users u on u.user_id = s.submitted_by
      where u.email = $1 and s.payload -> 'rows' @> jsonb_build_array(jsonb_build_object('entity', 'deliverable', 'id', $2::text))
      order by s.created_at desc limit 1`,
    [contributor, instrument.id],
  );
  expect(submission!.status).toBe('proposed');
  // The contributor cannot approve their own update.
  await page.goto(`/approvals/${submission!.id}`);
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  // The reform lead reads the two changes in plain words and approves.
  const leadPage = await signedIn(browser, lead);
  await leadPage.goto(`/approvals/${submission!.id}`);
  const institution = leadPage.locator('.diff tr[data-field="owner_institution"]');
  await expect(institution.locator('th')).toHaveText('Institutional owner');
  await expect(institution.locator('.proposed')).toHaveText('Test ministry of fisheries');
  const kind = leadPage.locator('.diff tr[data-field="instrument_type"]');
  await expect(kind.locator('th')).toHaveText('Type of instrument');
  await expect(kind.locator('.proposed')).toHaveText('Ministerial order');
  await leadPage.getByRole('button', { name: 'Approve' }).click();
  await expect(leadPage.getByTestId('done')).toContainText('Approved and applied');
  expect((await stored())[0]).toEqual({ owner_institution: 'Test ministry of fisheries', instrument_type: 'ministerial_order' });

  // The instrument's page and Pathway now show them.
  await page.goto(`/items/deliverable/${instrument.id}`);
  await expect(page.getByTestId('institution').locator('.institution-name')).toHaveText('Test ministry of fisheries');
  await expect(page.getByTestId('institution-from')).toHaveCount(0);
  await expect(page.getByTestId('instrument-type').locator('dd')).toHaveText('Ministerial order');
  await expect(page.getByLabel('Institutional owner')).toHaveValue('Test ministry of fisheries');
  await expect(page.getByLabel('Type of instrument')).toHaveValue('ministerial_order');
  await page.goto('/pathway?reform=RA3');
  const row = page.locator(`tr[data-instrument="${instrument.id}"]`);
  await expect(row.locator('.ins-inst')).toContainText('Test ministry of fisheries');
  await expect(row.locator('.ins-name .ins-sub')).toHaveText('Ministerial order');
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(row.locator('.ins-name .ins-sub')).toHaveText('Arrêté ministériel');
  await page.context().close();
  await leadPage.context().close();
});

test("the Programme Director's list shows the institution; the named person where there is none; else no owner", async ({ page }) => {
  const named = await createPerson('insdirector');
  const ws = await addWorkstream('WS-RA3-80', 'RA3', { owner_institution: 'Test fisheries service' });
  const instrument = await addInstrument('DL-RA3-800', ws.id);
  // Under an instrument (the workstream's institution), with a named person and an older owner text.
  const withInstitution = await addMilestone('MS-770', 'RA3', named.email, { deliverable_id: instrument.id, planned_date: '2026-08-01', owner_text: 'MINAGRI / TBI' });
  // Under no instrument: one with a named person, one with only the owner as the source recorded it.
  const withPerson = await addMilestone('MS-771', 'RA3', named.email, { planned_date: '2026-08-02' });
  const withNeither = await addMilestone('MS-772', 'RA3', null, { planned_date: '2026-08-03', owner_text: 'MINAGRI / TBI' });
  // The escalations go with the milestones when the test ends. Level 4, so they lead the list.
  await query("insert into escalations (object_type, object_id, level, reason) select 'milestone', id, 4, 'overdue_14' from unnest($1::text[]) as id", [[withInstitution.id, withPerson.id, withNeither.id]]);
  await signIn(page, await createAccount('insexec', { role: 'viewer_internal' }));
  await page.goto('/executive?reform=RA3');
  const list = page.getByTestId('escalations');
  await expect(list.getByRole('heading', { name: "Programme Director's list" })).toBeVisible();
  const owner = (id: string) => list.locator(`[data-escalation="${id}"] .esc-owner`);
  await expect(owner(withInstitution.id)).toHaveText('Test fisheries service');
  await expect(owner(withPerson.id)).toHaveText(named.name);
  await expect(owner(withNeither.id)).toContainText('No owner');
  await expect(owner(withNeither.id).locator('.esc-recorded')).toHaveText('Recorded as: MINAGRI / TBI');
  await expect(list.locator(`[data-escalation="${withInstitution.id}"] .esc-recorded, [data-escalation="${withPerson.id}"] .esc-recorded`)).toHaveCount(0);
});

test('on a phone: the instruments, the all-reforms view and an instrument\'s page have no sideways scroll', async ({ browser }) => {
  const LONG = 'Test ministry of fisheries / relevant public institutions to confirm';
  const s = await addStructure(null, LONG);
  const email = await createAccount('insphone', { role: 'viewer_internal' });
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await signIn(page, email);
  for (const path of ['/pathway?reform=RA3', '/pathway', `/items/deliverable/${s.instrument.id}`, `/items/milestone/${s.next.id}`]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(375);
  }
  // A long institution name does not squeeze the date beside it: the date stays on one line.
  await page.goto('/pathway?reform=RA3');
  await page.locator(`details.level:has(> summary a[href="/items/deliverable/${s.instrument.id}"]) > summary .group-id`).click();
  await expect(page.locator(`[data-reform="RA3"] tr[data-item="${s.next.id}"] [data-owner]`)).toHaveText(LONG);
  const due = page.locator(`[data-reform="RA3"] tr[data-item="${s.next.id}"] .dt-due a`);
  await expect(due).toBeVisible();
  expect((await due.boundingBox())!.height).toBeLessThan(30);
  // On a phone the header row is not shown, so each value carries its column's name.
  const row = page.locator(`tr[data-instrument="${s.instrument.id}"]`);
  await expect(row.locator('.ins-inst .ins-ph')).toBeVisible();
  await expect(row.locator('.ins-inst')).toHaveText(new RegExp(`Institutional owner\\s*${LONG}`));
  await expect(row.locator('.ins-ms')).toHaveText(/Milestones complete\s*1 of 3/);
  // The instrument's stages run down the page, one to a line.
  await page.goto(`/items/deliverable/${s.instrument.id}`);
  const stages = page.getByTestId('instrument-track').locator('ol.it-list > li');
  const first = await stages.nth(0).boundingBox();
  const second = await stages.nth(1).boundingBox();
  expect(second!.y).toBeGreaterThan(first!.y + first!.height - 1);
  await context.close();
});
