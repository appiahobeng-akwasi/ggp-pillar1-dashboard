import type { APIRoute } from 'astro';
import { t } from '../../i18n';
import { safeReturnPath } from '../../lib/http';
import { menuChoice, setMenu } from '../../lib/sidebar';

// The button that shows or hides the left menu posts here when the page has no JavaScript
// (decision 161). With JavaScript the shared script toggles the menu in place and sets the same
// cookie, so this is only the fallback. Signed-in pages only: the middleware sends anyone else to
// sign in, and Astro's origin check refuses a post from another site.
export const POST: APIRoute = async ({ request, cookies, redirect, locals, url }) => {
  const form = await request.formData();
  const choice = menuChoice(form.get('menu'));
  if (!choice) {
    return new Response(t(locals.lang, 'nav.menu_invalid'), { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  setMenu(cookies, choice === 'hide', url.protocol === 'https:');
  return redirect(safeReturnPath(form.get('return_to')), 303);
};
