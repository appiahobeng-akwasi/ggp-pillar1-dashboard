import { defineMiddleware } from 'astro:middleware';
import { LANG_COOKIE, resolveLanguage } from './i18n';

// Sets the interface language for every request. From step 3 the signed-in
// user's profile (people.preferred_language) is passed as `profile` and wins.
export const onRequest = defineMiddleware((context, next) => {
  context.locals.lang = resolveLanguage({
    cookie: context.cookies.get(LANG_COOKIE)?.value ?? null,
    acceptLanguage: context.request.headers.get('accept-language'),
  });
  return next();
});
