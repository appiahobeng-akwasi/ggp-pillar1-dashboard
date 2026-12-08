// The programme's logo, Croissance Verte | RDC (decision 186): one file for the pages, the same
// picture inside the files, never recoloured, and described in both languages.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOGO_MARK_WEBP, LOGO_PNG, LOGO_SIZE, LOGO_WEBP } from '../../src/lib/brand/logo-data';
import { LOGO_MARK_SRC, LOGO_PNG_PATH, LOGO_SRC, logoAlt, logoCardHtml } from '../../src/lib/brand/logo';

const ROOT = join(import.meta.dirname, '..', '..');

describe("the programme's logo", () => {
  it('the copies inside the files are the ones the pages and emails load (run npm run build:logo)', () => {
    expect(LOGO_WEBP).toBe(`data:image/webp;base64,${readFileSync(join(ROOT, 'public', LOGO_SRC)).toString('base64')}`);
    expect(LOGO_PNG).toBe(`data:image/png;base64,${readFileSync(join(ROOT, 'public', LOGO_PNG_PATH)).toString('base64')}`);
    expect(LOGO_MARK_WEBP).toBe(`data:image/webp;base64,${readFileSync(join(ROOT, 'public', LOGO_MARK_SRC)).toString('base64')}`);
    expect(LOGO_SIZE).toEqual({ width: 504, height: 142 });
  });

  it('stays small enough for a slow line', () => {
    for (const path of [LOGO_SRC, LOGO_PNG_PATH]) expect(readFileSync(join(ROOT, 'public', path)).length).toBeLessThan(6_000);
    expect(readFileSync(join(ROOT, 'public', LOGO_MARK_SRC)).length).toBeLessThan(3_000);
  });

  it('is not carried inside every page: the menu loads it as a file, and only when it shows', () => {
    const menu = readFileSync(join(ROOT, 'src/components/Sidebar.astro'), 'utf8');
    expect(menu).not.toContain('logo-data');
    expect(menu).not.toContain('LOGO_MARK_WEBP');
    expect(menu).toMatch(/<source [^>]*srcset=\{LOGO_MARK_SRC\}/);
    expect(menu).toMatch(/<img src=\{LOGO_SRC\}[^>]* loading="lazy"/);
  });

  it('is described in both languages and sits on its white card in the report and pack', () => {
    expect(logoAlt('en')).toBe('Croissance Verte RDC logo');
    expect(logoAlt('fr')).toBe('Logo Croissance Verte RDC');
    expect(logoCardHtml('en', LOGO_SRC)).toBe('<div class="cv-logo"><img src="/brand/croissance-verte.webp" alt="Croissance Verte RDC logo" width="504" height="142"></div>');
    const css = readFileSync(join(ROOT, 'src/styles/pack.css'), 'utf8');
    expect(css).toMatch(/\.cv-logo\{[^}]*background:#fff/);
    expect(css).not.toContain('gov-');
  });
});
