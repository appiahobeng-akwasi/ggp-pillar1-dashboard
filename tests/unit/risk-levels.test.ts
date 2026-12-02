// Risk levels (spec 01 section 8) and the register's address for one reform and one level
// (decision 194): the bands of the heatmap, what the address may ask for, and the links built.
import { describe, expect, it } from 'vitest';
import { LEVEL_SCORES, readRiskLevel, riskLevel, riskRegisterHref, RISK_LEVELS } from '../../src/lib/risk-levels';

describe('risk levels', () => {
  it('15 and over is high, 8 to 14 medium, under 8 low, and an unscored risk has no level', () => {
    expect(riskLevel(25)).toBe('high');
    expect(riskLevel(15)).toBe('high');
    expect(riskLevel(14)).toBe('medium');
    expect(riskLevel(8)).toBe('medium');
    expect(riskLevel(7)).toBe('low');
    expect(riskLevel(1)).toBe('low');
    expect(riskLevel(null)).toBeNull();
  });

  it('the score ranges cover 1 to 25 with no gap and no overlap, and agree with the bands', () => {
    for (let score = 1; score <= 25; score += 1) {
      const holding = RISK_LEVELS.filter((l) => score >= LEVEL_SCORES[l][0] && score <= LEVEL_SCORES[l][1]);
      expect(holding).toEqual([riskLevel(score)]);
    }
  });

  it('reads only high, medium or low from the address; anything else means every level', () => {
    expect(readRiskLevel('high')).toBe('high');
    expect(readRiskLevel('medium')).toBe('medium');
    expect(readRiskLevel('low')).toBe('low');
    for (const bad of [null, '', 'HIGH', 'critical', "high' or 1=1", 'high ']) expect(readRiskLevel(bad)).toBeNull();
  });

  it('links to the register for a reform and a level, each only when given', () => {
    expect(riskRegisterHref(null)).toBe('/risks');
    expect(riskRegisterHref('RA1')).toBe('/risks?reform=RA1');
    expect(riskRegisterHref(null, 'high')).toBe('/risks?level=high');
    expect(riskRegisterHref('RA2', 'high')).toBe('/risks?reform=RA2&level=high');
    expect(riskRegisterHref('RA3', 'low')).toBe('/risks?reform=RA3&level=low');
  });
});
