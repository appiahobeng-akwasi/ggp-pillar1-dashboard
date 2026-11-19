// The left menu on a computer screen (decision 161). The dashboard opens full screen: the menu is
// hidden at every sign-in, and the button that shows it pulses until it is used. The person's
// choice then holds on every page until they sign in again. A small cookie keeps it: it says
// nothing about the person, and the shared script (src/scripts/shell.ts) writes the same one when
// the button is used. On a phone the menu is a drawer and this does not apply.
import type { AstroCookies } from 'astro';

export const SIDEBAR_COOKIE = 'sidebar_hidden';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Hidden unless the person chose to show it. No cookie (a first visit, cleared cookies): hidden. */
export function sidebarHidden(value: string | undefined): boolean {
  return value !== '0';
}

/** At sign-in: open full screen, whatever was chosen last time. */
export function openFullScreen(cookies: AstroCookies, https: boolean): void {
  cookies.set(SIDEBAR_COOKIE, '1', { path: '/', maxAge: ONE_YEAR_SECONDS, sameSite: 'lax', secure: https });
}
