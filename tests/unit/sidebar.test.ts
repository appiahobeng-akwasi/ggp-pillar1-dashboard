// The menu opens hidden: the dashboard starts full screen (decision 161).
import { describe, expect, it } from 'vitest';
import { sidebarHidden } from '../../src/lib/sidebar';

describe('sidebarHidden', () => {
  it('is hidden unless the person chose to show the menu', () => {
    expect(sidebarHidden(undefined)).toBe(true);
    expect(sidebarHidden('1')).toBe(true);
    expect(sidebarHidden('0')).toBe(false);
    expect(sidebarHidden('anything')).toBe(true);
  });
});
