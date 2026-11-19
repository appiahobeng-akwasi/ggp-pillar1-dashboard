// Pages with nothing to show. The revised scope of 18 Nov 2026 (decision 138) arrived with no
// readiness assessment, no high risk, no decision waiting, no programme-wide milestone, no
// adaptation and no who-does-what rows. Each page says so in a sentence, in English and French,
// and never shows a table with headings only.
//
// The test does not rely on the programme's data being empty: what is there is set aside or
// closed for the length of the test and put back afterwards. Decision of this file's own: DC-880.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { addDecision, createAccount, keepRows, query, removeTestRecords, setAside, signIn } from './helpers';

test.afterEach(removeTestRecords);

// The words come from the catalogues, so the test follows the copy in both languages.
type Catalogue = { views: Record<string, string>; portfolio: Record<string, string>; governance: Record<string, string> };
const catalogue = (lang: 'en' | 'fr') => JSON.parse(readFileSync(new URL(`../../src/i18n/${lang}.json`, import.meta.url), 'utf8')) as Catalogue;
const words = (lang: 'en' | 'fr') => {
  const all = catalogue(lang);
  return (section: keyof Catalogue, key: string, vars: Record<string, string | number> = {}): string => {
    const text = all[section][key];
    if (text === undefined) throw new Error(`No ${lang} text for ${section}.${key}`);
    return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
  };
};
const en = words('en');
const fr = words('fr');

const ids = async (sql: string) => (await query<{ id: string }>(sql)).map((r) => r.id);

/** Closes, completes or sets aside whatever the views would otherwise show. */
async function emptyTheViews(): Promise<void> {
  await setAside('readiness_assessments');
  await setAside('adaptation_links');
  await setAside('adaptations');
  await setAside('governance_raci');
  await setAside('decision_links');
  await setAside('decisions');
  const high = await ids("select risk_id as id from risks where status <> 'closed' and inherent_score >= 15");
  if (high.length > 0) {
    await keepRows('risks', 'risk_id', high);
    await query("update risks set status = 'closed' where risk_id = any($1::text[])", [high]);
  }
  const programme = await ids("select milestone_id as id from milestones where scope = 'programme' and archived_at is null");
  if (programme.length > 0) {
    await keepRows('milestones', 'milestone_id', programme);
    await query('update milestones set archived_at = now() where milestone_id = any($1::text[])', [programme]);
  }
}

async function switchToFrench(page: Page): Promise<void> {
  await page.getByRole('banner').getByRole('button', { name: 'FR', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
}

test('Portfolio, Risks and Executive say what is missing, in English and French', async ({ page }) => {
  await emptyTheViews();
  await signIn(page, await createAccount('emptyviews', { role: 'viewer_internal' }));

  for (const [lang, text] of [
    ['en', en],
    ['fr', fr],
  ] as const) {
    if (lang === 'fr') await switchToFrench(page);

    // Portfolio: no assessment, so a sentence and neither the gauges nor the table.
    await page.goto('/portfolio');
    await expect(page.getByTestId('as-of')).toContainText(text('views', 'as_of_portfolio_none'));
    await expect(page.getByRole('main')).toContainText(text('portfolio', 'readiness_none'));
    await expect(page.getByTestId('readiness-gauges')).toHaveCount(0);
    await expect(page.getByTestId('readiness')).toHaveCount(0);

    // Risks: the high tile says 0; the register still lists what is open.
    await page.goto('/risks');
    await expect(page.getByTestId('level-high')).toContainText('0');

    // Executive: nothing needs attention, and no programme-wide milestone is open.
    await page.goto('/executive');
    await expect(page.locator('[data-tile="risks"] dd')).toHaveText('0');
    await expect(page.locator('[data-tile="decisions"] dd')).toHaveText('0');
    const attention = page.getByTestId('attention');
    await expect(attention).toContainText(text('views', 'xp_none_risks'));
    await expect(attention).toContainText(text('views', 'xp_none_decisions'));
    await expect(page.getByTestId('attention-risks')).toHaveCount(0);
    await expect(page.getByTestId('attention-decisions')).toHaveCount(0);
    // With no programme-wide milestone, neither its panel nor its row in the delivery table is
    // shown (decision 145), so the page never prints a row of zeros for something that is not there.
    await expect(page.getByRole('heading', { name: text('views', 'programme') })).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText(text('views', 'programme_none'));
    await expect(page.getByTestId('delivery-by-reform').locator('tr[data-row="programme"]')).toHaveCount(0);
    // Completed milestones are neither overdue nor still to come: each list says so in a
    // sentence, with no rows.
    await page.goto('/executive?status=complete');
    const lists = page.getByTestId('milestone-lists');
    await expect(lists).toContainText(text('views', 'xp_ms_overdue_none'));
    await expect(lists).toContainText(text('views', 'xp_ms_upcoming_none'));
    await expect(lists.locator('[data-milestone]')).toHaveCount(0);
  }
});

test('Governance says whether no decision is recorded or the status filter hides them, in English and French', async ({ page }) => {
  await emptyTheViews();
  await signIn(page, await createAccount('emptygov', { role: 'viewer_internal' }));

  // Nothing recorded at all.
  await page.goto('/governance');
  const empty = page.getByTestId('decisions-empty');
  await expect(empty).toContainText(en('governance', 'decisions_empty_title'));
  await expect(empty).toContainText(en('governance', 'decisions_empty'));
  await expect(empty.getByRole('link')).toHaveCount(0);
  await expect(page.getByTestId('decisions')).toHaveCount(0);
  await page.goto('/governance?tab=adaptations');
  await expect(page.getByRole('main')).toContainText(en('governance', 'adaptations_none'));
  await expect(page.getByTestId('adaptations')).toHaveCount(0);
  await page.goto('/governance?tab=raci');
  await expect(page.getByRole('main')).toContainText(en('governance', 'raci_none'));
  await expect(page.getByTestId('raci')).toHaveCount(0);

  // One decision, already implemented: the page opens on open decisions, so it says the filter
  // hides one and offers the whole log.
  const done = await addDecision('DC-880', ['RA1'], { status: 'implemented' });
  await page.goto('/governance');
  await expect(empty).toContainText(en('governance', 'decisions_other_status_title'));
  await expect(empty).toContainText(en('governance', 'decisions_other_status', { n: 1 }));
  await empty.getByRole('link', { name: en('governance', 'decisions_show_all') }).click();
  await expect(page).toHaveURL(/status=all/);
  await expect(page.locator(`tr[data-decision="${done.id}"]`)).toHaveCount(1);
  await expect(empty).toHaveCount(0);

  await page.goto('/governance');
  await switchToFrench(page);
  await expect(empty).toContainText(fr('governance', 'decisions_other_status_title'));
  await expect(empty).toContainText(fr('governance', 'decisions_other_status', { n: 1 }));
  await expect(empty.getByRole('link', { name: fr('governance', 'decisions_show_all') })).toBeVisible();
  await page.goto('/governance?tab=adaptations');
  await expect(page.getByRole('main')).toContainText(fr('governance', 'adaptations_none'));
  await page.goto('/governance?tab=raci');
  await expect(page.getByRole('main')).toContainText(fr('governance', 'raci_none'));
});
