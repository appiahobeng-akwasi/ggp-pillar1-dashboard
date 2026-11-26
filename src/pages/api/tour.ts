import type { APIRoute } from 'astro';
import { t } from '../../i18n';
import { safeReturnPath } from '../../lib/http';
import { isTourState, TOUR_COOKIE } from '../../lib/tour';

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

// The getting-started tour posts here when it is finished or put aside (decision 174). Like the
// theme switch it is a plain form, so it works without JavaScript, and the choice stays on this
// device as a cookie: nothing about it is stored in the database.
export const POST: APIRoute = async ({ request, cookies, redirect, locals }) => {
  const form = await request.formData();
  const state = form.get('state');
  if (!isTourState(state)) {
    return new Response(t(locals.lang, 'tour.title'), { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  cookies.set(TOUR_COOKIE, state, { path: '/', maxAge: ONE_YEAR_SECONDS, sameSite: 'lax', httpOnly: true, secure: import.meta.env.PROD });
  return redirect(safeReturnPath(form.get('return_to')), 303);
};
