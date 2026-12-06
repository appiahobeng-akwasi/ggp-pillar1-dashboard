// Current home, institution suggestions, queued evidence and Gantt review workflows.
// Uses only the guide's example accounts and records.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { go, open, scrollTo, shot, X, LANG } from '../lib';

export default async function refresh(): Promise<void> {
  const { page, ctx } = await open('contributor', { width: 1440, height: 1000 });
  await go(page, '/home');
  // A previous stage may have changed the account preference; it takes precedence over cookies.
  if (await page.locator('html').getAttribute('lang') !== LANG) {
    await page.locator('header form button').filter({ hasText: LANG === 'fr' ? /^FR$/ : /^EN$/ }).first().click();
  }
  await shot(page, '09-home', [
    { n: 1, on: '[data-testid="home-hero"]', at: 'tl' },
    { n: 2, on: '[data-testid="home-search"]', at: 'l' },
    { n: 3, on: '[data-testid="home-popular"]', at: 'tl' },
  ]);
  await scrollTo(page, '[data-testid="home-services"]', 90);
  await shot(page, '09-home-more', [
    { n: 1, on: '[data-testid="home-services"]', at: 'tl' },
    { n: 2, on: '[data-testid="home-featured"]', at: 'tl' },
  ]);
  await go(page, '/items/milestone/MS-002');
  await page.locator('#f-owner_institution').fill('BCC');
  await scrollTo(page, '#f-owner_institution', 280);
  await shot(page, '12a-institution-suggestions', [
    { n: 1, on: '#f-owner_institution', at: 'l' },
  ]);
  await page.setViewportSize({ width: 1280, height: 1280 });
  await page.locator('#evidence-file').setInputFiles({ name: 'training-review-minute.png', mimeType: 'image/png', buffer: readFileSync(fileURLToPath(new URL('../fixtures/training-evidence.png', import.meta.url))) });
  await page.locator('#pending-uploads [data-upload-id]').first().waitFor();
  await page.locator('input[name^="evidence_title_"]').fill(X({ en: 'Training example - BCC review minute', fr: 'Exemple de formation - compte rendu BCC' }));
  await page.locator('input[name^="evidence_date_"]').fill('2026-12-05');
  await scrollTo(page, '#pending-uploads', 260);
  await shot(page, '14a-queued-evidence', [
    { n: 1, on: '#pending-uploads', at: 'tl' },
    { n: 2, on: '[data-attach-label]', at: 'r' },
  ]);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await go(page, '/gantt?reform=RA1');
  await shot(page, '46-gantt', [
    { n: 1, on: '[data-testid="gantt-filter"]', at: 'tl' },
    { n: 2, on: '[data-testid="gantt-zoom"]', at: 'tl' },
    { n: 3, on: '[data-testid="gantt-edit"]', at: 'r' },
  ]);
  await page.getByTestId('gantt-edit').click();
  const shape = page.getByTestId('gantt').locator('tr[data-id="MS-003"] svg.row-chart');
  await shape.focus();
  await page.keyboard.press('Enter');
  await page.getByTestId('gantt-editor').waitFor();
  await page.locator('#gantt-editor-end').fill('2027-02-07');
  await shot(page, '47-gantt-dates', [
    { n: 1, on: '#gantt-editor-end', at: 'l' },
    { n: 2, on: '[data-editor-apply]', at: 'r' },
  ]);
  await page.locator('[data-editor-apply]').click();
  await page.getByTestId('gantt-review-open').click();
  await page.waitForFunction(() => (document.querySelector('#gantt-review [data-review-fields]') as HTMLElement | null)?.hidden === false);
  const review = page.getByTestId('gantt-review');
  await page.setViewportSize({ width: 1440, height: 1300 });
  await shot(page, '48-gantt-review', [
    { n: 1, on: '[data-testid="gantt-review-headline"]', at: 'l' },
    { n: 2, on: '[data-testid="gantt-needs"]', at: 'tl' },
    { n: 3, on: '#gantt-reason', at: 'l' },
    { n: 4, on: '#gantt-approver', at: 'l' },
  ], { clip: '#gantt-review', clipPad: 20 });
  const answers: Record<string, string> = {
    next_action: X({ en: 'Convene the BCC validation workshop by 12 February.', fr: 'Organiser l’atelier de validation de la BCC au plus tard le 12 février.' }),
    owner_institution: 'BCC',
    acceptance_criteria: X({ en: 'The workshop minutes confirm validation of the financing pathway.', fr: 'Le compte rendu de l’atelier confirme la validation du dispositif de financement.' }),
    blocker: X({ en: 'The consultation date is being aligned with the BCC technical team.', fr: 'La date de consultation est en cours de coordination avec l’équipe technique de la BCC.' }),
    forecast_date: '2027-02-14',
  };
  for (const input of await review.locator('[data-fix-field]').all()) {
    const key = await input.getAttribute('data-fix-field');
    if (key && answers[key]) await input.fill(answers[key]!);
  }
  await page.locator('#gantt-reason').fill(X({ en: 'Training example: allow an additional week for the validation meeting.', fr: 'Exemple de formation : prévoir une semaine supplémentaire pour la réunion de validation.' }));
  const approver = page.locator('#gantt-approver');
  const value = await approver.locator('option').evaluateAll((options) => (options as HTMLOptionElement[]).find((o) => o.value.length > 10)?.value);
  if (value) await approver.selectOption(value);
  await shot(page, '48a-gantt-send', [
    { n: 1, on: '#gantt-reason', at: 'l' },
    { n: 2, on: '#gantt-approver', at: 'l' },
    { n: 3, on: '[data-testid="gantt-send"]', at: 'r' },
  ], { clip: '#gantt-review', clipPad: 20 });
  await page.getByTestId('gantt-send').click();
  await page.getByTestId('gantt-sent').waitFor();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await shot(page, '49-gantt-waiting', [
    { n: 1, on: 'tr[data-id="MS-003"] [data-testid="gantt-pending"]', at: 'l' },
  ]);
  await ctx.close();
}
