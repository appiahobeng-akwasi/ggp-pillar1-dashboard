// What each reform delivers and needs (decision 112): names as recorded, split and listed once.
import { describe, expect, it } from 'vitest';
import { namesFrom } from '../../src/lib/outlook';

describe('namesFrom', () => {
  it('splits on slash, semicolon and comma, keeps the first spelling, ignores case and blanks', () => {
    expect(namesFrom(['ANAT / MINAGRI / Ministry of Land Affairs', 'minagri', null, ''])).toEqual(['ANAT', 'MINAGRI', 'Ministry of Land Affairs']);
    expect(namesFrom(['CTO / FCDO', 'TBI / FCDO', 'Reform owners; MERL Lead'])).toEqual(['CTO', 'FCDO', 'TBI', 'Reform owners', 'MERL Lead']);
    expect(namesFrom([])).toEqual([]);
  });

  it('keeps a name that has a slash inside it whole', () => {
    // The revised scope records "institutions/associations": one name, not a second one called "associations".
    expect(namesFrom(['MINAGRI, Ministry of Fisheries and Livestock and relevant sector institutions/associations'])).toEqual([
      'MINAGRI',
      'Ministry of Fisheries and Livestock and relevant sector institutions/associations',
    ]);
    expect(namesFrom(['MINAGRI / relevant fisheries services', 'BCC /ARCA'])).toEqual(['MINAGRI', 'relevant fisheries services', 'BCC', 'ARCA']);
  });
});

import { progressStep, splitShared, type Benefit, type Outlook } from '../../src/lib/outlook';

const benefit = (code: string, value: number | null, scope: Benefit['scope'] = 'programme', target: number | null = 2): Benefit => ({
  code,
  name: { en: `Indicator ${code}`, fr: null },
  unit: 'count',
  targetY1: target,
  targetY1Text: null,
  value,
  periodEnd: value === null ? null : '2026-06-30',
  scope: value === null ? null : scope,
});
const reform = (reformId: string, benefits: Benefit[], consulted: string[], informed: string[]): Outlook => ({
  reformId,
  benefits,
  constraints: [],
  stakeholders: { leadInstitutions: [reformId], consulted, informed, risks: [] },
});

describe('splitShared (decision 118)', () => {
  const ra1 = reform('RA1', [benefit('O1.1', 0), benefit('O1.2', 4), benefit('O1.3', null)], ['CTO', 'FCDO', 'TBI'], ['PMU', 'SteerCo']);
  const ra2 = reform('RA2', [benefit('O1.1', 0), benefit('O1.2', 4), benefit('O2.3', null)], ['BCC', 'cto', 'FCDO'], ['PMU', 'SteerCo']);
  const ra3 = reform('RA3', [benefit('O1.1', 0), benefit('O1.2', 5, 'reform')], ['CTO', 'FCDO'], ['PMU']);

  it('says once what every reform shares, and keeps what is particular to each', () => {
    const { shared, reforms } = splitShared([ra1, ra2, ra3]);
    expect(shared.benefits.map((b) => b.code)).toEqual(['O1.1']);
    expect(shared.consulted).toEqual(['CTO', 'FCDO']);
    expect(shared.informed).toEqual(['PMU']);
    expect(reforms.map((r) => r.benefits.map((b) => b.code))).toEqual([['O1.2', 'O1.3'], ['O1.2', 'O2.3'], ['O1.2']]);
    expect(reforms[0]!.stakeholders.consulted).toEqual(['TBI']);
    expect(reforms[1]!.stakeholders.consulted).toEqual(['BCC']);
    expect(reforms[0]!.stakeholders.informed).toEqual(['SteerCo']);
  });

  it('shares nothing when one reform is shown', () => {
    const { shared, reforms } = splitShared([ra1]);
    expect(shared).toEqual({ benefits: [], consulted: [], informed: [] });
    expect(reforms).toEqual([ra1]);
  });
});

describe('progressStep', () => {
  it('gives the share of the Year 1 target in 5% steps, capped at 100', () => {
    expect(progressStep(benefit('A', 4, 'programme', 8))).toBe(50);
    expect(progressStep(benefit('A', 4, 'programme', 2))).toBe(100);
    expect(progressStep(benefit('A', 0, 'programme', 2))).toBe(0);
    expect(progressStep(benefit('A', 1, 'programme', 3))).toBe(35);
  });
  it('has no bar without a value or a target', () => {
    expect(progressStep(benefit('A', null))).toBeNull();
    expect(progressStep(benefit('A', 3, 'programme', null))).toBeNull();
  });
});
