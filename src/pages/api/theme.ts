import type { APIRoute } from 'astro';
import { t } from '../../i18n';
import { safeReturnPath } from '../../lib/http';
import { isTheme, THEME_COOKIE } from '../../lib/theme';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

// The light or dark switch posts here (decision 129). Works without JavaScript, signed in or not.
// The choice stays on this device: it is a cookie, not part of the person's profile. Until one is
// made, the page follows the device's own setting (decision 134).
export const POST: APIRoute = async ({ request, cookies, redirect, locals }) => {
  const form = await request.formData();
  const theme = form.get('theme');
  if (!isTheme(theme)) {
    return new Response(t(locals.lang, 'theme.invalid'), { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  cookies.set(THEME_COOKIE, theme, { path: '/', maxAge: ONE_YEAR_SECONDS, sameSite: 'lax', httpOnly: true, secure: import.meta.env.PROD });
  return redirect(safeReturnPath(form.get('return_to')), 303);
};
