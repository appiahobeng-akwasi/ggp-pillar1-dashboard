// Rate limits on sign-in, uploads, sending updates and the scheduler address (spec 01 section 11,
// docs/04 section 6, decision 63). Counted in the database, so limits hold across several copies
// of the app. Keys are hashed before they are stored.
import { env } from '../env';
import { inServerTransaction } from '../server-db';

export type Limit = { bucket: string; limit: number; windowSeconds: number };

export const LIMITS = {
  /** Sign-in links asked for, per email address. A link lasts an hour, so five an hour is plenty,
   * and it keeps one address from using up the programme's hourly email allowance. */
  signInEmail: { bucket: 'sign_in_email', limit: 5, windowSeconds: 3600 },
  /** Sign-in links asked for, per network address (high enough for 50 staff sharing one office/workshop IP; signInEmail caps each address at 5/hour). */
  signInIp: { bucket: 'sign_in_ip', limit: 80, windowSeconds: 900 },
  /** Opening a sign-in link, per network address (an office or a workshop shares one address). */
  verify: { bucket: 'verify', limit: 100, windowSeconds: 900 },
  /** Authenticator codes tried, per account: guessing from many addresses gains nothing. */
  mfa: { bucket: 'mfa', limit: 10, windowSeconds: 900 },
  /** The language and theme switches, per network address: the forms open to everyone. */
  lang: { bucket: 'lang', limit: 60, windowSeconds: 900 },
  /** Starting an upload or checking an uploaded file, per person. */
  upload: { bucket: 'upload', limit: 60, windowSeconds: 3600 },
  /** Sending an update or a bulk upload's fixes, per person. */
  submit: { bucket: 'submit', limit: 120, windowSeconds: 3600 },
  /** Calls to the scheduler address, per network address. */
  jobs: { bucket: 'jobs', limit: 30, windowSeconds: 3600 },
  /** Looking for possible duplicates while a risk or decision is typed (decision 180), per person.
   * Its own count, so typing never uses up what is allowed for sending. */
  similar: { bucket: 'similar', limit: 300, windowSeconds: 3600 },
  /** Administrative changes (accounts, people, lists, schedules, invitations), per administrator. */
  admin: { bucket: 'admin', limit: 120, windowSeconds: 3600 },
  /** Signed-in preference updates (account settings, sidebar, tour), per person. */
  preference: { bucket: 'preference', limit: 60, windowSeconds: 900 },
} as const satisfies Record<string, Limit>;

type Rule = { method: string; path: RegExp; limit: Limit; by: 'user' | 'ip' };

/** Which requests count against which limit. Reading pages never does. */
export const RULES: Rule[] = [
  { method: 'POST', path: /^\/sign-in\/?$/, limit: LIMITS.signInIp, by: 'ip' },
  { method: 'POST', path: /^\/auth\/mfa\/?$/, limit: LIMITS.mfa, by: 'user' },
  { method: 'POST', path: /^\/auth\/confirm\/?$/, limit: LIMITS.verify, by: 'ip' },
  { method: 'POST', path: /^\/api\/(lang|theme)\/?$/, limit: LIMITS.lang, by: 'ip' },
  { method: 'POST', path: /^\/api\/(sidebar|tour)\/?$/, limit: LIMITS.preference, by: 'user' },
  { method: 'POST', path: /^\/account\/?$/, limit: LIMITS.preference, by: 'user' },
  { method: 'POST', path: /^\/api\/uploads\/?$/, limit: LIMITS.upload, by: 'user' },
  { method: 'POST', path: /^\/api\/(evidence|bulk)\/receive\/?$/, limit: LIMITS.upload, by: 'user' },
  { method: 'POST', path: /^\/uploads\/new\/?$/, limit: LIMITS.upload, by: 'user' },
  { method: 'POST', path: /^\/uploads\/workplan\/?$/, limit: LIMITS.upload, by: 'user' },
  { method: 'POST', path: /^\/items\/[a-z_]+\/[^/]+\/?$/, limit: LIMITS.submit, by: 'user' },
  { method: 'POST', path: /^\/uploads\/[0-9a-f-]{36}\/?$/, limit: LIMITS.submit, by: 'user' },
  // The on-screen forms for risks and decisions, and the stage-gate form on Pathway (each send
  // of a decision with actions also reserves a decision number).
  { method: 'POST', path: /^\/records\/[a-z_]+\/[^/]+\/?$/, limit: LIMITS.submit, by: 'user' },
  { method: 'POST', path: /^\/pathway\/?$/, limit: LIMITS.submit, by: 'user' },
  { method: 'POST', path: /^\/approvals(\/[0-9a-f-]{36})?\/?$/, limit: LIMITS.submit, by: 'user' },
  { method: 'POST', path: /^\/submissions\/[0-9a-f-]{36}\/?$/, limit: LIMITS.submit, by: 'user' },
  { method: 'POST', path: /^\/evidence\/?$/, limit: LIMITS.submit, by: 'user' },
  { method: 'POST', path: /^\/on-behalf\/?$/, limit: LIMITS.submit, by: 'user' },
  { method: 'POST', path: /^\/reviews(\/[^/]+)?\/?$/, limit: LIMITS.submit, by: 'user' },
  { method: 'POST', path: /^\/admin(\/.*)?$/, limit: LIMITS.admin, by: 'user' },
  { method: 'POST', path: /^\/api\/jobs\/[a-z_]+\/?$/, limit: LIMITS.jobs, by: 'ip' },
  { method: 'POST', path: /^\/api\/similar\/?$/, limit: LIMITS.similar, by: 'user' },
  // Reviewing and sending a change made on the Gantt chart (decision 206).
  { method: 'POST', path: /^\/api\/gantt\/?$/, limit: LIMITS.submit, by: 'user' },
];

export function ruleFor(method: string, path: string): Rule | null {
  return RULES.find((r) => r.method === method && r.path.test(path)) ?? null;
}

/**
 * The client's network address. Behind a proxy or load balancer set TRUST_PROXY=true so the
 * address it reports is used instead of the proxy's own. Each proxy appends the address it
 * received the request from to X-Forwarded-For, and anything to the left of that can be written
 * by the caller. So the address is the entry our own outermost proxy added: the last one with a
 * single proxy (Vercel), or TRUST_PROXY_HOPS entries from the end (pen test PT-02).
 */
export function clientIp(request: Request, socketAddress: string | undefined): string {
  if (env.trustProxy) {
    const chain = (request.headers.get('x-forwarded-for') ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const forwarded = chain[chain.length - env.trustProxyHops];
    if (forwarded) return forwarded;
  }
  return socketAddress ?? 'unknown';
}

/** Counts one try; true if it is within the limit. */
export async function allow(limit: Limit, key: string): Promise<boolean> {
  return inServerTransaction(async (db) => {
    const { rows } = await db.query<{ ok: boolean }>('select hit_rate_limit($1, $2, $3, $4) as ok', [limit.bucket, key, limit.limit, limit.windowSeconds]);
    return rows[0]?.ok !== false;
  });
}
