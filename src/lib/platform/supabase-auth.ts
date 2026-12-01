// Sign-in through Supabase Auth. The only file that talks to Supabase Auth (CLAUDE.md rule 7).
// Runs on the server only: the browser gets httpOnly session cookies and never sees a token.
import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import type { AstroCookies } from 'astro';
import { isLang } from '../../i18n';
import type { Auth, AuthClaims } from '../auth/types';
import { env } from '../env';
import { serverRead, type Profile } from '../server-db';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Was this session started by an emailed sign-in link? The dashboard signs people in no other
 * way, but Supabase's own API would also let anyone set a password on a listed email before its
 * owner first signs in, and then sign in with it. A session without the one-time-link step
 * (`otp` in the token's `amr` claim) is never accepted (decision 127). The database applies the
 * same rule in me(), for anyone calling Supabase's Data API directly. Adding another sign-in
 * method later (Google would be `oauth`) means accepting it here and in auth_method_allowed().
 */
export function startedByEmailLink(claims: AuthClaims): boolean {
  const amr = claims['amr'];
  if (!Array.isArray(amr)) return false;
  return amr.some((entry) => entry === 'otp' || (typeof entry === 'object' && entry !== null && (entry as { method?: unknown }).method === 'otp'));
}

/**
 * Is the session behind these claims still open? The token is checked by its signature alone,
 * so after signing out (which deletes the session) a copied token would keep working until it
 * expires. Every request therefore also looks the session up (pen test PT-01): one indexed read.
 * The same read closes a session that has not been used for a while (a browser left signed in
 * on a shared computer), sooner for administrators, and an administrator's session whose
 * authenticator app has since been reset: a reset must cut off every device (decision 127).
 */
async function sessionIsOpen(claims: AuthClaims): Promise<boolean> {
  const id = claims['session_id'];
  if (typeof id !== 'string' || !UUID.test(id) || !UUID.test(claims.sub)) return false;
  const rows = await serverRead<{ open: boolean }>(
    `select exists (
       select 1 from auth.sessions s
        where s.id = $1::uuid and s.user_id = $2::uuid
          and (s.not_after is null or s.not_after > now())
          and coalesce(s.refreshed_at at time zone 'UTC', s.created_at)
              > now() - make_interval(hours => case when s.aal::text = 'aal2' then $4::int else $3::int end)
          and (s.aal::text is distinct from 'aal2'
               or exists (select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status::text = 'verified'))) as open`,
    [id, claims.sub, env.sessionIdleHours, env.adminSessionIdleHours],
  );
  return rows[0]?.open === true;
}

/**
 * Checks that the session is still open AND loads the active app profile in one database round
 * trip (halving per-request auth DB latency while enforcing the exact same session and MFA rules).
 */
async function openSessionProfile(claims: AuthClaims): Promise<Profile | null> {
  const id = claims['session_id'];
  if (typeof id !== 'string' || !UUID.test(id) || !UUID.test(claims.sub)) return null;
  const rows = await serverRead<{
    user_id: string;
    person_id: string;
    app_role: string;
    mfa_required: boolean;
    email: string;
    full_name: string;
    preferred_language: string;
  }>(
    `select u.user_id, u.person_id, u.app_role, u.mfa_required, u.email, p.full_name, p.preferred_language
       from app_users u
       join people p on p.person_id = u.person_id
      where u.auth_user_id = $2::uuid and u.is_active
        and exists (
          select 1 from auth.sessions s
           where s.id = $1::uuid and s.user_id = $2::uuid
             and (s.not_after is null or s.not_after > now())
             and coalesce(s.refreshed_at at time zone 'UTC', s.created_at)
                 > now() - make_interval(hours => case when s.aal::text = 'aal2' then $4::int else $3::int end)
             and (s.aal::text is distinct from 'aal2'
                  or exists (select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status::text = 'verified')))`,
    [id, claims.sub, env.sessionIdleHours, env.adminSessionIdleHours],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    userId: row.user_id,
    personId: row.person_id,
    role: row.app_role,
    mfaRequired: row.mfa_required,
    email: row.email,
    name: row.full_name,
    lang: isLang(row.preferred_language) ? row.preferred_language : null,
  };
}

/** Session cookies are named sb-<project>-auth-token; no such cookie means signed out. */
export function hasSessionCookie(cookieHeader: string | null): boolean {
  return /(^|;\s*)sb-[^=]+-auth-token/.test(cookieHeader ?? '');
}

export function createSupabaseAuth(cookies: AstroCookies, request: Request): Auth {
  const cookieHeader = request.headers.get('cookie');
  const supabase = createServerClient(env.supabaseUrl, env.supabasePublishableKey, {
    auth: { flowType: 'pkce' },
    cookies: {
      getAll: () => parseCookieHeader(cookieHeader ?? '').map(({ name, value }) => ({ name, value: value ?? '' })),
      setAll: (toSet) => {
        for (const { name, value, options } of toSet) {
          cookies.set(name, value, { ...options, path: '/', httpOnly: true, sameSite: 'lax', secure: import.meta.env.PROD });
        }
      },
    },
  });

  return {
    async claims() {
      if (!hasSessionCookie(cookieHeader)) return null;
      const { data, error } = await supabase.auth.getClaims();
      if (error || !data?.claims?.sub) return null;
      const claims = data.claims as AuthClaims;
      return startedByEmailLink(claims) && (await sessionIsOpen(claims)) ? claims : null;
    },

    async session() {
      if (!hasSessionCookie(cookieHeader)) return null;
      const { data, error } = await supabase.auth.getClaims();
      if (error || !data?.claims?.sub) return null;
      const claims = data.claims as AuthClaims;
      if (!startedByEmailLink(claims)) return null;
      const profile = await openSessionProfile(claims);
      return profile ? { claims, profile } : null;
    },

    async sendSignInLink(email) {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true, emailRedirectTo: `${env.appBaseUrl}/auth/confirm` },
      });
      return !error;
    },

    async verifySignInLink(tokenHash) {
      const { data, error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
      if (error || !data.session) return null;
      const verified = await supabase.auth.getClaims();
      return (verified.data?.claims as AuthClaims | undefined) ?? null;
    },

    async signOut() {
      await supabase.auth.signOut({ scope: 'local' });
    },

    mfa: {
      async verifiedTotpFactor() {
        const { data } = await supabase.auth.mfa.listFactors();
        return data?.totp[0]?.id ?? null;
      },

      async enrolTotp() {
        const factors = await supabase.auth.mfa.listFactors();
        for (const factor of factors.data?.all ?? []) {
          if (factor.factor_type === 'totp' && factor.status === 'unverified') {
            await supabase.auth.mfa.unenroll({ factorId: factor.id });
          }
        }
        const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Component 1 dashboard' });
        if (error || !data) return null;
        return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
      },

      async verify(factorId, code) {
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
        return !error;
      },
    },
  };
}
