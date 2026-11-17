// Light or dark (decisions 129 and 134): the device's own setting until someone chooses, then that
// choice; and only those two.
import { describe, expect, it } from 'vitest';
import { RULES } from '../../src/lib/security/rate-limit';
import { chosenTheme, isTheme, otherTheme } from '../../src/lib/theme';

describe('theme', () => {
  it('has no chosen theme when the cookie is missing or is not a theme: the page then follows the device', () => {
    for (const cookie of [undefined, null, '', 'blue', 'DARK', 'auto', '<script>']) expect(chosenTheme(cookie)).toBeNull();
  });

  it('follows the cookie when it names a theme', () => {
    expect(chosenTheme('dark')).toBe('dark');
    expect(chosenTheme('light')).toBe('light');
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
