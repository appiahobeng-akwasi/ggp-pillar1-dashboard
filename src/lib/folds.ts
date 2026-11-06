// Sections a viewer folds away (decision 120). Each page remembers which of its sections are closed
// in a cookie on that page's own path ("folds"): a list of section ids, or "*" for all closed.
// The page reads it and renders the sections already open or closed, so nothing flickers. The
// shared script (src/scripts/folds.ts) writes it when a section is opened or closed; Expand all
// and Collapse all go through /api/folds, so they work without JavaScript.

export const FOLD_COOKIE = 'folds';
export const ALL_CLOSED = '*';
const ID = /^[a-z0-9-]{1,40}$/;

/** A section id from free text: lower case, letters, digits and hyphens only. */
export const foldId = (...parts: (string | number)[]) =>
  parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

export type FoldState = { allClosed: boolean; closed: Set<string> };

/** Reads the cookie's value; anything malformed counts as nothing folded. */
export function readFolds(value: string | undefined | null): FoldState {
  if (!value) return { allClosed: false, closed: new Set() };
  if (value === ALL_CLOSED) return { allClosed: true, closed: new Set() };
  return { allClosed: false, closed: new Set(value.split('.').filter((id) => ID.test(id)).slice(0, 100)) };
}

/** Sections start open (decision 120) unless this viewer closed them on this page. */
export const isOpen = (state: FoldState, id: string) => !state.allClosed && !state.closed.has(id);
