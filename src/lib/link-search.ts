// Search on the Connections graph (decision 213): one rule for what counts as a match, shared by
// the server (?q=) and the page script (as you type). Kept apart, with no imports, so the script
// that is sent to the browser stays small.
export const SEARCH_MIN = 2;

/** True when the text (a record's ID and name) contains what was typed, whatever the capitals. */
export function searchHit(title: string, typed: string): boolean {
  const q = typed.trim().toLowerCase();
  return q.length >= SEARCH_MIN && title.toLowerCase().includes(q);
}

/**
 * A dot's title is cut short, and a deliverable's also says what is folded into it, so the title is
 * not always the text the search looks in (the whole ID and name). `titleParts` makes the title and
 * says how to get that text back from it without sending it twice: `own` is how much of the title is
 * the ID and name (given only when a note follows them), `rest` is what the cut took off (given only
 * when there was a cut). `wholeTitle` puts it back together in the page script.
 */
export function titleParts(whole: string, max: number, note = ''): { title: string; own: number | undefined; rest: string | undefined } {
  const cut = whole.length > max;
  const short = cut ? `${whole.slice(0, max - 1)}…` : whole;
  return { title: note ? `${short} (${note})` : short, own: note ? short.length : undefined, rest: cut ? whole.slice(max - 1) : undefined };
}

/** The whole ID and name, from a dot's title and the two values above as the page carries them. */
export function wholeTitle(title: string, own?: string | null, rest?: string | null): string {
  const short = own ? title.slice(0, Number(own)) : title;
  return rest ? short.slice(0, -1) + rest : short;
}
