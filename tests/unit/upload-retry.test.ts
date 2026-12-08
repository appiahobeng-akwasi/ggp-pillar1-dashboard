// Resumable uploads: when to try again, and the store set-up that lets a file over 5 MB arrive.
import { describe, expect, it } from 'vitest';
import { MAX_EVIDENCE_BYTES } from '../../src/lib/evidence/sniff';
import { UPLOAD_PART_BYTES } from '../../src/lib/evidence/tus';
import { MAX_CLASHES, retryRule, tooLarge } from '../../src/scripts/upload-retry';

describe('upload retry rule', () => {
  it('waits for a lost connection and a server fault', () => {
    const mayRetry = retryRule();
    for (const status of [0, 500, 502, 503]) expect(mayRetry(status)).toBe(true);
  });

  it('does not send a refused file again', () => {
    const mayRetry = retryRule();
    for (const status of [400, 401, 403, 413, 415]) expect(mayRetry(status)).toBe(false);
  });

  it('gives up on a clash over the offset after a few tries, so the page never retries for ever', () => {
    const mayRetry = retryRule();
    for (let i = 0; i < MAX_CLASHES; i++) expect(mayRetry(409)).toBe(true);
    expect(mayRetry(409)).toBe(false);
    expect(mayRetry(423)).toBe(false);
  });

  it('counts clashes for each upload on its own', () => {
    const first = retryRule();
    for (let i = 0; i <= MAX_CLASHES; i++) first(409);
    expect(retryRule()(409)).toBe(true);
  });

  it('knows a file over the limit before it is sent', () => {
    expect(tooLarge(MAX_EVIDENCE_BYTES, MAX_EVIDENCE_BYTES)).toBe(false);
    expect(tooLarge(MAX_EVIDENCE_BYTES + 1, MAX_EVIDENCE_BYTES)).toBe(true);
  });
});

describe('upload store', () => {
  it('keeps a file as one part, since the file store lists parts without their sizes', () => {
    // With a smaller part, the first full part made every later request a 409 and no file over
    // 5 MB could be sent (tests/e2e/update-card.spec.ts sends one).
    expect(UPLOAD_PART_BYTES).toBeGreaterThanOrEqual(MAX_EVIDENCE_BYTES);
  });
});
