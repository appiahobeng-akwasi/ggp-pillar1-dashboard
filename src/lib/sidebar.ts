// The left menu on a computer screen (decision 161). The dashboard opens full screen: the menu is
// hidden at every sign-in, and the button that shows it pulses until it is used. The person's
// choice then holds on every page until they sign in again. A small cookie keeps it: it says
// nothing about the person, and the shared script (src/scripts/shell.ts) writes the same one when
// the button is used. The button is also a form that posts to /api/sidebar, so it works without
// JavaScript too. On a phone the menu is a drawer and this does not apply.
import type { AstroCookies } from 'astro';

export const SIDEBAR_COOKIE = 'sidebar_hidden';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Hidden unless the person chose to show it. No cookie (a first visit, cleared cookies): hidden. */
export function sidebarHidden(value: string | undefined): boolean {
  return value !== '0';
}

/** What the button asks for: 'show' or 'hide'. Null for anything else. */
export function menuChoice(value: unknown): 'show' | 'hide' | null {
  return value === 'show' || value === 'hide' ? value : null;
}

/** Keeps the choice: hidden or shown. */
export function setMenu(cookies: AstroCookies, hidden: boolean, https: boolean): void {
  cookies.set(SIDEBAR_COOKIE, hidden ? '1' : '0', { path: '/', maxAge: ONE_YEAR_SECONDS, sameSite: 'lax', secure: https });
}

/** At sign-in: open full screen, whatever was chosen last time. */
export function openFullScreen(cookies: AstroCookies, https: boolean): void {
  setMenu(cookies, true, https);
}
