// Light or dark (decision 129). The choice is kept in a cookie on this device, like the folded
// sections and the hidden sidebar, so the server sends the page already in the right theme: no
// script, no flash. With no choice made the site is light.
export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = 'theme';

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

export function resolveTheme(cookie: string | null | undefined): Theme {
  return isTheme(cookie) ? cookie : 'light';
}

export function otherTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}
