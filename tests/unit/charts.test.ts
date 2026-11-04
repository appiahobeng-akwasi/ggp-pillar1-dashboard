// Chart geometry (docs/08 v0.2 section 4): rings, due bars and reform themes.
import { describe, expect, it } from 'vitest';
import { DUE_SCALE_DAYS, dueBar, reformTheme, ring } from '../../src/lib/charts';

describe('ring', () => {
  it('leaves out empty parts and keeps the order of the rest', () => {
    const r = ring(168, [
      { value: 4, colour: 'coral' },
      { value: 0, colour: 'sky' },
      { value: 1, colour: 'sun' },
    ]);
    expect(r.segments.map((s) => s.colour)).toEqual(['coral', 'sun']);
  });

  it('sizes parts by their share and never runs past the full ring', () => {
    const r = ring(100, [
      { value: 3, colour: 'coral' },
      { value: 1, colour: 'leaf' },
    ]);
    const [a, b] = r.segments;
    expect(a!.length).toBeGreaterThan(b!.length * 2.5);
    expect(a!.length + b!.length).toBeLessThan(r.circumference);
    expect(b!.offset).toBeCloseTo((3 / 4) * r.circumference, 1);
  });

  it('lets a lone part fill the whole ring, with no gap', () => {
    const r = ring(100, [{ value: 7, colour: 'emerald' }]);
    expect(r.segments).toHaveLength(1);
    expect(r.segments[0]!.length).toBeCloseTo(r.circumference, 1);
  });

  it('draws nothing when every part is empty', () => {
    expect(ring(100, [{ value: 0, colour: 'coral' }]).segments).toEqual([]);
  });

  it('starts the first gradient at the top of the ring', () => {
    const r = ring(100, [{ value: 1, colour: 'coral' }, { value: 1, colour: 'leaf' }]);
    expect(r.segments[0]!.from).toEqual([50, r.centre - r.radius]);
  });

  it('runs a long part\'s gradient to its middle, so its ends never meet', () => {
    const r = ring(100, [{ value: 9, colour: 'coral' }, { value: 1, colour: 'leaf' }]);
    const [from, to] = [r.segments[0]!.from, r.segments[0]!.to];
    expect(Math.hypot(to[0] - from[0], to[1] - from[1])).toBeGreaterThan(r.radius);
  });
});

describe('due bar', () => {
  it('has no bar without a due date', () => {
    expect(dueBar(0, null, false)).toBeNull();
  });

  it('fills coral by days overdue, full at 90 days or more', () => {
    expect(dueBar(45, null, true)).toEqual({ tone: 'overdue', share: 0.5 });
    expect(dueBar(DUE_SCALE_DAYS + 40, null, true)).toEqual({ tone: 'overdue', share: 1 });
  });

  it('fills emerald by days left', () => {
    expect(dueBar(0, 9, true)).toEqual({ tone: 'ahead', share: 0.1 });
    expect(dueBar(0, 400, true)).toEqual({ tone: 'ahead', share: 1 });
    expect(dueBar(0, 0, true)).toEqual({ tone: 'ahead', share: 0 });
  });
});

describe('reform theme', () => {
  it('gives each reform area its fixed colour and icon (decision 74)', () => {
    expect(reformTheme('RA1')).toEqual({ key: 'ra1', icon: 'land' });
    expect(reformTheme('RA2')).toEqual({ key: 'ra2', icon: 'coin' });
    expect(reformTheme('RA3')).toEqual({ key: 'ra3', icon: 'sprout' });
  });

  it('shows programme-wide items, and anything unknown, as programme', () => {
    expect(reformTheme(null).key).toBe('programme');
    expect(reformTheme('RA9').key).toBe('programme');
  });
});
