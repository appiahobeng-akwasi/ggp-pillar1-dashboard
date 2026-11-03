import { defineMiddleware } from 'astro:middleware';
import { LANG_COOKIE, resolveLanguage } from './i18n';
import { createAuth } from './lib/auth';
import { isAllowedBeforeMfa, isPublicPath, needsMfa, signInPath } from './lib/auth/access';
import { findProfile } from './lib/server-db';

// For every request: who is signed in, which language to show, and whether they may open
// the page. The database still decides what they see (row-level security); this only
// sends people to the right page.
export const onRequest = defineMiddleware(async (context, next) => {
  const auth = createAuth(context.cookies, context.request);
  context.locals.auth = auth;

  const claims = await auth.claims();
  const profile = claims ? await findProfile(claims.sub) : null;
  context.locals.user = claims && profile ? { ...profile, claims, aal: typeof claims.aal === 'string' ? claims.aal : 'aal1' } : null;

  context.locals.lang = resolveLanguage({
    profile: profile?.lang ?? null,
    cookie: context.cookies.get(LANG_COOKIE)?.value ?? null,
    acceptLanguage: context.request.headers.get('accept-language'),
  });

  const { pathname, search } = context.url;
  const user = context.locals.user;
  if (!user && !isPublicPath(pathname)) {
    return context.redirect(signInPath(pathname + search), 303);
  }
  if (user && needsMfa(user) && !isAllowedBeforeMfa(pathname)) {
    return context.redirect(`/auth/mfa?next=${encodeURIComponent(pathname + search)}`, 303);
  }
  return next();
});
