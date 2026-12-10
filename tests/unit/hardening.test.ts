// Build step 14: security headers, rate-limit rules, and what the error log keeps.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { clean, newReference, plainPage } from '../../src/lib/errors';
import { documentPolicy, withSecurityHeaders } from '../../src/lib/security/headers';
import { clientIp, LIMITS, ruleFor } from '../../src/lib/security/rate-limit';
import { shouldPrefetchShellCounts } from '../../src/lib/shell';

describe('security headers (decision 62)', () => {
  it('every response gets them; HSTS only over HTTPS; signed-in pages are never cached', () => {
    const plain = withSecurityHeaders(new Response('x'), { https: false, personal: false });
    expect(plain.headers.get('x-content-type-options')).toBe('nosniff');
    expect(plain.headers.get('x-frame-options')).toBe('DENY');
    expect(plain.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(plain.headers.get('permissions-policy')).toContain('camera=()');
    expect(plain.headers.get('cross-origin-opener-policy')).toBe('same-origin');
    expect(plain.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(plain.headers.get('x-permitted-cross-domain-policies')).toBe('none');
    expect(plain.headers.get('strict-transport-security')).toBeNull();
    expect(plain.headers.get('cache-control')).toBeNull();
    const secure = withSecurityHeaders(new Response('x'), { https: true, personal: true });
    expect(secure.headers.get('strict-transport-security')).toContain('max-age=31536000');
    expect(secure.headers.get('cache-control')).toBe('private, no-store');
  });

  it('lets other sites show the logo, which emails load from the dashboard, and nothing else (decision 201)', () => {
    type Rule = { source: string; headers: { key: string; value: string }[] };
    const rules = (JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as { headers: Rule[] }).headers;
    // Vercel applies every rule whose source matches; here a source is a plain regular expression.
    const corp = (path: string) =>
      rules.filter((r) => new RegExp(`^${r.source}$`).test(path)).flatMap((r) => r.headers.filter((h) => h.key === 'Cross-Origin-Resource-Policy').map((h) => h.value));
    expect(corp('/brand/croissance-verte.png')).toEqual(['cross-origin']);
    for (const path of ['/', '/executive', '/sign-in', '/tour/tour-en.mp4', '/guides/user-guide-en.pdf', '/favicon.svg', '/branding']) {
      expect(corp(path)).toEqual(['same-origin']);
    }
  });

  it('works on responses whose headers cannot change (redirects)', () => {
    const out = withSecurityHeaders(Response.redirect('http://localhost/x', 303), { https: false, personal: false });
    expect(out.status).toBe(303);
    expect(out.headers.get('location')).toBe('http://localhost/x');
    expect(out.headers.get('x-frame-options')).toBe('DENY');
  });

  it('a standalone document may use only its own style, by hash', () => {
    const policy = documentPolicy('<html><style>body{color:red}</style><p>x</p></html>');
    expect(policy).toContain("default-src 'none'");
    expect(policy).toMatch(/style-src 'sha256-[A-Za-z0-9+/=]+'/);
    expect(policy).not.toContain('unsafe-inline');
    expect(documentPolicy('<p>no style</p>')).toContain("style-src 'none'");    // Images only from inside the file itself (the programme's logo, decision 186), never fetched.
    expect(policy).toContain('img-src data:;');
    expect(policy).not.toMatch(/img-src[^;]*(https?:|'self'|\*)/);
  });
});

describe('rate limits (decision 63)', () => {
  afterEach(() => {
    delete process.env['TRUST_PROXY'];
  });

  it('only sending counts, never reading', () => {
    expect(ruleFor('POST', '/sign-in')?.limit).toBe(LIMITS.signInIp);
    // Shared office/workshop NAT IP: 50 people signing in together must never lock each other out.
    expect(LIMITS.signInIp.limit).toBeGreaterThanOrEqual(50);
    expect(LIMITS.verify.limit).toBeGreaterThanOrEqual(50);
    expect(LIMITS.signInEmail.limit).toBe(5);
    // Authenticator codes are counted per account; opening a link per network address.
    expect(ruleFor('POST', '/auth/mfa')).toMatchObject({ limit: LIMITS.mfa, by: 'user' });
    expect(ruleFor('POST', '/auth/confirm')).toMatchObject({ limit: LIMITS.verify, by: 'ip' });
    expect(ruleFor('POST', '/api/lang')).toMatchObject({ limit: LIMITS.lang, by: 'ip' });
    expect(ruleFor('POST', '/records/decision/new')).toMatchObject({ limit: LIMITS.submit, by: 'user' });
    // Typing a risk or decision has its own count, apart from sending (decision 180).
    expect(ruleFor('POST', '/api/similar')).toMatchObject({ limit: LIMITS.similar, by: 'user' });
    expect(ruleFor('POST', '/records/risk/RK-001')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/pathway')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/api/uploads')?.limit).toBe(LIMITS.upload);
    expect(ruleFor('PATCH', '/api/uploads/abc')).toBeNull();
    expect(ruleFor('POST', '/api/evidence/receive')?.by).toBe('user');
    expect(ruleFor('POST', '/items/milestone/MS-101')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/approvals')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/approvals/6f1c2b0e-0000-4000-8000-000000000001')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/submissions/6f1c2b0e-0000-4000-8000-000000000001')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/evidence')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/on-behalf')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/reviews')?.limit).toBe(LIMITS.submit);
    expect(ruleFor('POST', '/admin/users/new')).toMatchObject({ limit: LIMITS.admin, by: 'user' });
    expect(ruleFor('POST', '/admin/jobs')).toMatchObject({ limit: LIMITS.admin, by: 'user' });
    expect(ruleFor('POST', '/admin/activity')).toMatchObject({ limit: LIMITS.admin, by: 'user' });
    expect(ruleFor('POST', '/account')).toMatchObject({ limit: LIMITS.preference, by: 'user' });
    expect(ruleFor('POST', '/api/tour')).toMatchObject({ limit: LIMITS.preference, by: 'user' });
    expect(ruleFor('POST', '/api/sidebar')).toMatchObject({ limit: LIMITS.preference, by: 'user' });
    expect(ruleFor('POST', '/api/jobs/daily')?.by).toBe('ip');
    for (const path of ['/executive', '/items/milestone/MS-101', '/sign-in', '/admin/users', '/approvals']) expect(ruleFor('GET', path)).toBeNull();
  });

  it('pre-fetches shell counts only on shell HTML GET pages that do not mutate counts', () => {
    for (const path of ['/home', '/executive', '/pathway', '/risks', '/governance', '/merl', '/portfolio', '/my-items', '/approvals', '/admin/jobs', '/admin/activity', '/admin/files']) {
      expect(shouldPrefetchShellCounts('GET', path), path).toBe(true);
      expect(shouldPrefetchShellCounts('POST', path), `POST ${path}`).toBe(false);
    }
    for (const path of [
      '/notices',
      '/healthz',
      '/sign-in',
      '/api/similar',
      '/auth/mfa',
      '/items/milestone/MS-001',
      '/records/risk/new',
      '/evidence/EV-001',
      '/reports/executive/download',
      '/reports/executive/pptx',
      '/reviews/1/download',
      '/approvals/1/file',
      '/uploads/template.xlsx',
      '/uploads/6f1c2b0e-0000-4000-8000-000000000001/gaps.csv',
      '/admin/activity.csv',
      '/admin/files.csv',
      '/admin/files/batch/6f1c2b0e-0000-4000-8000-000000000001',
      '/admin/files/publication/PUB-001',
    ]) {
      expect(shouldPrefetchShellCounts('GET', path), path).toBe(false);
    }
  });

  it('trusts a proxy address only when told to, and only the entry our own proxy added (PT-02)', () => {
    const request = (xff: string) => new Request('http://x/', { headers: { 'x-forwarded-for': xff } });
    expect(clientIp(request('203.0.113.7'), '10.0.0.1')).toBe('10.0.0.1');
    process.env['TRUST_PROXY'] = 'true';
    try {
      // One proxy (Vercel): the last entry is the address it saw.
      expect(clientIp(request('203.0.113.7'), '10.0.0.1')).toBe('203.0.113.7');
      // A caller who writes their own X-Forwarded-For only adds entries to the left: changing them changes nothing.
      expect(clientIp(request('198.51.100.1, 203.0.113.7'), '10.0.0.1')).toBe('203.0.113.7');
      expect(clientIp(request('192.0.2.99, 203.0.113.7'), '10.0.0.1')).toBe('203.0.113.7');
      // Two proxies of our own: the second entry from the end.
      process.env['TRUST_PROXY_HOPS'] = '2';
      expect(clientIp(request('198.51.100.1, 203.0.113.7, 10.0.0.5'), '10.0.0.1')).toBe('203.0.113.7');
      // Fewer entries than proxies, or no header: the connection's own address.
      expect(clientIp(request('203.0.113.7'), '10.0.0.1')).toBe('10.0.0.1');
      expect(clientIp(new Request('http://x/'), '10.0.0.1')).toBe('10.0.0.1');
      process.env['TRUST_PROXY_HOPS'] = 'nonsense';
      expect(clientIp(request('198.51.100.1, 203.0.113.7'), '10.0.0.1')).toBe('203.0.113.7');
    } finally {
      delete process.env['TRUST_PROXY'];
      delete process.env['TRUST_PROXY_HOPS'];
    }
  });
});

describe('the error log keeps nothing personal (decision 64)', () => {
  it('removes emails, tokens, keys and passwords in connection strings', () => {
    const text = clean(
      'failed for alice@example.com with Bearer abc.def.ghi and eyJhbGciOi.eyJzdWIiOi.c2ln on postgresql://postgres:secret@db:5432/x?sslmode=require key sb_secret_AbCdEf123',
    );
    expect(text).not.toMatch(/alice|secret@|eyJ|sb_secret|abc\.def/);
    expect(text).toContain('[email]');
    expect(text).toContain('//[credentials]@db:5432/x');
  });

  it('references are short and easy to read out', () => {
    expect(newReference()).toMatch(/^E-[A-HJ-NP-Z2-9]{6}$/);
  });

  it('the error page escapes what it shows and sets its own tight policy', async () => {
    const page = plainPage('en', 500, 'Oops <b>', 'Ref <script>');
    expect(page.status).toBe(500);
    const html = await page.text();
    expect(html).toContain('Oops &lt;b&gt;');
    expect(html).not.toContain('<script>');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
  });
});
