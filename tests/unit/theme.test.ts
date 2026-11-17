// Light or dark (decision 129): light unless this device has chosen dark, and only those two.
import { describe, expect, it } from 'vitest';
import { RULES } from '../../src/lib/security/rate-limit';
import { isTheme, otherTheme, resolveTheme } from '../../src/lib/theme';

describe('theme', () => {
  it('is light when nothing is chosen, or the cookie is not a theme', () => {
    for (const cookie of [undefined, null, '', 'blue', 'DARK', '<script>']) expect(resolveTheme(cookie)).toBe('light');
  });

  it('follows the cookie when it names a theme', () => {
    expect(resolveTheme('dark')).toBe('dark');
    expect(resolveTheme('light')).toBe('light');
  });

  it('accepts only light and dark', () => {
    expect(isTheme('dark')).toBe(true);
    expect(isTheme('light')).toBe(true);
    expect(isTheme('auto')).toBe(false);
    expect(isTheme(null)).toBe(false);
  });

  it('the switch offers the other theme', () => {
    expect(otherTheme('light')).toBe('dark');
    expect(otherTheme('dark')).toBe('light');
  });

  it('the switch is open to everyone, so it is rate limited by network address like the language switch', () => {
    const rule = RULES.find((r) => r.method === 'POST' && r.path.test('/api/theme'));
    expect(rule?.by).toBe('ip');
    expect(rule?.path.test('/api/lang')).toBe(true);
    expect(rule?.path.test('/api/themes')).toBe(false);
  });
});
