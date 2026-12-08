// Search on the Connections graph (decision 212): one rule, used by the server and the page script.
import { describe, expect, it } from 'vitest';
import { searchHit, titleParts, wholeTitle } from '../../src/lib/link-search';

describe('searching the graph', () => {
  it('finds a dot by part of its ID or name, whatever the capitals', () => {
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', 'ware')).toBe(true);
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', ' dl-ra1 ')).toBe(true);
  });

  it('does not match something else', () => {
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', 'cassava')).toBe(false);
  });

  it('waits for two characters', () => {
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', 'w')).toBe(false);
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', '  ')).toBe(false);
  });
});

describe("a dot's title, and the whole ID and name behind it", () => {
  const short = 'DL-RA1-001: Warehouse receipt financing';
  const long = 'MS-818: A milestone whose name runs well past the length that a dot shows, ending in zanzibar';
  const note = 'activities and milestones folded in: 92';
  const back = (p: { title: string; own: number | undefined; rest: string | undefined }) => wholeTitle(p.title, p.own?.toString(), p.rest);

  it('leaves a short title as it is and sends nothing more', () => {
    expect(titleParts(short, 72)).toEqual({ title: short, own: undefined, rest: undefined });
    expect(wholeTitle(short, null, null)).toBe(short);
  });

  it('cuts a long title as the graph does, and gets the whole of it back', () => {
    const parts = titleParts(long, 72);
    expect(parts.title).toBe(`${long.slice(0, 71)}…`);
    expect(parts.title).toHaveLength(72);
    expect(parts.title).not.toContain('zanzibar');
    expect(parts.own).toBeUndefined();
    expect(back(parts)).toBe(long);
    // What is sent is only what the cut took off, not the title a second time.
    expect(parts.title.length + parts.rest!.length).toBe(long.length + 1);
  });

  it('keeps the note about what is folded in out of the search text', () => {
    const parts = titleParts(short, 72, note);
    expect(parts.title).toBe(`${short} (${note})`);
    expect(back(parts)).toBe(short);
    expect(searchHit(back(parts), 'folded in')).toBe(false);
  });

  it('does both for a long title with a note, even one whose name has brackets in it', () => {
    const name = `${long} (draft) (2)`;
    const parts = titleParts(name, 72, note);
    expect(parts.title).toBe(`${name.slice(0, 71)}… (${note})`);
    expect(back(parts)).toBe(name);
  });

  it('gets a title of exactly the length kept back unchanged', () => {
    const exact = 'x'.repeat(72);
    expect(titleParts(exact, 72)).toEqual({ title: exact, own: undefined, rest: undefined });
    expect(back(titleParts(`${exact}y`, 72, note))).toBe(`${exact}y`);
  });
});
