// Accessibility (CLAUDE.md, docs/08 section 6): text colours meet 4.5:1 against what they sit on,
// including both ends of every gradient that text sits on (decision 75).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

const light = readFileSync(join(import.meta.dirname, '../../src/styles/tokens.css'), 'utf8');
const dark = readFileSync(join(import.meta.dirname, '../../src/styles/tokens-dark.css'), 'utf8');
// The dark theme (decision 129) overrides some tokens and inherits the rest, so each lookup tries
// the theme's own file first.
const THEMES = { light: [light], dark: [dark, light] } as const;
type ThemeName = keyof typeof THEMES;
let sources: readonly string[] = THEMES.light;
const find = (pattern: RegExp): string | undefined => {
  for (const css of sources) {
    const value = pattern.exec(css)?.[1];
    if (value) return value;
  }
  return undefined;
};
const token = (name: string): string => {
  const value = find(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  if (!value) throw new Error(`No colour token --${name}`);
  return value;
};
/** The two colour stops of a --gradient-* token. */
const stops = (name: string): string[] => {
  const value = find(new RegExp(`--${name}:\\s*linear-gradient\\(([^;]+)\\);`, 'i'));
  const hexes = value?.match(/#[0-9a-f]{6}/gi) ?? [];
  if (hexes.length !== 2) throw new Error(`No two-stop gradient --${name}`);
  return hexes;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const ratio = (a: string, b: string) => contrast(token(a), token(b));

describe.each(Object.keys(THEMES) as ThemeName[])('colour contrast of text in the %s theme (at least 4.5:1)', (theme) => {
  beforeEach(() => {
    sources = THEMES[theme];
  });
  const PAIRS: [string, string][] = [
    ['color-text', 'color-bg'],
    ['color-text', 'color-canvas'],
    ['color-text', 'color-surface-hover'],
    ['color-text-muted', 'color-bg'],
    ['color-text-muted', 'color-canvas'],
    ['color-link', 'color-bg'],
    ['color-accent', 'color-accent-soft'],
    ['color-primary-contrast', 'color-primary'],
    ['color-primary-contrast', 'color-danger'],
    ['color-rag-green', 'color-rag-green-bg'],
    ['color-rag-amber', 'color-rag-amber-bg'],
    ['color-rag-red', 'color-rag-red-bg'],
    ['color-rag-grey', 'color-rag-grey-bg'],
    ['color-rag-blue', 'color-rag-blue-bg'],
    ['color-rag-red', 'color-bg'],
    ['color-rag-amber', 'color-bg'],
    ['color-forest-text', 'color-forest'],
    ['color-primary-contrast', 'color-band'],
    ['color-band-text', 'color-band'],
    ['color-ra1', 'color-bg'],
    ['color-ra2', 'color-bg'],
    ['color-ra3', 'color-bg'],
    ['color-programme', 'color-bg'],
    ['color-text', 'color-heat-high-a'],
    ['color-text', 'color-heat-high-b'],
    ['color-text', 'color-heat-medium-a'],
    ['color-text', 'color-heat-medium-b'],
    ['color-text', 'color-heat-low-a'],
    ['color-text', 'color-heat-low-b'],
    ['color-ra1', 'color-canvas'],
    ['color-ra2', 'color-canvas'],
    ['color-ra3', 'color-canvas'],
    ['color-heading', 'color-bg'],
    ['color-heading', 'color-canvas'],
    ['color-heading', 'color-surface-hover'],
    ['color-heading', 'color-accent-soft'],
    ['color-link', 'color-canvas'],
    ['color-text', 'color-surface'],
    ['color-text-muted', 'color-surface-hover'],
    ['color-rag-red', 'color-canvas'],
    ['color-rag-green', 'color-canvas'],
    ['color-rag-blue', 'color-canvas'],
    ['color-rag-amber', 'color-canvas'],
    ['color-primary-contrast', 'color-warning'],
    ['color-primary-contrast', 'color-cta'],
    ['color-primary-contrast', 'color-forest'],
    ['color-accent', 'color-surface'],
    ['color-accent', 'color-canvas'],
    // Executive tiles, panels and tables sit on the surface colour (decision 145): the tile
    // figures (now links) in their own colour, table links, muted notes and headings.
    ['color-rag-red', 'color-surface'],
    ['color-rag-amber', 'color-surface'],
    ['color-rag-blue', 'color-surface'],
    ['color-rag-green', 'color-surface'],
    ['color-text-muted', 'color-surface'],
    ['color-link', 'color-surface'],
    ['color-heading', 'color-surface'],
    // The Connections graph (decision 213): each kind of dot on the surface it is drawn on.
    ['color-node-evidence', 'color-surface'],
    ['color-node-risk', 'color-surface'],
    ['color-node-decision', 'color-surface'],
    ['color-node-institution', 'color-surface'],
    ['color-node-indicator', 'color-surface'],
    // Obsidian constellation stage tokens for the Connections knowledge graph.
    ['color-graph-text', 'color-graph-bg'],
    ['color-graph-muted', 'color-graph-bg'],
    ['color-graph-text', 'color-graph-surface'],
    ['color-graph-muted', 'color-graph-surface'],
    ['color-graph-node-chain', 'color-graph-bg'],
    ['color-graph-node-evidence', 'color-graph-bg'],
    ['color-graph-node-risk', 'color-graph-bg'],
    ['color-graph-node-decision', 'color-graph-bg'],
    ['color-graph-node-institution', 'color-graph-bg'],
    ['color-graph-node-indicator', 'color-graph-bg'],
    ['color-graph-ring-gap', 'color-graph-bg'],
    ['color-graph-ring-hit', 'color-graph-bg'],
    ['color-graph-node-chain', 'color-graph-surface'],
    ['color-graph-node-evidence', 'color-graph-surface'],
    ['color-graph-node-risk', 'color-graph-surface'],
    ['color-graph-node-decision', 'color-graph-surface'],
    ['color-graph-node-institution', 'color-graph-surface'],
    ['color-graph-node-indicator', 'color-graph-surface'],
    // Workspace canvas behind bento cards, pill trays, and botanical lime action pills.
    ['color-text', 'color-workspace'],
    ['color-text-muted', 'color-workspace'],
    ['color-heading', 'color-workspace'],
    ['color-link', 'color-workspace'],
    ['color-text', 'color-pill-tray'],
    ['color-text-muted', 'color-pill-tray'],
    ['color-heading', 'color-pill-tray'],
    ['color-lime-ink', 'color-lime'],
  ];
  for (const [text, background] of PAIRS) {
    it(`${text} on ${background}`, () => {
      expect(ratio(text, background)).toBeGreaterThanOrEqual(4.5);
    });
  }

  // Text on a gradient: checked against both ends, since the weaker end decides.
  const ON_GRADIENT: [string, string][] = [
    ['color-primary-contrast', 'gradient-primary'],
    ['color-primary-contrast', 'gradient-cta'],
    ['color-primary-contrast', 'gradient-danger'],
    ['color-primary-contrast', 'gradient-forest'],
    ['color-forest-text', 'gradient-forest'],
    ['color-primary-contrast', 'gradient-hero'],
    ['color-band-text', 'gradient-hero'],
    ['color-text', 'gradient-canvas'],
    ['color-text-muted', 'gradient-canvas'],
    ['color-text-muted', 'gradient-card'],
    ['color-text', 'gradient-accent-soft'],
    ['color-accent', 'gradient-accent-soft'],
    ['color-rag-green', 'gradient-green-soft'],
    ['color-rag-amber', 'gradient-amber-soft'],
    ['color-rag-red', 'gradient-red-soft'],
    ['color-rag-grey', 'gradient-grey-soft'],
    ['color-rag-blue', 'gradient-blue-soft'],
  ];
  for (const [text, gradient] of ON_GRADIENT) {
    it(`${text} on both ends of ${gradient}`, () => {
      for (const end of stops(gradient)) expect(contrast(token(text), end)).toBeGreaterThanOrEqual(4.5);
    });
  }

  // Update card fields (decision 207): the tints are mixed in the card's own styles from a token and
  // the page colour. The label, its hint, the checks' messages and the tag sit on them.
  const card = readFileSync(join(import.meta.dirname, '../../src/pages/items/[entity]/[id].astro'), 'utf8');
  const mixes = [...card.matchAll(/--(field-(?:filled|missing)-(?:from|to)): color-mix\(in srgb, var\(--([a-z0-9-]+)\) (\d+)%, var\(--([a-z0-9-]+)\)\);/g)];
  it('the update card mixes its four field tints from tokens', () => {
    expect(mixes.map((m) => m[1])).toEqual(['field-filled-from', 'field-filled-to', 'field-missing-from', 'field-missing-to']);
  });
  /** What the browser draws for color-mix in srgb: each channel weighted, then rounded. */
  const mix = (a: string, b: string, share: number) =>
    `#${[1, 3, 5].map((i) => Math.round(Number.parseInt(a.slice(i, i + 2), 16) * share + Number.parseInt(b.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')}`;
  for (const [, name, from, share, into] of mixes) {
    for (const text of ['color-text', 'color-text-muted', ...(name!.startsWith('field-missing') ? ['color-rag-red', 'color-rag-amber'] : [])]) {
      it(`${text} on the card's ${name}`, () => {
        expect(contrast(token(text), mix(token(from!), token(into!), Number(share) / 100))).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  // Reform icons are graphics: 3:1 against both ends of their chip (WCAG 1.4.11).
  for (const key of ['ra1', 'ra2', 'ra3', 'programme']) {
    it(`the ${key} icon on both ends of its chip (3:1)`, () => {
      for (const end of stops(`gradient-${key}-soft`)) expect(contrast(token(`color-${key}`), end)).toBeGreaterThanOrEqual(3);
    });
  }

  // Decision 115: the icon glyph colours that sit on those chips, 3:1 at both ends too.
  for (const key of ['ra1', 'ra2', 'ra3']) {
    it(`the ${key} icon glyph on both ends of its chip (3:1)`, () => {
      for (const end of stops(`gradient-${key}-soft`)) expect(contrast(token(`color-${key}-icon`), end)).toBeGreaterThanOrEqual(3);
    });
  }

  // The marks of the instrument stage track (decision 142) are graphics that carry meaning: 3:1
  // against the page and against the tinted band of the key's neighbours (WCAG 1.4.11).
  for (const mark of ['color-accent', 'color-text-muted']) {
    for (const background of ['color-canvas', 'color-surface-hover']) {
      it(`an instrument stage mark in ${mark} on ${background} (3:1)`, () => {
        expect(ratio(mark, background)).toBeGreaterThanOrEqual(3);
      });
    }
  }

  it('the faint grey is kept for placeholders only (in the light theme it is too light for text)', () => {
    if (theme === 'light') expect(ratio('color-text-faint', 'color-bg')).toBeLessThan(4.5);
    const global = readFileSync(join(import.meta.dirname, '../../src/styles/global.css'), 'utf8');
    const uses = [...global.matchAll(/([^{}]+)\{[^}]*--color-text-faint[^}]*\}/g)].map((m) => m[1]!.trim());
    expect(uses.every((selector) => selector.includes('placeholder'))).toBe(true);
  });
});

describe('the dark theme (decision 129)', () => {
  it('changes colours only: every token it sets exists in the light theme', () => {
    const names = (css: string) => new Set([...css.matchAll(/^\s*(--[a-z0-9-]+):/gim)].map((m) => m[1]!));
    const lightNames = names(light);
    for (const name of names(dark)) expect(lightNames.has(name), name).toBe(true);
  });

  it('gives the same values whether dark was chosen or the device asks for it (decision 134)', () => {
    const block = (selector: string) => {
      const start = dark.indexOf(selector);
      expect(start, selector).toBeGreaterThan(-1);
      const open = dark.indexOf('{', start);
      return dark
        .slice(open + 1, dark.indexOf('}', open))
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    };
    const chosen = block(":root[data-theme='dark']");
    const device = block(':root:not([data-theme])');
    expect(chosen.length).toBeGreaterThan(50);
    expect(device).toEqual(chosen);
  });

  it('applies on screens only, and a saved choice of light beats a dark device', () => {
    // Printed pages keep dark text on white paper.
    expect(dark).toMatch(/@media screen \{\s*:root\[data-theme='dark'\]/);
    // The device's setting counts only while no theme is chosen (no data-theme attribute).
    expect(dark).toMatch(/@media screen and \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\)/);
    expect(dark.match(/:root/g)).toHaveLength(2);
  });

  it('overrides every colour that is tied to the light page', () => {
    for (const name of ['color-bg', 'color-canvas', 'color-surface', 'color-text', 'color-text-muted', 'color-border', 'color-heading', 'color-link', 'color-track', 'color-glass']) {
      expect(dark, name).toMatch(new RegExp(`--${name}:`));
    }
  });

  it('the button green is never used for text: it is only a surface for white text', () => {
    // In the dark theme --color-primary on the page is about 3.5:1. Text takes --color-accent.
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.(astro|css)$/.test(entry.name) && /(^|[\s;{])color:\s*var\(--color-primary\)/m.test(readFileSync(path, 'utf8'))) offenders.push(path);
      }
    };
    walk(join(import.meta.dirname, '../../src'));
    expect(offenders).toEqual([]);
  });

  it('no page or component names the page colour itself', () => {
    // A hard-coded white or off-white behind text would stay light in the dark theme.
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.(astro|css)$/.test(entry.name) && !/tokens(-dark)?\.css$|pack\.css$/.test(entry.name)) {
          const text = readFileSync(path, 'utf8');
          if (/background(-color)?:\s*(#fff(fff)?|white|#f8f7f3|rgb\(248 247 243)/i.test(text)) offenders.push(path);
        }
      }
    };
    walk(join(import.meta.dirname, '../../src'));
    expect(offenders).toEqual([]);
  });
});
