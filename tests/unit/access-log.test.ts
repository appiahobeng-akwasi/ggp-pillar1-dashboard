// Unit tests for access logging helpers (decision 215): IP shortening, user-agent shortening,
// email hashing and fail-open error handling.
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

const queryMock = vi.fn();
const logErrorMock = vi.fn();

vi.mock('../../src/lib/server-db', () => ({
  inServerTransaction: async (fn: (db: { query: typeof queryMock }) => Promise<unknown>) => fn({ query: queryMock }),
}));

vi.mock('../../src/lib/errors', () => ({
  logError: (...args: unknown[]) => logErrorMock(...args),
}));

const {
  auditUnavailableResponse,
  hashEmail,
  logAccess,
  requiresAuditBeforeServing,
  shortenIp,
  shortenUserAgent,
} = await import('../../src/lib/security/access-log');

describe('shortenIp (data minimisation)', () => {
  it('truncates IPv4 addresses to /24', () => {
    expect(shortenIp('41.243.12.99')).toBe('41.243.12.0/24');
    expect(shortenIp('10.0.0.1')).toBe('10.0.0.0/24');
    expect(shortenIp('127.0.0.1')).toBe('127.0.0.0/24');
    expect(shortenIp(' 192.168.1.254 ')).toBe('192.168.1.0/24');
    expect(shortenIp('41.243.12.99:54321')).toBe('41.243.12.0/24');
  });

  it('unwraps IPv4-mapped IPv6 addresses to IPv4 /24', () => {
    expect(shortenIp('::ffff:41.243.12.99')).toBe('41.243.12.0/24');
    expect(shortenIp('::FFFF:127.0.0.1')).toBe('127.0.0.0/24');
    expect(shortenIp('0:0:0:0:0:ffff:10.20.30.40')).toBe('10.20.30.0/24');
    // 41.243.12.99 in hex is 29f3:0c63.
    expect(shortenIp('::ffff:29f3:0c63')).toBe('41.243.12.0/24');
  });

  it('truncates IPv6 addresses to canonical /48', () => {
    expect(shortenIp('2001:0db8:85a3:0000:0000:8a2e:0370:7334')).toBe('2001:db8:85a3::/48');
    expect(shortenIp('2001:db8::1')).toBe('2001:db8::/48');
    expect(shortenIp('2001:0:1:2::3')).toBe('2001:0:1::/48');
    expect(shortenIp('fe80::1%en0')).toBe('fe80::/48');
    expect(shortenIp('::1')).toBe('::/48');
    expect(shortenIp('[2001:db8:abcd:ef01::1]:443')).toBe('2001:db8:abcd::/48');
  });

  it('returns null for missing, unknown or invalid values', () => {
    expect(shortenIp(null)).toBeNull();
    expect(shortenIp(undefined)).toBeNull();
    expect(shortenIp('')).toBeNull();
    expect(shortenIp('   ')).toBeNull();
    expect(shortenIp('unknown')).toBeNull();
    expect(shortenIp('999.1.2.3')).toBeNull();
    expect(shortenIp('1.2.3')).toBeNull();
    expect(shortenIp('01.2.3.4')).toBeNull();
    expect(shortenIp('2001:::1')).toBeNull();
    expect(shortenIp('not-an-ip')).toBeNull();
  });
});

describe('shortenUserAgent (browser and OS family, <= 60 chars)', () => {
  it('extracts browser and OS family while stripping device models and build details', () => {
    const androidChrome =
      'Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.104 Mobile Safari/537.36';
    expect(shortenUserAgent(androidChrome)).toBe('Chrome 131 / Android');
    expect(shortenUserAgent(androidChrome)).not.toContain('SM-A145F');

    expect(
      shortenUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Safari 18 / iOS');

    expect(
      shortenUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
      ),
    ).toBe('Chrome 131 / iOS');

    expect(
      shortenUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
      ),
    ).toBe('Edge 131 / Windows');

    expect(shortenUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('Firefox 133 / macOS');
    expect(shortenUserAgent('Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0')).toBe('Firefox 128 / Linux');
    expect(
      shortenUserAgent(
        'Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe('Samsung Internet 27 / Android');
    expect(
      shortenUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0',
      ),
    ).toBe('Opera 115 / Windows');
    expect(
      shortenUserAgent('Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'),
    ).toBe('Chrome 131 / ChromeOS');
    expect(shortenUserAgent('curl/8.7.1')).toBe('curl 8');
  });

  it('handles empty and unrecognised user agents and caps length at 60 characters', () => {
    expect(shortenUserAgent(null)).toBeNull();
    expect(shortenUserAgent(undefined)).toBeNull();
    expect(shortenUserAgent('')).toBeNull();
    expect(shortenUserAgent('   ')).toBeNull();
    expect(shortenUserAgent('CustomInternalMonitor/1.0')).toBe('Other');
    const long = `Mozilla/5.0 (Linux; Android 14) Chrome/${'9'.repeat(80)}`;
    expect((shortenUserAgent(long) ?? '').length).toBeLessThanOrEqual(60);
  });
});

describe('hashEmail', () => {
  it('hashes the trimmed lower-cased email with SHA-256 and never exposes the address', () => {
    const expected = createHash('sha256').update('person@example.org', 'utf8').digest('hex');
    expect(hashEmail('  Person@Example.ORG ')).toBe(expected);
    expect(hashEmail('person@example.org')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashEmail('person@example.org')).not.toContain('person');
  });
});

describe('logAccess', () => {
  afterEach(() => {
    queryMock.mockReset();
    logErrorMock.mockReset();
    delete process.env['TRUST_PROXY'];
  });

  it('shortens IP via clientIp() and UA before calling log_access_event', async () => {
    process.env['TRUST_PROXY'] = 'true';
    queryMock.mockResolvedValue({ rows: [{ log_access_event: 1 }] });
    const req = new Request('https://ggpdashboard.org/evidence/EV-001', {
      headers: {
        'x-forwarded-for': '198.51.100.1, 41.243.12.77',
        'user-agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0.0.0 Mobile Safari/537.36',
      },
    });

    const ok = await logAccess(req, '10.0.0.1', {
      eventType: 'file_open',
      userId: '11111111-1111-4111-8111-111111111111',
      objectType: 'evidence',
      objectId: 'EV-001',
      detail: { label: 'Decree', inline: false },
    });
    expect(ok).toBe(true);

    expect(queryMock).toHaveBeenCalledTimes(1);
    const [sql, params] = queryMock.mock.calls[0]!;
    expect(sql).toContain('log_access_event');
    expect(params).toEqual([
      'file_open',
      '11111111-1111-4111-8111-111111111111',
      null,
      'evidence',
      'EV-001',
      JSON.stringify({ label: 'Decree', inline: false }),
      '41.243.12.0/24',
      'Chrome 131 / Android',
    ]);
    expect(logErrorMock).not.toHaveBeenCalled();
  });

  it('returns false and records the failure in error_log without throwing when logging fails', async () => {
    queryMock.mockRejectedValue(new Error('connection reset'));
    logErrorMock.mockResolvedValue('E-TEST01');
    const req = new Request('https://ggpdashboard.org/auth/confirm', { method: 'POST' });

    await expect(logAccess(req, '41.243.12.77', { eventType: 'sign_in', userId: '11111111-1111-4111-8111-111111111111' })).resolves.toBe(false);

    expect(logErrorMock).toHaveBeenCalledTimes(1);
    expect(logErrorMock.mock.calls[0]![0]).toMatchObject({
      source: 'request',
      method: 'POST',
      path: '/auth/confirm',
      userId: '11111111-1111-4111-8111-111111111111',
      detail: { subsystem: 'access_log', eventType: 'sign_in' },
    });
  });
});

describe('risk-tiered audit enforcement (decision 221)', () => {
  it('fails closed on restricted, internal and unknown classifications, and fails open on public/external', () => {
    expect(requiresAuditBeforeServing('restricted')).toBe(true);
    expect(requiresAuditBeforeServing('internal')).toBe(true);
    expect(requiresAuditBeforeServing(null)).toBe(true);
    expect(requiresAuditBeforeServing(undefined)).toBe(true);
    expect(requiresAuditBeforeServing('')).toBe(true);
    expect(requiresAuditBeforeServing('public')).toBe(false);
    expect(requiresAuditBeforeServing('external')).toBe(false);
  });

  it('builds a translated non-cacheable 503 response when audit logging is unavailable', async () => {
    const enRes = auditUnavailableResponse('en');
    expect(enRes.status).toBe(503);
    expect(enRes.headers.get('cache-control')).toBe('no-store');
    expect(await enRes.text()).toContain('could not record access');

    const frRes = auditUnavailableResponse('fr');
    expect(frRes.status).toBe(503);
    expect(await frRes.text()).toContain("Impossible d'enregistrer");
  });
});
