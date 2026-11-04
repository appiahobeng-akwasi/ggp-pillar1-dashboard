// Geometry for the hand-drawn SVG charts (docs/08 v0.2 section 4). Pure functions, so the
// components stay thin and the maths is unit tested. No chart library (CLAUDE.md rule 9).

/** Chart gradients, light to deep. The same pairs as the --gradient-* tokens in tokens.css. */
export const PALETTE = {
  coral: ['#ff9b7a', '#e0453a'],
  sun: ['#ffd66e', '#f0971c'],
  leaf: ['#c2ec74', '#4fb548'],
  sky: ['#8db8ff', '#3a68dc'],
  emerald: ['#4fe0ad', '#008a63'],
} as const;
export type ChartColour = keyof typeof PALETTE;

export type RingPart = { value: number; colour: ChartColour };
export type RingSegment = {
  colour: ChartColour;
  /** Visible length along the ring, after the gap between segments. */
  length: number;
  /** Where the segment starts along the ring, from the top, clockwise. */
  offset: number;
  /** Gradient line in the SVG's coordinates: light at the start, deep at the end. */
  from: [number, number];
  to: [number, number];
};
export type Ring = { centre: number; radius: number; width: number; circumference: number; segments: RingSegment[] };

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * A ring of `size` pixels split into parts. Empty parts are left out; parts get a small gap
 * between them, and a lone part fills the ring. Segments over half the ring run their gradient
 * to their middle, so the start and end of the gradient line never meet.
 */
export function ring(size: number, parts: readonly RingPart[], widthShare = 0.15): Ring {
  const width = round(size * widthShare);
  const centre = size / 2;
  const radius = round(centre - width / 2 - 2);
  const circumference = 2 * Math.PI * radius;
  const shown = parts.filter((p) => p.value > 0);
  const total = shown.reduce((sum, p) => sum + p.value, 0);
  const gap = shown.length > 1 ? Math.min(circumference * 0.035, width * 0.9) : 0;
  const point = (along: number): [number, number] => {
    const angle = (along / circumference) * 2 * Math.PI - Math.PI / 2;
    return [round(centre + radius * Math.cos(angle)), round(centre + radius * Math.sin(angle))];
  };
  let at = 0;
  const segments = shown.map((p) => {
    const share = (p.value / total) * circumference;
    const length = Math.max(share - gap, 1);
    const segment: RingSegment = {
      colour: p.colour,
      length: round(length),
      offset: round(at),
      from: point(at),
      to: point(length > circumference / 2 ? at + length / 2 : at + length),
    };
    at += share;
    return segment;
  });
  return { centre, radius, width, circumference: round(circumference), segments };
}

/** A due bar's scale: a full bar is this many days or more (docs/08 section 4). */
export const DUE_SCALE_DAYS = 90;

/**
 * How much of the due bar to fill. Overdue items fill coral by days overdue; items still to
 * come fill emerald by days left. No due date, no bar.
 */
export function dueBar(daysOverdue: number, daysToDue: number | null, hasDueDate: boolean): { tone: 'overdue' | 'ahead'; share: number } | null {
  if (!hasDueDate) return null;
  if (daysOverdue > 0) return { tone: 'overdue', share: Math.min(daysOverdue, DUE_SCALE_DAYS) / DUE_SCALE_DAYS };
  const left = Math.max(daysToDue ?? 0, 0);
  return { tone: 'ahead', share: Math.min(left, DUE_SCALE_DAYS) / DUE_SCALE_DAYS };
}

/** The fixed colour and icon of a reform area (decision 74); anything else is programme-wide. */
export function reformTheme(reformId: string | null): { key: 'ra1' | 'ra2' | 'ra3' | 'programme'; icon: 'land' | 'coin' | 'sprout' | 'globe' } {
  switch (reformId) {
    case 'RA1':
      return { key: 'ra1', icon: 'land' };
    case 'RA2':
      return { key: 'ra2', icon: 'coin' };
    case 'RA3':
      return { key: 'ra3', icon: 'sprout' };
    default:
      return { key: 'programme', icon: 'globe' };
  }
}
