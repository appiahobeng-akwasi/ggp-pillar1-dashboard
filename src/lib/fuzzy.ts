// Forgiving search (decision 196): how well a record matches what was typed, so a slip of the
// keyboard or a missing accent still finds it. Pure, so the Search page, the suggestions under the
// home page's search box and their tests share one definition.
//
//   - Case, accents and punctuation do not count: "evaluation" finds "Évaluation", "ms002" finds
//     MS-002.
//   - Each word typed must match a word of the record: the same word, the start of it (as one
//     types), or a word with a slip in it. A slip is one letter wrong, missing, extra or two
//     letters swapped in a word of 4 to 7 letters, two in a longer word; words of 3 letters or
//     fewer must be right. "warhouse" finds "warehouse", "insurence" finds "insurance".
//   - Words with a slip are offered only when nothing matches as typed, so a right spelling
//     still gives exactly what it names.
//   - Little words ("the", "and", "de", "la" ...) may be left out when other words are typed.
//   - Best first: the exact ID, an ID that starts with the text, the text as typed inside the
//     record, every word found as typed, then words found despite a slip (`close`).

/** Lower case, without accents. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
}

/** Lower case, without accents, every run of punctuation and spaces made one space. */
export function normalise(text: string): string {
  return fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Lower case, without accents, letters and digits only ("MS-002" → "ms002"). */
export function compact(text: string): string {
  return fold(text).replace(/[^\p{L}\p{N}]+/gu, '');
}

const LITTLE_WORDS = new Set([
  'a', 'an', 'and', 'the', 'of', 'to', 'for', 'in', 'on', 'at', 'by', 'or', 'with',
  'de', 'des', 'du', 'la', 'le', 'les', 'l', 'd', 'et', 'en', 'pour', 'un', 'une', 'au', 'aux', 'sur', 'par', 'ou',
]);

export type Query = { normal: string; compact: string; words: string[] };

/** What was typed, ready to compare. Little words are dropped when other words are typed. */
export function prepareQuery(typed: string): Query {
  const normal = normalise(typed);
  const all = normal.split(' ').filter(Boolean);
  const words = all.filter((w) => !LITTLE_WORDS.has(w));
  return { normal, compact: compact(typed), words: words.length > 0 ? words : all };
}

/** How many slips a word of this length may have and still match. */
export function slipsAllowed(length: number): number {
  return length < 4 ? 0 : length < 8 ? 1 : 2;
}

/**
 * The edit distance between two words (a letter changed, missing or extra, or two next to each
 * other swapped), or `max + 1` as soon as it is certain to be more than `max`.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(previous[j]! + 1, row[j - 1]! + 1, previous[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2]! + 1);
      row.push(d);
      if (d < best) best = d;
    }
    if (best > max) return max + 1;
    before = previous;
    previous = row;
  }
  return previous[b.length]!;
}

/**
 * How well one typed word matches one word of a record: 1 the same, 0.9 its start, 0.6 with one
 * slip, 0.5 with two, 0 not at all. A word of 4 letters may have a slip only against a whole word;
 * from 5 letters, also against the start of a longer word (one may still be typing). Below 6
 * letters the first letter must be right, so short words do not match too much.
 */
export function wordMatch(typed: string, word: string): number {
  if (typed === word) return 1;
  if (word.startsWith(typed)) return 0.9;
  const allowed = slipsAllowed(typed.length);
  if (allowed === 0) return 0;
  if (typed.length < 6 && typed[0] !== word[0]) return 0;
  const lengths = typed.length < 5 ? [word.length] : [word.length, typed.length - 1, typed.length, typed.length + 1];
  let fewest = allowed + 1;
  for (const length of new Set(lengths)) {
    if (length < 1 || length > word.length) continue;
    fewest = Math.min(fewest, editDistance(typed, word.slice(0, length), allowed));
    if (fewest === 1) break;
  }
  // More slips than allowed (editDistance then answers allowed + 1): no match.
  if (fewest > allowed) return 0;
  return fewest === 1 ? 0.6 : 0.5;
}

/**
 * Of the records that match, those to show: when any matches as typed, only those; words with a
 * slip in them are offered only when nothing else is found.
 */
export function bestOf<T extends { match: Match }>(found: readonly T[]): T[] {
  return found.some((f) => !f.match.close) ? found.filter((f) => !f.match.close) : [...found];
}

export type Match = { score: number; close: boolean };

/**
 * How well a record (its ID and its words) matches what was typed; null when it does not.
 * `close` is true when only words with a slip in them made it match.
 */
export function matchRecord(query: Query, record: { id?: string; text: string }): Match | null {
  if (query.compact.length === 0) return null;
  if (record.id !== undefined) {
    const id = compact(record.id);
    if (id === query.compact) return { score: 1000, close: false };
    if (id.startsWith(query.compact)) return { score: 900, close: false };
  }
  const normal = normalise(`${record.id ?? ''} ${record.text}`);
  if (query.normal.length > 0) {
    const at = normal.indexOf(query.normal);
    if (at >= 0) return { score: at === 0 || normal[at - 1] === ' ' ? 850 : 800, close: false };
  }
  if (compact(record.text).includes(query.compact)) return { score: 750, close: false };
  const words = [...new Set(normal.split(' ').filter(Boolean))];
  let total = 0;
  let close = false;
  for (const typed of query.words) {
    let best = 0;
    for (const word of words) {
      best = Math.max(best, wordMatch(typed, word));
      if (best === 1) break;
    }
    if (best === 0) return null;
    if (best < 0.9) close = true;
    total += best;
  }
  return { score: 400 + Math.round((100 * total) / query.words.length), close };
}
