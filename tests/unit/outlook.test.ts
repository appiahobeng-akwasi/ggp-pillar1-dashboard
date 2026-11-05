// What each reform delivers and needs (decision 112): names as recorded, split and listed once.
import { describe, expect, it } from 'vitest';
import { namesFrom } from '../../src/lib/outlook';

describe('namesFrom', () => {
  it('splits on slash, semicolon and comma, keeps the first spelling, ignores case and blanks', () => {
    expect(namesFrom(['ANAT / MINAGRI / Ministry of Land Affairs', 'minagri', null, ''])).toEqual(['ANAT', 'MINAGRI', 'Ministry of Land Affairs']);
    expect(namesFrom(['CTO / FCDO', 'TBI / FCDO', 'Reform owners; MERL Lead'])).toEqual(['CTO', 'FCDO', 'TBI', 'Reform owners', 'MERL Lead']);
    expect(namesFrom([])).toEqual([]);
  });
});
