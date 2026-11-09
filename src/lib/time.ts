// Times as the database gives them in text ("2026-11-09 22:03:47.583968+00").

/** The moment a Postgres timestamp text names, in milliseconds, or NaN. (Its short "+00" offset is not valid ISO.) */
export function parseDbTime(text: string): number {
  return Date.parse(text.trim().replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
}

/** Whole days from then until now; 0 when the text is not a time. */
export function daysSince(text: string, now = Date.now()): number {
  const then = parseDbTime(text);
  return Number.isNaN(then) ? 0 : Math.max(0, Math.floor((now - then) / 86_400_000));
}

/** Kinshasa is UTC+1 all year (no daylight saving). */
const KINSHASA_OFFSET_MS = 60 * 60 * 1000;

/**
 * The calendar day in Kinshasa of a database time, as YYYY-MM-DD. A plain date is returned as it
 * is. (Cutting the UTC text short gives yesterday for anything done before 01:00 in Kinshasa.)
 */
export function kinshasaDay(text: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(text.trim())) return text.trim();
  const time = parseDbTime(text);
  return Number.isNaN(time) ? text.slice(0, 10) : new Date(time + KINSHASA_OFFSET_MS).toISOString().slice(0, 10);
}
