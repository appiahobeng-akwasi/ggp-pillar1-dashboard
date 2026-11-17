// Light or dark (decisions 129 and 134). A choice made with the switch is kept in a cookie on this
// device, like the folded sections and the hidden sidebar, so the server sends the page already in
// that theme: no script, no flash. With no choice saved, the page follows the device's own setting
// (prefers-color-scheme), which only the browser knows, so the stylesheet decides.
export const THEMES = ['light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = 'theme';

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark';
}

/** The theme this device has chosen, or null when it has not chosen (follow the device). */
export function chosenTheme(cookie: string | null | undefined): Theme | null {
  return isTheme(cookie) ? cookie : null;
}

export function otherTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}
