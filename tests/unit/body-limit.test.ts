// Request body limits (decision 91): checked from Content-Length before anything is parsed.
import { describe, expect, it } from 'vitest';
import { bodyLimitFor, bodyWithinLimit, checkBody, FILE_FORM_LIMIT, FORM_LIMIT } from '../../src/lib/security/body-limit';

describe('bodyLimitFor', () => {
  it('reading has no limit', () => {
    expect(bodyLimitFor('GET', '/sign-in')).toBeNull();
    expect(bodyLimitFor('HEAD', '/api/lang')).toBeNull();
  });

  it('ordinary forms get the small limit, file forms the file limit, resumable uploads their own', () => {
    expect(bodyLimitFor('POST', '/api/lang')).toBe(FORM_LIMIT);
    expect(bodyLimitFor('POST', '/sign-in')).toBe(FORM_LIMIT);
    expect(bodyLimitFor('post', '/approvals/abc')).toBe(FORM_LIMIT);
    expect(bodyLimitFor('POST', '/uploads/new')).toBe(FILE_FORM_LIMIT);
    expect(bodyLimitFor('POST', '/uploads/0d6c2c1e-0000-4000-8000-000000000000')).toBe(FILE_FORM_LIMIT);
    expect(bodyLimitFor('POST', '/items/milestone/MS-101')).toBe(FILE_FORM_LIMIT);
    expect(bodyLimitFor('POST', '/pathway')).toBe(FILE_FORM_LIMIT);
    expect(bodyLimitFor('PATCH', '/api/uploads/incoming-abc')).toBeNull();
    expect(bodyLimitFor('POST', '/api/uploads')).toBeNull();
  });
});

describe('checkBody', () => {
  it('accepts a body within the limit', () => {
    expect(checkBody('POST', '/api/lang', '20')).toBe('ok');
    expect(checkBody('POST', '/api/lang', String(FORM_LIMIT))).toBe('ok');
  });

  it('refuses a body over the limit', () => {
    expect(checkBody('POST', '/api/lang', String(FORM_LIMIT + 1))).toBe('too_large');
    expect(checkBody('POST', '/uploads/new', String(FILE_FORM_LIMIT + 1))).toBe('too_large');
  });

  it('refuses a body of unknown length where a limit applies, never on reading', () => {
    expect(checkBody('POST', '/api/lang', null, 'chunked')).toBe('length_required');
    expect(checkBody('POST', '/api/lang', 'lots')).toBe('length_required');
    expect(checkBody('GET', '/api/lang', null)).toBe('ok');
    expect(checkBody('PATCH', '/api/uploads/x', null)).toBe('ok');
  });

  it('lets the scheduler call the jobs addresses with an empty POST (no Content-Length on Vercel)', () => {
    expect(checkBody('POST', '/api/jobs/tick', null)).toBe('ok');
    expect(checkBody('POST', '/api/jobs/daily', null)).toBe('ok');
    expect(checkBody('POST', '/api/jobs/daily', null, 'chunked')).toBe('ok');
    expect(checkBody('POST', '/admin/jobs', null, 'chunked')).toBe('length_required');
  });

  it('measures a post with neither header (Sign out on Vercel) instead of refusing it', () => {
    expect(checkBody('POST', '/auth/sign-out', null)).toBe('measure');
    expect(checkBody('POST', '/auth/sign-out', null, '')).toBe('measure');
    expect(checkBody('POST', '/auth/sign-out', '0')).toBe('ok');
    expect(checkBody('POST', '/auth/sign-out', null, 'chunked')).toBe('length_required');
    expect(checkBody('POST', '/api/jobs/daily', null)).toBe('ok');
  });
});

/** A request whose body arrives as a stream, with neither Content-Length nor Transfer-Encoding. */
function streamed(bytes: number, piece = 4096): Request {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= bytes) return controller.close();
      const size = Math.min(piece, bytes - sent);
      sent += size;
      controller.enqueue(new Uint8Array(size).fill(97));
    },
  });
  const request = new Request('http://x/auth/sign-out', { method: 'POST', body, duplex: 'half' } as RequestInit);
  expect(request.headers.get('content-length')).toBeNull();
  return request;
}

describe('bodyWithinLimit (a body of undeclared length, decision 126)', () => {
  it('lets an empty or small body through, and leaves it readable for the page', async () => {
    expect(await bodyWithinLimit(new Request('http://x/', { method: 'POST' }), FORM_LIMIT)).toBe(true);
    const small = streamed(1000);
    expect(await bodyWithinLimit(small, FORM_LIMIT)).toBe(true);
    expect((await small.text()).length).toBe(1000);
  });

  it('refuses a body over the limit, stopping as soon as it passes', async () => {
    expect(await bodyWithinLimit(streamed(FORM_LIMIT + 1), FORM_LIMIT)).toBe(false);
    // An endless body is not read to the end.
    expect(await bodyWithinLimit(streamed(Number.MAX_SAFE_INTEGER), FORM_LIMIT)).toBe(false);
  });
});
