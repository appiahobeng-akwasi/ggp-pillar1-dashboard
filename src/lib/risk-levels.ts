// Risk levels (spec 01 section 8): the band an inherent score falls in, and the risk register's
// address for one reform and one level (decision 194). Pure, so the pages and their tests share one
// definition. The bands are those of the heatmap: 15 and over high, 8 to 14 medium, under 8 low.

export const RISK_LEVELS = ['high', 'medium', 'low'] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/** The lowest and highest inherent score (likelihood times impact, 1 to 25) of each level. */
export const LEVEL_SCORES: Record<RiskLevel, readonly [number, number]> = { high: [15, 25], medium: [8, 14], low: [0, 7] };

/** The level of an inherent score, or null for a risk not scored yet. */
export function riskLevel(score: number | null): RiskLevel | null {
  if (score === null) return null;
  return score >= LEVEL_SCORES.high[0] ? 'high' : score >= LEVEL_SCORES.medium[0] ? 'medium' : 'low';
}

/** The level asked for in the address, or null (every level) for anything else. */
export function readRiskLevel(value: string | null): RiskLevel | null {
  return (RISK_LEVELS as readonly string[]).includes(value ?? '') ? (value as RiskLevel) : null;
}

/**
 * The risk register showing the open risks of one reform (or of every reform the reader may see),
 * of one level or of all. The register lists open and monitored risks unless asked otherwise, so
 * the link needs no status.
 */
export function riskRegisterHref(reform: string | null, level: RiskLevel | null = null): string {
  const query = new URLSearchParams();
  if (reform) query.set('reform', reform);
  if (level) query.set('level', level);
  const text = query.toString();
  return text ? `/risks?${text}` : '/risks';
}
