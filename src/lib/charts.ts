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
/** A slice of colour inside a part's outline, with its own two-stop gradient. */
export type RingWedge = { d: string; from: [number, number]; to: [number, number]; stops: [string, string] };
export type RingSegment = {
  colour: ChartColour;
  /** The part's shape: the arc with its two round ends, as one closed outline (one clean edge). */
  outline: string;
  /** The outline is a full annulus (a lone part), drawn with the even-odd rule. */
  evenOdd: boolean;
  /** Overlapping slices clipped to the outline, shading evenly from light to deep. */
  wedges: RingWedge[];
  /** Where the part starts and ends along the ring's middle line, round ends included (pixels from the top). */
  span: [number, number];
};
export type Ring = { centre: number; radius: number; width: number; segments: RingSegment[] };

const round = (n: number) => Math.round(n * 100) / 100;

/** A colour part-way between two hex colours (t from 0 to 1). */
export function mix(from: string, to: string, t: number): string {
  const channel = (hex: string, i: number) => Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) => Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * t))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * How much of the ring each part gets. A part too small to see is shown as a round dot (one
 * ring-width plus its gaps); the space comes from the parts that can spare it, in proportion.
 * The exact numbers are always printed beside the ring, so this only helps the eye.
 */
function displayShares(values: number[], circumference: number, minimum: number): number[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  const exact = values.map((v) => (v / total) * circumference);
  if (minimum * values.length >= circumference) return exact;
  const small = exact.map((share) => share < minimum);
  const needed = exact.reduce((sum, share, i) => sum + (small[i] ? minimum - share : 0), 0);
  const spare = exact.reduce((sum, share, i) => sum + (small[i] ? 0 : share - minimum), 0);
  if (needed === 0 || spare <= 0) return exact;
  return exact.map((share, i) => (small[i] ? minimum : share - ((share - minimum) / spare) * needed));
}

/**
 * A ring of `size` pixels split into parts, drawn clockwise from the top. Empty parts are left
 * out. Each part is one closed outline (its arc and round ends), so its edge is smooth and the
 * gaps between parts are all the same. Inside, overlapping slices shade it from the light to the
 * deep end of its gradient, along the whole part, so long parts and small dots both shade evenly
 * and no seam shows.
 */
export function ring(size: number, parts: readonly RingPart[], widthShare = 0.15): Ring {
  const width = round(size * widthShare);
  const half = width / 2;
  const centre = size / 2;
  const radius = round(centre - half - 2);
  const outer = radius + half;
  const inner = radius - half;
  const circumference = 2 * Math.PI * radius;
  const shown = parts.filter((p) => p.value > 0);
  const lone = shown.length === 1;
  // The clear space between two parts, measured along the middle of the ring.
  const gap = lone ? 0 : Math.max(width * 0.35, 3);
  const shares = displayShares(
    shown.map((p) => p.value),
    circumference,
    width + gap,
  );
  const at = (r: number, angle: number): string => `${round(centre + r * Math.sin(angle))} ${round(centre - r * Math.cos(angle))}`;
  const xy = (r: number, angle: number): [number, number] => [round(centre + r * Math.sin(angle)), round(centre - r * Math.cos(angle))];
  const maxWedge = Math.PI / 6;
  // A slice from the centre out past the ring, from one angle to another.
  const wedge = (from: number, to: number) => `M${centre} ${centre}L${at(outer + 1, from)}A${outer + 1} ${outer + 1} 0 ${to - from > Math.PI ? 1 : 0} 1 ${at(outer + 1, to)}Z`;

  let along = 0;
  const segments = shown.map((p, index) => {
    const share = shares[index]!;
    const [light, deep] = PALETTE[p.colour];
    let outline: string;
    let first: number;
    let last: number;
    if (lone) {
      outline = `M${at(outer, 0)}A${outer} ${outer} 0 1 1 ${at(outer, Math.PI)}A${outer} ${outer} 0 1 1 ${at(outer, 0)}ZM${at(inner, 0)}A${inner} ${inner} 0 1 0 ${at(inner, Math.PI)}A${inner} ${inner} 0 1 0 ${at(inner, 0)}Z`;
      first = 0;
      last = 2 * Math.PI;
    } else {
      // The arc runs between the centres of its two round ends.
      const a0 = (along + gap / 2 + half) / radius;
      const a1 = Math.max(along + share - gap / 2 - half, along + gap / 2 + half + 0.01) / radius;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      outline = `M${at(outer, a0)}A${outer} ${outer} 0 ${large} 1 ${at(outer, a1)}A${half} ${half} 0 0 1 ${at(inner, a1)}A${inner} ${inner} 0 ${large} 0 ${at(inner, a0)}A${half} ${half} 0 0 1 ${at(outer, a0)}Z`;
      // The round ends reach a little past their centres; the slices cover them too.
      const reach = Math.asin(Math.min(half / radius, 1)) + 0.02;
      first = a0 - reach;
      last = a1 + reach;
    }
    const count = Math.max(1, Math.ceil((last - first) / maxWedge - 1e-9));
    // A lone part closes on itself: it shades light to deep and back, so no seam shows at the top.
    const shade = (k: number) => (lone ? 1 - Math.abs(1 - (2 * k) / count) : k / count);
    const wedges: RingWedge[] = [];
    for (let i = 0; i < count; i++) {
      const from = first + ((last - first) * i) / count;
      const to = first + ((last - first) * (i + 1)) / count;
      // Each slice runs a little into the next, which is drawn over it, so no seam shows.
      const overlap = i < count - 1 ? 0.02 : 0;
      wedges.push({ d: wedge(from, to + overlap), from: xy(radius, from), to: xy(radius, to), stops: [mix(light, deep, shade(i)), mix(light, deep, shade(i + 1))] });
    }
    const span: [number, number] = lone ? [0, circumference] : [round(along + gap / 2), round(along + share - gap / 2)];
    along += share;
    return { colour: p.colour, outline, evenOdd: lone, wedges, span };
  });
  return { centre, radius, width, segments };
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
