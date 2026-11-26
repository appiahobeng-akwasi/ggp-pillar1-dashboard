// Security review of 9 Nov 2026 (decision 127): the small checks that keep crafted requests from
// becoming server errors, and the rule that only an emailed-link session counts.
import { describe, expect, it } from 'vitest';
import { maySend } from '../../src/lib/auth/access';
import { isUuid, MAX_PAGE, pageNumber, safeReturnPath } from '../../src/lib/http';
import { isRunDate } from '../../src/lib/jobs/run';
import { escape } from '../../src/lib/jobs/messages';
import { startedByEmailLink } from '../../src/lib/platform/supabase-auth';
import { notAForm } from '../../src/lib/security/body-limit';

describe('only a session started by an emailed link counts', () => {
  it('accepts the link step, with or without the authenticator step', () => {
    expect(startedByEmailLink({ sub: 'x', amr: [{ method: 'otp', timestamp: 1 }] })).toBe(true);
    expect(startedByEmailLink({ sub: 'x', amr: [{ method: 'otp', timestamp: 1 }, { method: 'totp', timestamp: 2 }] })).toBe(true);
    expect(startedByEmailLink({ sub: 'x', amr: ['otp'] })).toBe(true);
  });

  it('refuses a password session, an authenticator step alone, and a token that does not say', () => {
    expect(startedByEmailLink({ sub: 'x', amr: [{ method: 'password', timestamp: 1 }] })).toBe(false);
    expect(startedByEmailLink({ sub: 'x', amr: [{ method: 'password', timestamp: 1 }, { method: 'totp', timestamp: 2 }] })).toBe(false);
    expect(startedByEmailLink({ sub: 'x', amr: [] })).toBe(false);
    expect(startedByEmailLink({ sub: 'x' })).toBe(false);
    expect(startedByEmailLink({ sub: 'x', amr: 'otp' })).toBe(false);
  });
});

describe('addresses and IDs from a request', () => {
  it('a return path is printable ASCII on this site, or the home page', () => {
    expect(safeReturnPath('/pathway?reform=RA1&q=d%C3%A9cret')).toBe('/pathway?reform=RA1&q=d%C3%A9cret');
    expect(safeReturnPath('/☃')).toBe('/');
    expect(safeReturnPath('/a b')).toBe('/');
    expect(safeReturnPath('//evil.example')).toBe('/');
    expect(safeReturnPath('https://evil.example')).toBe('/');
  });

  it('a UUID is a real one', () => {
    expect(isUuid('6f1c2b0e-0000-4000-8000-000000000001')).toBe(true);
    expect(isUuid('------------------------------------')).toBe(false);
    expect(isUuid('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).toBe(false);
    expect(isUuid(null)).toBe(false);
  });

  it('a page number is at least 1 and never past the limit', () => {
    expect(pageNumber(null)).toBe(1);
    expect(pageNumber('3')).toBe(3);
    expect(pageNumber('0')).toBe(1);
    expect(pageNumber('-4')).toBe(1);
    expect(pageNumber('abc')).toBe(1);
    expect(pageNumber('99999999999999999999999')).toBe(MAX_PAGE);
  });

  it('a run date is a real calendar date', () => {
    expect(isRunDate('2026-11-09')).toBe(true);
    expect(isRunDate('2026-02-31')).toBe(false);
    expect(isRunDate('2026-13-01')).toBe(false);
    expect(isRunDate('09/11/2026')).toBe(false);
  });
});

describe('page forms take form posts only', () => {
  const form = 'application/x-www-form-urlencoded';
  it('refuses JSON or nothing where a form is expected', () => {
    expect(notAForm('POST', '/api/lang', 'application/json')).toBe(true);
    expect(notAForm('POST', '/sign-in', null)).toBe(true);
    expect(notAForm('POST', '/items/milestone/MS-001', 'text/plain')).toBe(true);
  });

  it('accepts forms, reading, the addresses that take JSON or bytes, and an empty sign-out', () => {
    expect(notAForm('POST', '/api/lang', form)).toBe(false);
    expect(notAForm('POST', '/items/milestone/MS-001', 'multipart/form-data; boundary=x')).toBe(false);
    expect(notAForm('GET', '/executive', null)).toBe(false);
    expect(notAForm('POST', '/api/evidence/receive', 'application/json')).toBe(false);
    expect(notAForm('POST', '/api/bulk/receive', 'application/json')).toBe(false);
    expect(notAForm('PATCH', '/api/uploads/abc', 'application/offset+octet-stream')).toBe(false);
    expect(notAForm('POST', '/api/uploads', null)).toBe(false);
    expect(notAForm('POST', '/api/jobs/tick', null)).toBe(false);
    expect(notAForm('POST', '/api/similar', 'application/json')).toBe(false);
    expect(notAForm('POST', '/api/similarity', 'application/json')).toBe(true);
    expect(notAForm('POST', '/auth/sign-out', null)).toBe(false);
  });
});

describe('who may upload, and what goes into an alert email', () => {
  it('viewers cannot upload files', () => {
    for (const role of ['super_admin', 'programme_admin', 'reform_lead', 'contributor', 'merl_officer']) expect(maySend({ role }), role).toBe(true);
    for (const role of ['viewer_internal', 'viewer_counterpart', 'unknown']) expect(maySend({ role }), role).toBe(false);
  });

  it('text typed by a person is escaped before it goes into an email', () => {
    expect(escape('<a href="https://evil.example">Sign in again</a> & more')).toBe('&lt;a href=&quot;https://evil.example&quot;&gt;Sign in again&lt;/a&gt; &amp; more');
  });
});
