import type { APIRoute } from 'astro';
import { isLang, LANG_COOKIE, t } from '../../i18n';
import { safeReturnPath } from '../../lib/http';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

// The EN | FR switch posts here. Works without JavaScript.
// Step 3 adds: when signed in, also save the choice to people.preferred_language.
export const POST: APIRoute = async ({ request, cookies, redirect, locals }) => {
  const form = await request.formData();
  const lang = form.get('lang');
  if (!isLang(lang)) {
    return new Response(t(locals.lang, 'language.invalid'), {
      status: 400,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  }
  cookies.set(LANG_COOKIE, lang, {
    path: '/',
    maxAge: ONE_YEAR_SECONDS,
    sameSite: 'lax',
    httpOnly: true,
    secure: import.meta.env.PROD,
  });
  return redirect(safeReturnPath(form.get('return_to')), 303);
};
