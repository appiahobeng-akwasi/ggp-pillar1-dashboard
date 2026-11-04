// Accessibility (CLAUDE.md, docs/08 section 6): text colours meet 4.5:1 against what they sit on.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(import.meta.dirname, '../../src/styles/tokens.css'), 'utf8');
const token = (name: string): string => {
  const value = new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(css)?.[1];
  if (!value) throw new Error(`No colour token --${name}`);
  return value;
};
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(token(a)), luminance(token(b))].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('colour contrast of text (at least 4.5:1)', () => {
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
  ];
  for (const [text, background] of PAIRS) {
    it(`${text} on ${background}`, () => {
      expect(ratio(text, background)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('the faint grey is too light for text, so it is kept for placeholders only', () => {
    expect(ratio('color-text-faint', 'color-bg')).toBeLessThan(4.5);
    const global = readFileSync(join(import.meta.dirname, '../../src/styles/global.css'), 'utf8');
    const uses = [...global.matchAll(/([^{}]+)\{[^}]*--color-text-faint[^}]*\}/g)].map((m) => m[1]!.trim());
    expect(uses.every((selector) => selector.includes('placeholder'))).toBe(true);
  });
});
