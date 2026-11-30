// The government blue of the charte graphique is the dashboard's main colour (decision 183): the
// screens, the installable app, and everything that leaves the dashboard (emails, the report and
// review pack on screen, in print and as a file, the slides, the Excel template).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../../scripts/lib/db';
import { buildPersonalTemplate, HEADING_FILL } from '../../src/lib/bulk/personal-template';
import { templateBytes } from '../../src/lib/bulk/template-download';
import { readZip } from '../../src/lib/bulk/xlsx-zip';
import { BRAND } from '../../src/lib/email/brand';
import { manifestJson } from '../../src/lib/install/app-files';

const GOV_BLUE = '#174899';
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
/** The green of the old theme (decision 115) and of the old house style (decision 171). */
const OLD_GREENS = ['#17634b', '#0e3b30', '#28483c', '#1f3d32', '#345647', '#e4ece7', '#5fd3a6', '#1f9a76'];

describe('the government blue is the main colour', () => {
  it('on screen: primary, links, focus and the dark surfaces, in both themes', () => {
    const light = read('src/styles/tokens.css');
    for (const token of ['--color-primary', '--color-accent', '--color-link', '--color-focus']) expect(light).toContain(`${token}: ${GOV_BLUE};`);
    const dark = read('src/styles/tokens-dark.css');
    expect(dark).toContain('--color-primary: #245cb8;');
    expect(dark).toContain('--color-forest: #163c7d;');
  });

  it('nowhere in the screens, outputs or app files does the old green remain', () => {
    const files = ['src/styles/tokens.css', 'src/styles/tokens-dark.css', 'src/styles/pack.css', 'src/styles/global.css', 'src/lib/email/brand.ts', 'src/lib/reports/pptx.ts', 'src/lib/reports/render.ts', 'src/lib/reviews/render.ts', 'src/lib/install/app-files.ts', 'src/layouts/Base.astro', 'public/manifest.webmanifest', 'public/offline.html', 'public/favicon.svg', 'supabase/templates/sign_in.html'];
    for (const file of files) {
      const text = read(file).toLowerCase();
      for (const green of OLD_GREENS) expect(text.includes(green.slice(1)), `${file} still has ${green}`).toBe(false);
    }
  });

  it('the page heading band and the Executive header are blue, not the green status tint', () => {
    expect(read('src/styles/global.css')).toMatch(/\.page-head \{[^}]*background: var\(--color-tint-blue\)/);
    expect(read('src/pages/executive.astro')).not.toContain('background: var(--color-tint-green)');
  });

  it('chart markers follow the theme, so they stay visible on the dark page', () => {
    for (const file of ['src/components/QualityTrend.astro', 'src/components/Sparkline.astro']) {
      const text = read(file);
      expect(text, file).not.toContain('#174899');
      expect(text, file).toContain('var(--color-accent)');
    }
  });

  it('in the emails, the report, the review pack and the slides: a blue page', () => {
    expect(BRAND.page).toBe(GOV_BLUE);
    expect(read('src/styles/pack.css')).toContain(`.pack{background:${GOV_BLUE};`);
    expect(read('src/lib/reports/pptx.ts')).toContain(`page: '${GOV_BLUE.slice(1).toUpperCase()}'`);
    expect(JSON.parse(manifestJson()).theme_color).toBe(GOV_BLUE);
  });

  it('in the Excel template: blue headings, pale blue locked cells', () => {
    const file = buildPersonalTemplate({ template: templateBytes().bytes, preparedFor: 'lead@example.org', preparedOn: '2026-11-30', rows: {}, nextIds: [] });
    const styles = readZip(file).get('xl/styles.xml')!.toString('utf8');
    expect(HEADING_FILL).toBe(GOV_BLUE.slice(1));
    expect(styles).toContain(`rgb="00${HEADING_FILL}"`);
    expect(styles).toContain('rgb="FFE6EDF8"');
    expect(styles).not.toContain('1F6B4F');
  });
});
