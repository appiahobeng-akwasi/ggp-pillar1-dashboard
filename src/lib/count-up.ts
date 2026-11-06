// The count-up for headline numbers (decision 117): which text may count, and the number to show
// at each moment. Pure, so it is unit-tested; src/scripts/motion.ts runs it in the browser. Kept
// tiny: the shared script must stay small enough to be embedded in the page (decision 41).

/** Only a plain whole number from 1 to 9999 counts up ("8", "14"); anything else ("12%", "?", "0", "1,204") is left alone. */
export function countTarget(text: string): number | null {
  const t = text.trim();
  return /^[1-9]\d{0,3}$/.test(t) ? Number(t) : null;
}

/** The number to show `elapsed` ms into a count of `duration` ms (ease-out): never above the target, exactly it at the end. */
export function countAt(target: number, elapsed: number, duration: number): number {
  if (elapsed >= duration) return target;
  return elapsed <= 0 ? 0 : Math.round(target * (1 - (1 - elapsed / duration) ** 3));
}
