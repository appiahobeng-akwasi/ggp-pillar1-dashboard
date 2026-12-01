/// <reference types="astro/client" />

declare namespace App {
  interface Locals {
    lang: import('./i18n').Lang;
    auth: import('./lib/auth').Auth;
    /** The signed-in user, or null. aal2 means the session has passed MFA. */
    user:
      | (import('./lib/server-db').Profile & {
          claims: import('./lib/auth').AuthClaims;
          aal: string;
        })
      | null;
    /** Pre-fetched app shell counts started in middleware on HTML GET requests to remove the layout waterfall. */
    shellCounts?: Promise<import('./lib/shell').ShellCounts>;
  }
}
