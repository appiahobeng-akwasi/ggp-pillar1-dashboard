// Append-only access event logging (decisions 215 and 221).
//
// Records sign-ins (successful and refused), multi-factor checks, sign-outs, file opens,
// previews and exports through the server-only log_access_event() function. Addresses are
// shortened to /24 (IPv4) or /48 (IPv6), user agents to browser and OS family (at most 60
// characters), and refused emails to a SHA-256 hash.
//
// Risk-tiered failure handling (NIST SP 800-53 AU-5, decision 221): logAccess() always records
// failures in error_log and returns boolean (true = recorded, false = failed). Authentication
// events and public/external evidence fail open so users are never locked out; restricted and
// internal files, unapproved uploads, bulk batches, publications and admin CSV exports fail
// closed (HTTP 503) so sensitive records are never served without an audit entry.
import { createHash } from 'node:crypto';
import { t, type Lang } from '../../i18n';
import { logError } from '../errors';
import { inServerTransaction } from '../server-db';
import { clientIp } from './rate-limit';

export const ACCESS_EVENT_TYPES = [
  'sign_in',
  'sign_in_refused',
  'sign_in_link_invalid',
  'mfa_passed',
  'mfa_failed',
  'sign_out',
  'file_open',
  'file_preview',
  'export',
] as const;

export type AccessEventType = (typeof ACCESS_EVENT_TYPES)[number];

export type AccessEventInput = {
  eventType: AccessEventType;
  userId?: string | null;
  emailHash?: string | null;
  objectType?: string | null;
  objectId?: string | null;
  detail?: Record<string, unknown> | null;
};

/** SHA-256 hex digest of a lower-cased email address, matching rate-limit.ts. */
export function hashEmail(email: string): string {
  return createHash('sha256').update(email.trim().toLowerCase(), 'utf8').digest('hex');
}

function parseIpv4(text: string): [number, number, number, number] | null {
  const parts = text.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0]!, nums[1]!, nums[2]!, nums[3]!];
}

function parseIpv6(text: string): number[] | null {
  if (!text.includes(':')) return null;
  const doubleColons = text.split('::');
  if (doubleColons.length > 2) return null;

  const parseSide = (side: string, allowIpv4Tail: boolean): number[] | null => {
    if (side === '') return [];
    const tokens = side.split(':');
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i]!;
      if (allowIpv4Tail && i === tokens.length - 1 && token.includes('.')) {
        const v4 = parseIpv4(token);
        if (!v4) return null;
        out.push((v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]);
        continue;
      }
      if (!/^[0-9a-fA-F]{1,4}$/.test(token)) return null;
      out.push(Number.parseInt(token, 16));
    }
    return out;
  };

  if (doubleColons.length === 1) {
    const groups = parseSide(doubleColons[0]!, true);
    return groups && groups.length === 8 ? groups : null;
  }
  const left = parseSide(doubleColons[0]!, false);
  const right = parseSide(doubleColons[1]!, true);
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

/** Formats the first 3 hextets of an IPv6 address as a canonical RFC 5952 /48 CIDR prefix. */
function formatIpv6Prefix48(groups: number[]): string {
  const prefix = [groups[0]!, groups[1]!, groups[2]!, 0, 0, 0, 0, 0];
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;
  for (let i = 0; i < 8; i++) {
    if (prefix[i] === 0) {
      if (curStart === -1) curStart = i;
      curLen += 1;
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }
  const hex = (n: number) => n.toString(16);
  if (bestLen < 2) return `${prefix.map(hex).join(':')}/48`;
  const before = prefix.slice(0, bestStart).map(hex).join(':');
  const after = prefix.slice(bestStart + bestLen).map(hex).join(':');
  return `${before}::${after}/48`;
}

/**
 * Shortens a client IP address for data minimisation: IPv4 to /24 (41.243.12.0/24) and IPv6
 * to /48 (2001:db8:85a3::/48). IPv4-mapped IPv6 addresses (::ffff:a.b.c.d) unwrap to IPv4 /24.
 * Returns null for missing or invalid addresses.
 */
export function shortenIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (!value || value.toLowerCase() === 'unknown') return null;

  // Strip bracketed IPv6 with optional port: [2001:db8::1]:443
  const bracketed = /^\[([^\]]+)\](?::\d+)?$/.exec(value);
  if (bracketed) {
    value = bracketed[1]!;
  } else if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(value)) {
    // Strip optional port from IPv4: 41.243.12.99:54321
    value = value.slice(0, value.lastIndexOf(':'));
  }

  // Strip IPv6 zone identifier: fe80::1%en0
  const zoneIndex = value.indexOf('%');
  if (zoneIndex !== -1) value = value.slice(0, zoneIndex);

  const v4 = parseIpv4(value);
  if (v4) return `${v4[0]}.${v4[1]}.${v4[2]}.0/24`;

  const v6 = parseIpv6(value);
  if (!v6) return null;

  // IPv4-mapped IPv6 (::ffff:0:0/96): unwrap back to IPv4 /24.
  const isMappedV4 = v6[0] === 0 && v6[1] === 0 && v6[2] === 0 && v6[3] === 0 && v6[4] === 0 && v6[5] === 0xffff;
  if (isMappedV4) {
    const a = (v6[6]! >> 8) & 0xff;
    const b = v6[6]! & 0xff;
    const c = (v6[7]! >> 8) & 0xff;
    return `${a}.${b}.${c}.0/24`;
  }

  return formatIpv6Prefix48(v6);
}

const MAX_UA_LENGTH = 60;

/**
 * Reduces a User-Agent header to browser and operating system family only (for example
 * "Chrome 131 / Android"), dropping device model names and build details, at most 60 characters.
 */
export function shortenUserAgent(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const ua = raw.trim();
  if (!ua) return null;

  const browser = detectBrowser(ua);
  const os = detectOs(ua);
  const label = browser && os ? `${browser} / ${os}` : (browser ?? os ?? 'Other');
  return label.slice(0, MAX_UA_LENGTH);
}

function detectBrowser(ua: string): string | null {
  const match = (re: RegExp, name: string): string | null => {
    const m = re.exec(ua);
    return m ? (m[1] ? `${name} ${m[1]}` : name) : null;
  };
  return (
    match(/\b(?:Edg|EdgA|EdgiOS)\/(\d+)/, 'Edge') ??
    match(/\b(?:OPR|Opera)\/(\d+)/, 'Opera') ??
    match(/\bSamsungBrowser\/(\d+)/, 'Samsung Internet') ??
    match(/\b(?:Firefox|FxiOS)\/(\d+)/, 'Firefox') ??
    match(/\b(?:Chrome|CriOS)\/(\d+)/, 'Chrome') ??
    (/\bSafari\//.test(ua) ? (match(/\bVersion\/(\d+)/, 'Safari') ?? 'Safari') : null) ??
    match(/\bcurl\/(\d+)/i, 'curl')
  );
}

function detectOs(ua: string): string | null {
  if (/\bAndroid\b/i.test(ua)) return 'Android';
  if (/\b(?:iPhone|iPad|iPod|CPU iPhone OS|CPU OS)\b/i.test(ua)) return 'iOS';
  if (/\bCrOS\b/.test(ua)) return 'ChromeOS';
  if (/\bWindows\b/i.test(ua)) return 'Windows';
  if (/\b(?:Mac OS X|Macintosh)\b/i.test(ua)) return 'macOS';
  if (/\bLinux\b/i.test(ua)) return 'Linux';
  return null;
}

/**
 * True when an evidence item's access level requires a guaranteed audit log entry before the file
 * or preview is served (NIST SP 800-53 AU-5, decision 221). Public and external items fail open;
 * restricted, internal and unknown/missing classifications fail closed.
 */
export function requiresAuditBeforeServing(accessLevel: string | null | undefined): boolean {
  return accessLevel !== 'public' && accessLevel !== 'external';
}

/** Standard 503 response returned when a fail-closed file open or export cannot be audited. */
export function auditUnavailableResponse(lang: Lang): Response {
  return new Response(t(lang, 'errors.access_log_unavailable'), {
    status: 503,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

/**
 * Writes one row to access_events through the server-only log_access_event() function.
 * Returns true if recorded, or false after recording the failure in error_log so callers can
 * choose fail-open (auth, public/external files) or fail-closed (restricted/internal files and
 * admin CSV exports; decision 221).
 */
export async function logAccess(
  request: Request,
  clientAddress: string | undefined,
  event: AccessEventInput,
): Promise<boolean> {
  const ipPrefix = shortenIp(clientIp(request, clientAddress));
  const userAgent = shortenUserAgent(request.headers.get('user-agent'));
  const detail = event.detail ?? {};
  try {
    await inServerTransaction((db) =>
      db.query(
        'select log_access_event($1, $2, $3, $4, $5, $6::jsonb, $7, $8)',
        [
          event.eventType,
          event.userId ?? null,
          event.emailHash ?? null,
          event.objectType ?? null,
          event.objectId ?? null,
          JSON.stringify(detail),
          ipPrefix,
          userAgent,
        ],
      ),
    );
    return true;
  } catch (error) {
    let path: string | undefined;
    try {
      path = new URL(request.url).pathname;
    } catch {
      path = undefined;
    }
    await logError({
      source: 'request',
      error,
      method: request.method,
      ...(path ? { path } : {}),
      userId: event.userId ?? null,
      detail: { subsystem: 'access_log', eventType: event.eventType },
    });
    return false;
  }
}
