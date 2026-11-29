// The government's logo (decision 182), drawn as the charte graphique du Gouvernement sets it out:
// emblem, State line (blue, yellow, red, top to bottom) and a name of at most five lines.
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from '../../scripts/lib/db';
import en from '../../src/i18n/en.json';
import fr from '../../src/i18n/fr.json';
import { EMBLEM_WHITE_WEBP } from '../../src/lib/brand/emblem-data';
import { EMBLEM_SRC, GOV_STRIP_HTML, STATE_LINE, govLabel, govLockupHtml, govTitleLines } from '../../src/lib/brand/gov';

describe("the government's logo", () => {
  it('names the programme in both languages, in at most five lines', () => {
    expect(govTitleLines('en')).toEqual(['Green Growth', 'Programme']);
    expect(govTitleLines('fr')).toEqual(['Programme de', 'croissance verte']);
    expect(Object.keys(fr.gov).sort()).toEqual(Object.keys(en.gov).sort());
    for (const lang of ['en', 'fr'] as const) expect(govTitleLines(lang).length).toBeLessThanOrEqual(5);
  });

  it('is one image to a screen reader, with the emblem and the name in words', () => {
    const html = govLockupHtml('en', EMBLEM_SRC.colour, 'colour');
    expect(html).toContain(`role="img" aria-label="${govLabel('en')}"`);
    expect(govLabel('en')).toBe('République démocratique du Congo, le Gouvernement: Green Growth Programme');
    expect(html).toContain('alt=""');
    expect(html.match(/<i><\/i>/g)).toHaveLength(3);
  });

  it('keeps the flag colours in the charte\'s order and the strip in three equal parts', () => {
    expect(Object.values(STATE_LINE)).toEqual(['#0095c9', '#fff24b', '#db3832']);
    expect(GOV_STRIP_HTML.match(/<i><\/i>/g)).toHaveLength(3);
    const css = readFileSync(join(ROOT, 'src/styles/pack.css'), 'utf8');
    expect(css).toMatch(/\.gov-line i:nth-child\(1\)[^{]*\{background:#0095c9\}/);
    expect(css).toMatch(/\.gov-line i:nth-child\(3\)[^{]*\{background:#db3832\}/);
  });

  it('the emblem files are small enough for slow connections', () => {
    for (const src of Object.values(EMBLEM_SRC)) {
      const file = join(ROOT, 'public', src);
      expect(readFileSync(file).subarray(8, 12).toString(), src).toBe('WEBP');
      expect(statSync(file).size, src).toBeLessThan(8_000);
    }
  });

  it('the white emblem inside the report file is the one the pages load (run npm run build:gov-emblem)', () => {
    expect(EMBLEM_WHITE_WEBP).toBe(`data:image/webp;base64,${readFileSync(join(ROOT, 'public', EMBLEM_SRC.white)).toString('base64')}`);
  });
});
