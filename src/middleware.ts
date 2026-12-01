import type { APIContext, MiddlewareNext } from 'astro';
import { defineMiddleware } from 'astro:middleware';
import { LANG_COOKIE, resolveLanguage } from './i18n';
import { createAuth } from './lib/auth';
import { isAllowedBeforeMfa, isPublicPath, needsMfa, signInPath } from './lib/auth/access';
import { findProfile } from './lib/server-db';
import { logError, plainPage } from './lib/errors';
import { deliverTaggedEmails } from './lib/notices/tagged-send';
import { createMailer } from './lib/platform/smtp-email';
import { bodyLimitFor, bodyWithinLimit, checkBody, notAForm } from './lib/security/body-limit';
import { withSecurityHeaders } from './lib/security/headers';
import { allow, clientIp, ruleFor } from './lib/security/rate-limit';
import { accessFor, shellCounts, shouldPrefetchShellCounts } from './lib/shell';
import { t } from './i18n';
import { env } from './lib/env';

/** How many people's emails one form starts at most; the hourly tick sends the rest. */
const TAGGED_PER_REQUEST = 5;

/** Keeps background work alive on serverless hosts (Vercel waitUntil) without blocking the response. */
type VercelRequestContext = { get?: () => { waitUntil?: (promise: Promise<unknown>) => void } | undefined };
function runInBackground(promise: Promise<unknown>): void {
  const ctx = (globalThis as Record<symbol, VercelRequestContext | undefined>)[Symbol.for('@vercel/request-context')];
  const waitUntil = ctx?.get?.()?.waitUntil;
  if (typeof waitUntil === 'function') waitUntil(promise);
}

// For every request: who is signed in, which language to show, and whether they may open
// the page. The database still decides what they see (row-level security); this only
// sends people to the right page.
export const onRequest = defineMiddleware(async (context, next) => {
  let response: Response;
  try {
    response = await route(context, next);
  } catch (error) {
    // Any server error: logged with a reference; the person sees the reference, never the detail.
    const reference = await logError(
      { source: 'request', error, method: context.request.method, path: context.url.pathname, status: 500, userId: context.locals.user?.userId ?? null },
      createMailer(),
    );
    const lang = context.locals.lang ?? 'en';
    response = plainPage(lang, 500, t(lang, 'errors.server_title'), t(lang, 'errors.server_body', { reference }));
  }
  // A form a signed-in person sent may have named someone (an owner, an approver, an update
  // returned): start emailing them now rather than at the next hourly tick (decision 171). The
  // response does not wait for it, so a slow or broken mail server never holds up a form. Only
  // the newest notices of a few people are taken here; the hourly tick is the durable route and
  // sends the rest, including any send the host cut off (its claim lapses after 15 minutes).
  if (context.request.method === 'POST' && context.locals.user && response.status < 500) {
    const task = deliverTaggedEmails(createMailer(), { maxPeople: TAGGED_PER_REQUEST, recentMinutes: 10 }).catch((error) =>
      logError({ source: 'email', error, detail: { kind: 'tagged' } }),
    );
    runInBackground(task);
  }
  return withSecurityHeaders(response, { https: context.url.protocol === 'https:', personal: context.locals.user != null });
});

async function route(context: APIContext, next: MiddlewareNext): Promise<Response> {
  // Body size first (decision 91): nothing is parsed, not even the session, for a body that is
  // too large or of unknown length.
  let body = checkBody(context.request.method, context.url.pathname, context.request.headers.get('content-length'), context.request.headers.get('transfer-encoding'));
  if (body === 'measure') body = (await bodyWithinLimit(context.request, bodyLimitFor(context.request.method, context.url.pathname)!)) ? 'ok' : 'too_large';
  if (body !== 'ok') {
    const lang = resolveLanguage({ profile: null, cookie: context.cookies.get(LANG_COOKIE)?.value ?? null, acceptLanguage: context.request.headers.get('accept-language') });
    const status = body === 'too_large' ? 413 : 411;
    return plainPage(lang, status, t(lang, 'errors.too_large_title'), t(lang, body === 'too_large' ? 'errors.too_large_body' : 'errors.length_required_body'));
  }

  if (notAForm(context.request.method, context.url.pathname, context.request.headers.get('content-type'))) {
    const lang = resolveLanguage({ profile: null, cookie: context.cookies.get(LANG_COOKIE)?.value ?? null, acceptLanguage: context.request.headers.get('accept-language') });
    return plainPage(lang, 415, t(lang, 'errors.not_a_form_title'), t(lang, 'errors.not_a_form_body'));
  }

  const auth = createAuth(context.cookies, context.request);
  context.locals.auth = auth;

  const session = auth.session
    ? await auth.session()
    : await (async () => {
        const claims = await auth.claims();
        const profile = claims ? await findProfile(claims.sub) : null;
        return claims && profile ? { claims, profile } : null;
      })();
  const profile = session?.profile ?? null;
  context.locals.user = session ? { ...session.profile, claims: session.claims, aal: typeof session.claims.aal === 'string' ? session.claims.aal : 'aal1' } : null;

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

  // Rate limits (decision 63): only on sending, never on reading.
  const rule = ruleFor(context.request.method, pathname);
  const ip = clientIp(context.request, context.clientAddress);
  const exempt = rule?.by === 'ip' && env.rateLimitIpExempt.includes(ip);
  if (rule && !exempt) {
    const key = rule.by === 'user' && user ? user.userId : ip;
    if (!(await allow(rule.limit, key))) {
      console.warn(JSON.stringify({ level: 'warn', at: new Date().toISOString(), event: 'rate_limited', bucket: rule.limit.bucket, path: pathname }));
      const lang = context.locals.lang;
      const minutes = Math.ceil(rule.limit.windowSeconds / 60);
      const wantsJson = (context.request.headers.get('accept') ?? '').includes('application/json') || pathname.startsWith('/api/');
      const response = wantsJson
        ? Response.json({ ok: false, reason: 'rate_limited' }, { status: 429 })
        : plainPage(lang, 429, t(lang, 'errors.too_many_title'), t(lang, 'errors.too_many_body', { minutes }));
      response.headers.set('retry-after', String(rule.limit.windowSeconds));
      return response;
    }
  }

  // Start shell counts in parallel with the page loader so Base.astro never adds a sequential DB waterfall.
  if (user && !needsMfa(user) && shouldPrefetchShellCounts(context.request.method, pathname)) {
    const counts = shellCounts(user.claims, accessFor(user.role));
    counts.catch(() => undefined);
    context.locals.shellCounts = counts;
  }

  return next();
}
