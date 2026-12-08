# Connections Graph Implementation Plan

> **For the agent building this (Gemini, or any other):** work through the tasks in order, one step
> at a time, and tick each box (`- [ ]`) as you go. Every code block is complete: copy it whole and
> do not redesign it. You know nothing of this codebase yet, so read section A before Task 0.
> (Claude Code: use superpowers:executing-plans.)

**Goal:** Add a page called Connections (French: Liens) that draws how the dashboard's records link
to each other and, for programme staff, rings the records where a link is missing.

**Architecture:** One read-only SQL query, run with the reader's own rights, returns the records
and their links. Pure TypeScript functions build a graph from the rows, filter it, thin it to at
most 80 dots and place the dots the same way every time. An Astro component draws it on the server
as SVG in which every dot is a link, so the page works with no JavaScript. A page script of under
2 KB adds three things: the drawing follows the pointer, a dot lights its links, and the search box
marks matches as you type. Nothing is stored. No migration. No new dependency.

**Tech Stack:** Astro (server-rendered) with strict TypeScript, plain Postgres with row-level
security, plain CSS with tokens, Vitest (projects `unit` and `db`), Playwright.

**Design (spec):** `docs/superpowers/specs/2026-12-08-connections-graph-design.md`, in the main project folder.

---

## A. Read this first

### A1. Who this is for and what was decided

The owner is Akwasi. He asked for a graph "like how Obsidian builds knowledge graphs", for
everyone, that lets people explore links and spot gaps, where "the entire artifact should follow
the trajectory of the mouse" and "the motion should be smoother".

Four points were open when he asked for this plan. The plan was built on the defaults below, and
he confirmed them on 8 Dec 2026 ("Yes, all four"). They are decided: do not change them.

| # | Point | Decided |
|---|---|---|
| 1 | Should the drawing drift when nobody touches it? | No. Decision 117 says nothing loops forever. It moves only while the pointer moves. |
| 2 | Who sees gaps? | Programme staff only. A counterpart reads only part of the evidence, so a gap worked out for them would be wrong. |
| 3 | The name | Connections in English, Liens in French. |
| 4 | Institutions | They are dots, named exactly as the records name them (`owner_institution`). Everyone sees them. Two spellings stay two dots: never merge names by guessing. |

### A2. Rules of this codebase that bind this work

Read `CLAUDE.md` at the root of the repository in full. The rules that matter most here:

1. **The database is the gatekeeper.** Row-level security decides who sees what. This feature runs
   its one query through `asUser(user.claims, ...)`, with the reader's rights. Never read with
   elevated rights and filter in code.
2. **No writes.** This page changes nothing. Do not add a form that posts, an API route or a table.
3. **One rule engine.** `rules/dq_rules.v1.json` is the only place validation rules live. The Gaps
   view states facts about links and points at rules B09 and B16 on the Rules page. It must not run
   a rule, restate a rule's message or pass or fail anything.
4. **French and English everywhere.** Every string a person reads comes from `src/i18n/en.json` and
   `src/i18n/fr.json` through `t(lang, 'group.key', vars)`. The two files must have the same keys
   and the same `{placeholders}`. No em dashes anywhere (a test checks).
5. **Low bandwidth.** Server-render. No charting or graph library. The page must load within 8
   seconds and under 150 KB on a phone over Slow 3G (decision 41). See A5.
6. **Never invent data.** A record with no institution has no institution dot. Do not fill gaps.
7. **Tests ship with code**, including a database test for every role.
8. **Schema only in migrations.** This feature needs none. If you find yourself writing one, stop.
9. **UI copy:** plain British English, short sentences, active voice, no em dashes.
10. **Design:** `docs/08_DESIGN_SYSTEM.md`. Motion lives in `src/styles/motion.css` and section 5 of
    that document ("Motion, decision 117"): only opacity and transform move, nothing loops, and
    `prefers-reduced-motion: reduce` turns it all off.

### A3. Hazards in this working folder

- **`main` deploys itself.** Every push or merge to `main` goes live through Vercel, and `main` is
  not protected. Work on the branch `feat/connections-graph`. Commit there. **Do not push, do not
  open a pull request and never merge until Akwasi says so.**
- **Local `main` may be stale.** Always `git fetch` and branch from `origin/main`. This plan was
  verified on `origin/main` at commit `15c1a49`.
- **The project folder is on an iCloud-synced Desktop.** Switching branches there leaves untracked
  copies named like `name 2.ts`, even in `db/migrations` and `src/pages` (where a copy becomes an
  extra route). That is why Task 0 works in a git worktree outside the Desktop. If you must work in
  the project folder, run `git status --short` first and look for names ending in ` 2.<ext>`. If
  you find any, stop and ask Akwasi before deleting anything.
- **Other agents share the folder and the local database** (Codex, and a walkthrough copy of the
  app on port 4321). Do not run `npm run db:reset` on the shared local database, do not touch files
  this plan does not name, and if `git status` shows edits that are not yours, leave them.
- **Stage named paths.** Never `git add -A` or `git add .`: in a worktree it stages the
  `node_modules` link and anything iCloud left behind. Every commit step below names its files.
- **Chain checks with `&&` and read the result** before you commit.
- **Decision numbers move.** This plan uses decision **212** and design-system update
  **v0.23**. Task 0 checks they are still free. If one is taken, use the next free number
  everywhere this plan writes it (comments in code, test titles, the three documents).

### A4. Commands

| What | Command | Notes |
|---|---|---|
| Unit tests | `npm run test` | Vitest, project `unit`. One file: `npx vitest run --project unit tests/unit/<file>` |
| Database tests | `npm run test:db -- tests/db/link-graph.test.ts` | Reads `DATABASE_URL` from `.env` (the local Supabase Postgres on port 54322). This file runs inside a transaction that is rolled back, and this branch adds no migration, so it changes nothing. Do not run the whole `db` project against the shared database without asking. |
| Types | `npm run typecheck` | `astro check && tsc --noEmit`. Expect 0 errors, 0 warnings, 0 hints. |
| Lint | `npm run lint` | ESLint. Expect no output. |
| Build and size | `npm run build && npm run check:bundle` | The budget is 300 KB of JavaScript. It was 117.1 KB with this feature. |
| Browser tests | `npm run test:e2e -- tests/e2e/<file>` | Playwright builds and starts its own server. It needs the local Supabase stack (`supabase start`) and `.env`. If port 4329 is busy: `PLAYWRIGHT_PORT=4331 npm run test:e2e -- ...`. The tests create their own accounts and records and remove them afterwards. |

### A5. Why a drawing never holds more than 80 dots

This is the one design constraint you could easily break, so here is the measurement.

- The local server does not compress, and the Slow 3G test counts bytes on the wire. Before any
  record is drawn the page already costs about **99 KB** of the 150 KB budget: the shared
  stylesheet 55.5 KB, the logo 4.8 KB, and the page shell about 38.4 KB.
- A dot with its lines costs about **0.37 KB** (0.42 KB with a ring). A full page of the table (50
  rows) costs about 14 KB.
- So `MAX_DOTS = 80` in `src/lib/link-graph.ts`. A drawing with more records is thinned in two
  steps. `foldLeaves` folds activities and milestones into their deliverable (never the record the
  person asked to see). If that is not enough, `capGraph` keeps the record that must show (the open
  one, or the centre of "near this"), then the reforms, then in the Gaps view the records with
  gaps, then the most linked. The record that must show has a place of its own: there can be more
  records with a gap than one drawing holds.
- The summary line, the gap counts and the table are always about **every** record the filters
  leave. Only the drawing is thinned, and a notice says so.
- The worst case measured (the Gaps view, 80 dots, a full table page): **138 KB, 5.5 seconds**.

Do not raise `MAX_DOTS`, add attributes to each dot, or switch to scoped styles (Astro would stamp
an attribute on every dot and line) without running the Slow 3G test in
`tests/e2e/connections.spec.ts`. A dot carries `data-own` or `data-rest` only when its title is
not its whole ID and name, and `data-rest` holds only what the title's cut took off: never send a
record's name twice.

### A6. How the page works (all of it is in the address)

The page is `/connections`. Everything a person does is a link or one GET form, so it works with
no JavaScript.

| Address part | Meaning |
|---|---|
| `?reform=RA2` | Only that reform's records and what links to them |
| `?show=evidence&show=risk` | Sent by the form's tick boxes: the record types to draw |
| `?hide=activity milestone`, `?add=indicator` | The page's own compact form of the same choice, in its links (space-separated) |
| `?q=text` | Search in IDs and names: matches stay lit, the rest fade |
| `?item=milestone:MS-818` | Opens that record's panel. Keys are `kind:ID` |
| `?near=deliverable:DL-RA2-840` | Only that record and what is within two links of it |
| `?view=gaps` | The Gaps view (programme staff). `?gap=no_owner` narrows it to one kind of gap |
| `?page=2` | The table's page, 50 rows a page |

Dots: reform, workstream, deliverable, activity, milestone (a diamond), evidence (hollow while its
file is not validated), risk, decision, institution, indicator (a square; off until ticked; never
shown to a counterpart). Lines: chain (parent to child), supports, threatens, decided, owns
(institution to record), measures, waits (dashed; drawn from the record that waits). A link to a
pathway stage is drawn to that stage's reform and the panel names the stage. A programme-wide
milestone joins no reform.

Gaps (worked out on the whole graph before any filter):

| Gap | Applies to | Rule it points at |
|---|---|---|
| `no_evidence` | A deliverable, activity or milestone with no evidence | none |
| `complete_no_evidence` | The same, when marked complete | B09 |
| `no_owner` | A workstream, deliverable, activity or milestone with no institution | none |
| `reform_only` | A risk or decision linked to a reform and nothing else | none |
| `unlinked` | A risk, decision or piece of evidence linked to nothing | B16, for evidence |

Cancelled and closed records have none.

### A7. What was verified, and what was not

Every file in this plan was written and run in a clean checkout of `origin/main` at `15c1a49`.
Then the whole change, as the reference patch (A8), was applied to a second fresh checkout and
checked again:

- `npm run typecheck`: 0 errors, 0 warnings, 0 hints. `npm run lint`: clean.
- `npm run test`: 1,500 tests passed in 76 files (1,435 in 73 files before this work).
- `tests/db/link-graph.test.ts`: 10 passed.
- `tests/e2e/connections.spec.ts`: 11 of 11 passed on a real build. The worst case on Slow 3G was
  138 KB in 5.5 seconds.
- `tests/e2e/views-four.spec.ts`, `tests/e2e/counterpart.spec.ts`: passed, apart from one unrelated
  test that died when another process rebuilt the shared database in the middle of the run.
- `npm run check:bundle`: 117.1 KB of 300 KB.

**Not run:** the whole browser suite and the whole database suite. The browser tests above ran
before the documents of Task 11 were written; no code changed after them. Task 12 runs everything.
If something fails there that this plan does not touch, report it to Akwasi instead of changing it.

### A8. The reference patch

`/Users/akwasiappiah/Desktop/Policy reform Dashboard_DRC/docs/superpowers/plans/2026-12-08-connections-graph.patch`

That file is `git diff` of the verified checkout: every change in this plan, as one patch. The code
blocks below were generated from the same files. Use it in either of two ways:

- **To check your work:** after a task, `git diff` your file against the plan's block.
- **To take a file from it instead of typing:** from the root of your checkout,
  `git apply --include='src/lib/link-graph.ts' "/Users/akwasiappiah/Desktop/Policy reform Dashboard_DRC/docs/superpowers/plans/2026-12-08-connections-graph.patch"` (one `--include` per file). Still run
  that task's tests, in the task's order.

If a code block here and the patch ever differ, the patch is right.

---

## B. File map

| File | New or changed | Job |
|---|---|---|
| `src/lib/link-search.ts` | New | Does a record match what was typed? And a dot's title, with the way back from it to the whole ID and name. Shared by the server and the page script |
| `src/lib/link-graph.ts` | New | Pure functions: rows to graph, neighbours, filters, "near this", fold, cap, layout, labels, addresses |
| `src/lib/link-gaps.ts` | New | Pure functions: which records have which gaps, counts, the rule each gap points at |
| `src/lib/link-graph-sql.ts` | New | The one query, as text, so the database test runs the very text the page runs |
| `src/lib/link-graph-server.ts` | New | Runs the query as the reader (`asUser`) |
| `src/components/LinkGraph.astro` | New | The SVG drawing and its styles |
| `src/scripts/link-graph.ts` | New | The page script: follow the pointer, highlight, search as you type |
| `src/pages/connections.astro` | New | The page: form, views, summary, notices, drawing, panel, legend, table |
| `src/i18n/en.json`, `src/i18n/fr.json` | Changed | `nav.connections` and a `connections` group |
| `src/styles/tokens.css`, `src/styles/tokens-dark.css` | Changed | Five colours for dots, light and dark |
| `src/styles/motion.css` | Changed | The fades and the arrival |
| `src/lib/shell.ts`, `src/components/Icon.astro` | Changed | The menu entry and its icon |
| `tests/unit/link-search.test.ts`, `link-graph.test.ts`, `link-gaps.test.ts` | New | Unit tests (8, 36 and 9 tests) |
| `tests/db/link-graph.test.ts` | New | What the query returns to each role (10 tests) |
| `tests/e2e/connections.spec.ts` | New | The page in a browser (11 tests), with the Slow 3G budget |
| `tests/unit/contrast.test.ts`, `tests/unit/help.test.ts` | Changed | The new colours; the menu lists |
| `tests/e2e/views-four.spec.ts`, `tests/e2e/counterpart.spec.ts` | Changed | The menu counts |
| `docs/07_DECISIONS_AND_OPEN_QUESTIONS.md` | Changed | Decision 212 |
| `docs/08_DESIGN_SYSTEM.md` | Changed | Update v0.23, a chart row, a motion row, the motion rules |
| `docs/manuals/user-guide.md`, `quick-guide.md`, `admin-guide.md` | Changed | How to use it, where it is, how it is built |

**Left out on purpose (tell Akwasi, do not build):** a link on the home page (`src/lib/home.ts`),
the narrated tour and the PDF guides (they are regenerated as an edition), actions, adaptations and
people as dots, and colouring dots by rating.

---

## Task 0: A clean branch and a baseline

**Files:** none.

- [ ] **Step 1: Read the rules**

Read `CLAUDE.md`, then sections 4 ("Charts") and 5 ("Behaviour", down to the motion rules) of
`docs/08_DESIGN_SYSTEM.md`, then the spec named at the top of this plan.

- [ ] **Step 2: Make the branch in a worktree outside the Desktop**

```bash
cd "/Users/akwasiappiah/Desktop/Policy reform Dashboard_DRC" && git fetch origin && git worktree add -b feat/connections-graph ~/ggp-connections origin/main
```

```bash
cd ~/ggp-connections && cp "/Users/akwasiappiah/Desktop/Policy reform Dashboard_DRC/.env" .env && npm ci
```

Expected: `git -C ~/ggp-connections log -1 --oneline` shows `15c1a49` or a later commit. `.env` is
ignored by git. Work in `~/ggp-connections` from here on.

- [ ] **Step 3: Check that what this plan assumes is still true**

```bash
cd ~/ggp-connections && ls db/migrations | tail -1 && grep -c '^| 212 |' docs/07_DECISIONS_AND_OPEN_QUESTIONS.md; grep -c 'Update v0.23' docs/08_DESIGN_SYSTEM.md; ls src/pages/connections.astro; grep -c '"connections"' src/i18n/en.json
```

Expected on `15c1a49`: `0052_stages_in_order.sql`, then `0`, `0`, then "No such file or
directory", then `0`. A later migration is fine (this plan adds none). If decision 212 or update
v0.23 is taken, use the next free number everywhere (see A3). If the page or the
`connections` words already exist, stop and tell Akwasi: someone has started this.

- [ ] **Step 4: The baseline**

```bash
cd ~/ggp-connections && npm run test 2>&1 | tail -5
```

Expected: every test passes. On `15c1a49` that is `Tests  1435 passed (1435)` in 73 files. Write
down the number you get: this work adds 65 (53 in three new files, 10 more colour pairs in `contrast.test.ts`, and 2 in
`no-hardcoded-strings.test.ts`, which checks each new page and component).

---

## Task 1: Does a record match the search?

**Files:**
- Create: `src/lib/link-search.ts`
- Test: `tests/unit/link-search.test.ts`

Three small functions, in their own file because both the server (the page) and the browser (the
page script) use them, and the script must stay tiny.

- `searchHit(text, typed)`: does the text contain what was typed?
- `titleParts(whole, max, note)`: a dot's title. It is the record's ID and name cut to `max`
  characters, with a note after it for a deliverable that has records folded into it. It also
  returns `own` (how much of the title is the ID and name, given only when a note follows) and
  `rest` (what the cut took off, given only when there was a cut).
- `wholeTitle(title, own, rest)`: the whole ID and name again, from those three. The page script
  searches that as you type, so typing finds what the server finds for the dots that are drawn.
  It costs the page only the characters the cut took off, never the name a second time (A5).

- [ ] **Step 1: Write the failing test**

Create `tests/unit/link-search.test.ts`:

<!-- file: tests/unit/link-search.test.ts -->
````ts
// Search on the Connections graph (decision 212): one rule, used by the server and the page script.
import { describe, expect, it } from 'vitest';
import { searchHit, titleParts, wholeTitle } from '../../src/lib/link-search';

describe('searching the graph', () => {
  it('finds a dot by part of its ID or name, whatever the capitals', () => {
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', 'ware')).toBe(true);
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', ' dl-ra1 ')).toBe(true);
  });

  it('does not match something else', () => {
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', 'cassava')).toBe(false);
  });

  it('waits for two characters', () => {
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', 'w')).toBe(false);
    expect(searchHit('DL-RA1-001: Warehouse receipt financing', '  ')).toBe(false);
  });
});

describe("a dot's title, and the whole ID and name behind it", () => {
  const short = 'DL-RA1-001: Warehouse receipt financing';
  const long = 'MS-818: A milestone whose name runs well past the length that a dot shows, ending in zanzibar';
  const note = 'activities and milestones folded in: 92';
  const back = (p: { title: string; own: number | undefined; rest: string | undefined }) => wholeTitle(p.title, p.own?.toString(), p.rest);

  it('leaves a short title as it is and sends nothing more', () => {
    expect(titleParts(short, 72)).toEqual({ title: short, own: undefined, rest: undefined });
    expect(wholeTitle(short, null, null)).toBe(short);
  });

  it('cuts a long title as the graph does, and gets the whole of it back', () => {
    const parts = titleParts(long, 72);
    expect(parts.title).toBe(`${long.slice(0, 71)}…`);
    expect(parts.title).toHaveLength(72);
    expect(parts.title).not.toContain('zanzibar');
    expect(parts.own).toBeUndefined();
    expect(back(parts)).toBe(long);
    // What is sent is only what the cut took off, not the title a second time.
    expect(parts.title.length + parts.rest!.length).toBe(long.length + 1);
  });

  it('keeps the note about what is folded in out of the search text', () => {
    const parts = titleParts(short, 72, note);
    expect(parts.title).toBe(`${short} (${note})`);
    expect(back(parts)).toBe(short);
    expect(searchHit(back(parts), 'folded in')).toBe(false);
  });

  it('does both for a long title with a note, even one whose name has brackets in it', () => {
    const name = `${long} (draft) (2)`;
    const parts = titleParts(name, 72, note);
    expect(parts.title).toBe(`${name.slice(0, 71)}… (${note})`);
    expect(back(parts)).toBe(name);
  });

  it('gets a title of exactly the length kept back unchanged', () => {
    const exact = 'x'.repeat(72);
    expect(titleParts(exact, 72)).toEqual({ title: exact, own: undefined, rest: undefined });
    expect(back(titleParts(`${exact}y`, 72, note))).toBe(`${exact}y`);
  });
});
````

- [ ] **Step 2: Run it and see it fail**

```bash
npx vitest run --project unit tests/unit/link-search.test.ts 2>&1 | tail -12
```

Expected: FAIL. The file `src/lib/link-search` cannot be found.

- [ ] **Step 3: Write the code**

Create `src/lib/link-search.ts`:

<!-- file: src/lib/link-search.ts -->
````ts
// Search on the Connections graph (decision 212): one rule for what counts as a match, shared by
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
````

- [ ] **Step 4: Run it and see it pass**

```bash
npx vitest run --project unit tests/unit/link-search.test.ts 2>&1 | tail -5
```

Expected: `Tests  8 passed (8)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/link-search.ts tests/unit/link-search.test.ts && git commit -m "Match a record against a search, for the Connections graph"
```

---

## Task 2: The graph: build, filter, thin, place

**Files:**
- Create: `src/lib/link-graph.ts`
- Test: `tests/unit/link-graph.test.ts`

Pure functions, no database and no browser. What each exported function does:

| Function | Does |
|---|---|
| `buildGraph(rows, lang)` | Turns the query's rows into `{ nodes, links }`. One record is one dot however many links it has. Institutions become dots from the owner text, trimmed, exactly as written. A stage link becomes a link to the stage's reform, keeping the stage's label |
| `neighbours(graph)` | For each dot, the set of dots it links to |
| `filterGraph(graph, { reform, kinds })` | One reform's records and what links to them; only the chosen kinds |
| `nearTo(graph, key, depth = 2)` | The record and what is within two links of it, or null if it is not there |
| `foldLeaves(graph, above = MAX_DOTS, keep)` | Above the limit, folds activities and milestones into their deliverable (a count on the dot). Never folds `keep` |
| `capGraph(graph, max = MAX_DOTS, first, keep)` | Above the limit, keeps `keep` (the record that must show), then reforms, then `first` (in the Gaps view, the records with a gap), then the most linked; ties by key. `keep` has a place of its own because `first` can hold more records than fit |
| `layoutGraph(graph, frame = FRAME)` | Places the dots. Seeded from the record IDs, a fixed number of steps, so the same records always land in the same places |
| `recordHref`, `nodeTitle`, `nodeLabel`, `shorten`, `nodeKey`, `isNodeKind` | A record's own page, its title, its short label, a shortened text, its key `kind:ID`, a type guard |

- [ ] **Step 1: Write the failing test**

Create `tests/unit/link-graph.test.ts`:

<!-- file: tests/unit/link-graph.test.ts -->
````ts
// The Connections graph (decision 212): building dots and lines from rows, the filters, "near
// this", folding a crowded graph, and a layout that is the same every time.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KINDS,
  FRAME,
  MAX_DOTS,
  buildGraph,
  capGraph,
  filterGraph,
  foldLeaves,
  layoutGraph,
  nearTo,
  nodeLabel,
  nodeTitle,
  recordHref,
  shorten,
  type Graph,
  type GraphRows,
  type NodeKind,
} from '../../src/lib/link-graph';

type Item = GraphRows['items'][number];
const item = (object_type: Item['object_type'], object_id: string, parent_type: string | null, parent_id: string | null, reform_id: string | null, extra: Partial<Item> = {}): Item => ({
  object_type,
  object_id,
  name: `Name of ${object_id}`,
  status: 'on_track',
  reform_id,
  parent_type,
  parent_id,
  owner_institution: null,
  is_sample: false,
  ...extra,
});

/** Two reforms. RA1 has a full chain; evidence EV-001 and decision DC-001 reach across both. */
function rows(): GraphRows {
  return {
    reforms: [
      { reform_id: 'RA1', name_en: 'Agricultural Finance', name_fr: 'Financement agricole' },
      { reform_id: 'RA2', name_en: 'Agricultural Insurance', name_fr: null },
    ],
    items: [
      item('workstream', 'WS-RA1-01', 'reform', 'RA1', 'RA1', { owner_institution: 'BCC' }),
      item('deliverable', 'DL-RA1-001', 'workstream', 'WS-RA1-01', 'RA1'),
      item('deliverable', 'DL-RA1-002', 'workstream', 'WS-RA1-01', 'RA1', { owner_institution: 'BCC / relevant public institutions to confirm' }),
      item('activity', 'AC-RA1-0001', 'deliverable', 'DL-RA1-001', 'RA1'),
      item('milestone', 'MS-001', 'deliverable', 'DL-RA1-001', 'RA1'),
      item('milestone', 'MS-002', 'reform', 'RA1', 'RA1'),
      // Programme-wide: no reform, no parent.
      item('milestone', 'MS-090', null, null, null),
      item('workstream', 'WS-RA2-01', 'reform', 'RA2', 'RA2'),
    ],
    evidence: [
      { evidence_id: 'EV-001', title: 'Diagnostic report', validation_status: 'pending', link_count: 5 },
      { evidence_id: 'EV-002', title: 'Meeting record', validation_status: 'validated', link_count: 0 },
    ],
    risks: [{ risk_id: 'RK-001', description: 'Sequencing depends on coordination', status: 'open', link_count: 1, beyond_reform: 0 }],
    decisions: [{ decision_id: 'DC-001', summary: 'Advance the reform', status: 'open', link_count: 3, beyond_reform: 1 }],
    indicators: [{ indicator_code: 'O1.1', name_en: 'Reforms adopted', name_fr: 'Réformes adoptées' }],
    links: [
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'deliverable', to_id: 'DL-RA1-001' },
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'reform', to_id: 'RA1' },
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'reform_stage', to_id: 'PT-001' },
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'reform', to_id: 'RA2' },
      // The other end is a record this person may not read, so it is not in the rows.
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'deliverable', to_id: 'DL-RA3-001' },
      { kind: 'threatens', from_type: 'risk', from_id: 'RK-001', to_type: 'reform', to_id: 'RA1' },
      { kind: 'decided', from_type: 'decision', from_id: 'DC-001', to_type: 'reform', to_id: 'RA1' },
      { kind: 'decided', from_type: 'decision', from_id: 'DC-001', to_type: 'reform', to_id: 'RA2' },
      { kind: 'decided', from_type: 'decision', from_id: 'DC-001', to_type: 'deliverable', to_id: 'DL-RA1-001' },
      { kind: 'measures', from_type: 'indicator', from_id: 'O1.1', to_type: 'reform', to_id: 'RA1' },
      { kind: 'waits', from_type: 'milestone', from_id: 'MS-002', to_type: 'milestone', to_id: 'MS-001' },
    ],
    stages: [{ stage_record_id: 'PT-001', reform_id: 'RA1', label_en: 'Consultation', label_fr: 'Consultation publique' }],
  };
}

const ALL = new Set<NodeKind>([...DEFAULT_KINDS, 'indicator']);
const keys = (graph: Graph) => graph.nodes.map((n) => n.key).sort();
const node = (graph: Graph, key: string) => graph.nodes.find((n) => n.key === key)!;
const has = (graph: Graph, from: string, to: string, kind: string) => graph.links.some((l) => l.from === from && l.to === to && l.kind === kind);

describe('building the graph', () => {
  const graph = buildGraph(rows(), 'en');

  it('draws one dot per record', () => {
    const count = (kind: NodeKind) => graph.nodes.filter((n) => n.kind === kind).length;
    expect({ reform: count('reform'), workstream: count('workstream'), deliverable: count('deliverable'), activity: count('activity'), milestone: count('milestone') }).toEqual({
      reform: 2,
      workstream: 2,
      deliverable: 2,
      activity: 1,
      milestone: 3,
    });
    expect({ evidence: count('evidence'), risk: count('risk'), decision: count('decision'), indicator: count('indicator') }).toEqual({ evidence: 2, risk: 1, decision: 1, indicator: 1 });
  });

  it('draws one decision with three links as one dot with three lines', () => {
    expect(graph.nodes.filter((n) => n.kind === 'decision')).toHaveLength(1);
    expect(graph.links.filter((l) => l.from === 'decision:DC-001')).toHaveLength(3);
  });

  it('joins the delivery chain: reform, workstream, deliverable, activity and milestone', () => {
    expect(has(graph, 'reform:RA1', 'workstream:WS-RA1-01', 'chain')).toBe(true);
    expect(has(graph, 'workstream:WS-RA1-01', 'deliverable:DL-RA1-001', 'chain')).toBe(true);
    expect(has(graph, 'deliverable:DL-RA1-001', 'activity:AC-RA1-0001', 'chain')).toBe(true);
    expect(has(graph, 'deliverable:DL-RA1-001', 'milestone:MS-001', 'chain')).toBe(true);
    // A milestone under no deliverable hangs from its reform.
    expect(has(graph, 'reform:RA1', 'milestone:MS-002', 'chain')).toBe(true);
  });

  it('joins a programme-wide milestone to no reform', () => {
    expect(node(graph, 'milestone:MS-090').reformId).toBeNull();
    expect(graph.links.filter((l) => l.from === 'milestone:MS-090' || l.to === 'milestone:MS-090')).toEqual([]);
  });

  it('draws a link to a pathway stage as a link to that reform, and keeps the name of the stage', () => {
    const toRa1 = graph.links.filter((l) => l.from === 'evidence:EV-001' && l.to === 'reform:RA1');
    // The direct link and the link through the stage are one line.
    expect(toRa1).toHaveLength(1);
    expect(toRa1[0]!.stages).toEqual(['Consultation']);
    expect(buildGraph(rows(), 'fr').links.find((l) => l.from === 'evidence:EV-001' && l.to === 'reform:RA1')!.stages).toEqual(['Consultation publique']);
  });

  it('leaves out a link whose other end the person may not read', () => {
    expect(graph.links.some((l) => l.to === 'deliverable:DL-RA3-001')).toBe(false);
    expect(graph.nodes.some((n) => n.id === 'DL-RA3-001')).toBe(false);
  });

  it('keeps two spellings of an institution as two dots, and joins each to what it owns', () => {
    expect(graph.nodes.filter((n) => n.kind === 'institution').map((n) => n.id).sort()).toEqual(['BCC', 'BCC / relevant public institutions to confirm']);
    expect(has(graph, 'institution:BCC', 'workstream:WS-RA1-01', 'owns')).toBe(true);
    expect(has(graph, 'institution:BCC / relevant public institutions to confirm', 'deliverable:DL-RA1-002', 'owns')).toBe(true);
    expect(graph.links.filter((l) => l.kind === 'owns')).toHaveLength(2);
  });

  it('gives an item with no owner the nearest owner above it', () => {
    expect(node(graph, 'deliverable:DL-RA1-001').owner).toBe('BCC');
    expect(node(graph, 'activity:AC-RA1-0001').owner).toBe('BCC');
    expect(node(graph, 'deliverable:DL-RA1-002').owner).toBe('BCC / relevant public institutions to confirm');
    expect(node(graph, 'workstream:WS-RA2-01').owner).toBeNull();
    expect(node(graph, 'milestone:MS-090').owner).toBeNull();
  });

  it('marks evidence whose file is not validated yet', () => {
    expect(node(graph, 'evidence:EV-001').pending).toBe(true);
    expect(node(graph, 'evidence:EV-002').pending).toBe(false);
  });

  it('names reforms and indicators in the reader’s language, falling back to English', () => {
    const fr = buildGraph(rows(), 'fr');
    expect(node(fr, 'reform:RA1').name).toBe('Financement agricole');
    expect(node(fr, 'reform:RA2').name).toBe('Agricultural Insurance');
    expect(node(fr, 'indicator:O1.1').name).toBe('Réformes adoptées');
  });

  it('draws a dependency from the item that waits to the item it waits for', () => {
    expect(has(graph, 'milestone:MS-002', 'milestone:MS-001', 'waits')).toBe(true);
  });
});

describe('filters', () => {
  const graph = buildGraph(rows(), 'en');

  it('leaves indicators out until they are asked for', () => {
    const shown = filterGraph(graph, { reform: null, kinds: new Set(DEFAULT_KINDS) });
    expect(shown.nodes.some((n) => n.kind === 'indicator')).toBe(false);
    expect(shown.links.some((l) => l.kind === 'measures')).toBe(false);
    expect(filterGraph(graph, { reform: null, kinds: ALL }).nodes.some((n) => n.kind === 'indicator')).toBe(true);
  });

  it('takes a record type and its lines away, but never the reforms', () => {
    const shown = filterGraph(graph, { reform: null, kinds: new Set<NodeKind>(['workstream']) });
    expect(keys(shown)).toEqual(['reform:RA1', 'reform:RA2', 'workstream:WS-RA1-01', 'workstream:WS-RA2-01']);
    expect(shown.links.every((l) => l.kind === 'chain')).toBe(true);
  });

  it('shows one reform with whatever is linked into it', () => {
    const shown = filterGraph(graph, { reform: 'RA1', kinds: ALL });
    const shownKeys = keys(shown);
    for (const key of ['reform:RA1', 'workstream:WS-RA1-01', 'milestone:MS-002', 'evidence:EV-001', 'risk:RK-001', 'decision:DC-001', 'institution:BCC', 'indicator:O1.1']) expect(shownKeys).toContain(key);
    // Not the other reform, not programme-wide milestones, not evidence linked to nothing here.
    for (const key of ['reform:RA2', 'workstream:WS-RA2-01', 'milestone:MS-090', 'evidence:EV-002']) expect(shownKeys).not.toContain(key);
    expect(shown.links.some((l) => l.to === 'reform:RA2')).toBe(false);
  });
});

describe('near this', () => {
  const graph = buildGraph(rows(), 'en');

  it('keeps a record and everything within two links of it', () => {
    const near = nearTo(graph, 'activity:AC-RA1-0001')!;
    expect(keys(near)).toEqual(['activity:AC-RA1-0001', 'decision:DC-001', 'deliverable:DL-RA1-001', 'evidence:EV-001', 'milestone:MS-001', 'workstream:WS-RA1-01']);
  });

  it('is null for a record that is not on the graph', () => {
    expect(nearTo(graph, 'deliverable:DL-RA9-999')).toBeNull();
  });
});

describe('folding a crowded graph', () => {
  const graph = buildGraph(rows(), 'en');

  it('leaves a small graph as it is', () => {
    expect(foldLeaves(graph)).toBe(graph);
  });

  it('folds activities and milestones into their deliverable, with their count and their lines', () => {
    const folded = foldLeaves(graph, 3);
    expect(folded.nodes.some((n) => n.key === 'activity:AC-RA1-0001' || n.key === 'milestone:MS-001')).toBe(false);
    expect(node(folded, 'deliverable:DL-RA1-001').folded).toBe(2);
    // A milestone under no deliverable stays, and its dependency now points at the deliverable.
    expect(folded.nodes.some((n) => n.key === 'milestone:MS-002')).toBe(true);
    expect(has(folded, 'milestone:MS-002', 'deliverable:DL-RA1-001', 'waits')).toBe(true);
    // The first graph is not changed.
    expect(node(graph, 'deliverable:DL-RA1-001').folded).toBe(0);
  });

  it('never folds away the record that must show (the open one, or the centre of "near this")', () => {
    const folded = foldLeaves(graph, 3, 'milestone:MS-001');
    expect(folded.nodes.some((n) => n.key === 'milestone:MS-001')).toBe(true);
    expect(folded.nodes.some((n) => n.key === 'activity:AC-RA1-0001')).toBe(false);
    expect(node(folded, 'deliverable:DL-RA1-001').folded).toBe(1);
    expect(has(folded, 'deliverable:DL-RA1-001', 'milestone:MS-001', 'chain')).toBe(true);
  });

  it('thins a drawing of more than 80 dots', () => {
    expect(MAX_DOTS).toBe(80);
  });
});

describe('the most one drawing holds', () => {
  const graph = buildGraph(rows(), 'en');

  it('leaves a graph within the limit as it is', () => {
    expect(capGraph(graph)).toBe(graph);
    expect(capGraph(graph, graph.nodes.length)).toBe(graph);
  });

  it('keeps the reforms, then the records with the most links, and drops the lines of the rest', () => {
    const capped = capGraph(graph, 5);
    // Both reforms, then the deliverable and the workstream (the most links), then DC-001, which
    // ties with EV-001 on three links and comes first by key.
    expect(keys(capped)).toEqual(['decision:DC-001', 'deliverable:DL-RA1-001', 'reform:RA1', 'reform:RA2', 'workstream:WS-RA1-01']);
    const kept = new Set(keys(capped));
    expect(capped.links.every((l) => kept.has(l.from) && kept.has(l.to))).toBe(true);
    expect(has(capped, 'decision:DC-001', 'deliverable:DL-RA1-001', 'decided')).toBe(true);
    expect(capped.links.some((l) => l.from === 'evidence:EV-001')).toBe(false);
  });

  it('keeps the records it is told to keep before better connected ones', () => {
    const capped = capGraph(graph, 5, new Set(['evidence:EV-002', 'milestone:MS-090']));
    expect(keys(capped)).toEqual(['deliverable:DL-RA1-001', 'evidence:EV-002', 'milestone:MS-090', 'reform:RA1', 'reform:RA2']);
  });

  it('always keeps the record that must show, even when more records than fit are told to stay', () => {
    // In the Gaps view every record with a gap is told to stay. When there are more of them than
    // the drawing holds, the open record must not be the one that is left out.
    const others = new Set(keys(graph).filter((k) => !k.startsWith('reform:')));
    const without = new Set(keys(capGraph(graph, 5, others)));
    const leftOut = keys(graph).filter((k) => !without.has(k));
    const mustShow = leftOut[leftOut.length - 1]!;
    const capped = capGraph(graph, 5, others, mustShow);
    expect(keys(capped)).toHaveLength(5);
    expect(keys(capped)).toContain(mustShow);
    expect(keys(capped)).toEqual(expect.arrayContaining(['reform:RA1', 'reform:RA2']));
    // With no such record the choice is as before.
    expect(keys(capGraph(graph, 5, others, null))).toEqual([...without].sort());
  });

  it('chooses the same records whatever order they arrive in', () => {
    const reversed = { nodes: [...graph.nodes].reverse(), links: [...graph.links].reverse() };
    expect(keys(capGraph(reversed, 6))).toEqual(keys(capGraph(graph, 6)));
  });
});

describe('layout', () => {
  const graph = filterGraph(buildGraph(rows(), 'en'), { reform: null, kinds: ALL });
  const placed = layoutGraph(graph);

  it('puts the same records in the same places every time, whatever order they arrive in', () => {
    expect(layoutGraph(graph)).toEqual(placed);
    expect(layoutGraph({ nodes: [...graph.nodes].reverse(), links: [...graph.links].reverse() })).toEqual(placed);
  });

  it('keeps every dot inside the frame, with room to follow the pointer', () => {
    for (const n of placed.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(FRAME.pad);
      expect(n.x).toBeLessThanOrEqual(FRAME.width - FRAME.pad);
      expect(n.y).toBeGreaterThanOrEqual(FRAME.pad);
      expect(n.y).toBeLessThanOrEqual(FRAME.height - FRAME.pad);
    }
  });

  it('puts no two dots on the same spot', () => {
    const spots = new Set(placed.nodes.map((n) => `${n.x},${n.y}`));
    expect(spots.size).toBe(placed.nodes.length);
  });

  it('draws a reform larger than an activity, and counts each dot’s lines', () => {
    const reform = placed.nodes.find((n) => n.key === 'reform:RA1')!;
    const activity = placed.nodes.find((n) => n.key === 'activity:AC-RA1-0001')!;
    expect(reform.r).toBeGreaterThan(activity.r);
    expect(activity.degree).toBe(1);
  });

  it('points each line at its two dots', () => {
    for (const l of placed.links) {
      expect(placed.nodes[l.a]!.key).toBe(l.from);
      expect(placed.nodes[l.b]!.key).toBe(l.to);
    }
  });

  it('lays out a graph with one dot, or none', () => {
    expect(layoutGraph({ nodes: [], links: [] }).nodes).toEqual([]);
    const one = layoutGraph({ nodes: [graph.nodes.find((n) => n.key === 'reform:RA1')!], links: [] });
    expect(one.nodes[0]).toMatchObject({ x: FRAME.width / 2, y: FRAME.height / 2 });
  });
});

describe('names and addresses', () => {
  it('opens each kind of record on its own page', () => {
    expect(recordHref({ kind: 'deliverable', id: 'DL-RA1-001' })).toBe('/items/deliverable/DL-RA1-001');
    expect(recordHref({ kind: 'milestone', id: 'MS-001' })).toBe('/items/milestone/MS-001');
    expect(recordHref({ kind: 'reform', id: 'RA1' })).toBe('/pathway?reform=RA1');
    expect(recordHref({ kind: 'risk', id: 'RK-001' })).toBe('/risks?risk=RK-001');
    expect(recordHref({ kind: 'decision', id: 'DC-001' })).toBe('/governance?decision=DC-001');
    expect(recordHref({ kind: 'indicator', id: 'O1.1' })).toBe('/merl?indicator=O1.1');
  });

  it('has no page to open for evidence or an institution', () => {
    expect(recordHref({ kind: 'evidence', id: 'EV-001' })).toBeNull();
    expect(recordHref({ kind: 'institution', id: 'BCC' })).toBeNull();
  });

  it('titles a record with its ID and name, and an institution with its name', () => {
    expect(nodeTitle({ kind: 'risk', id: 'RK-001', name: 'Sequencing depends on coordination' })).toBe('RK-001: Sequencing depends on coordination');
    expect(nodeTitle({ kind: 'institution', id: 'BCC', name: 'BCC' })).toBe('BCC');
  });

  it('labels a dot with its ID, and cuts a long institution name short', () => {
    expect(nodeLabel({ id: 'DL-RA1-001' })).toBe('DL-RA1-001');
    expect(nodeLabel({ id: 'BCC / relevant public institutions to confirm' })).toBe('BCC / relevant public i…');
  });

  it('cuts a long text to a length, and leaves a short one alone', () => {
    expect(shorten('Agricultural Finance', 20)).toBe('Agricultural Finance');
    expect(shorten('Agricultural Finance', 12)).toBe('Agricultura…');
  });
});
````

- [ ] **Step 2: Run it and see it fail**

```bash
npx vitest run --project unit tests/unit/link-graph.test.ts 2>&1 | tail -12
```

Expected: FAIL. The file `src/lib/link-graph` cannot be found.

- [ ] **Step 3: Write the code**

Create `src/lib/link-graph.ts`:

<!-- file: src/lib/link-graph.ts -->
````ts
// The Connections graph (decision 212): the programme's records as dots and the links between
// them as lines. Pure functions, no database and no browser: rows in, a laid-out graph out, so
// the server draws the same picture for the same records every time.
import type { Lang } from '../i18n';
import { titleParts } from './link-search';

export const NODE_KINDS = ['reform', 'workstream', 'deliverable', 'activity', 'milestone', 'evidence', 'risk', 'decision', 'institution', 'indicator'] as const;
export type NodeKind = (typeof NODE_KINDS)[number];
export const LINK_KINDS = ['chain', 'supports', 'threatens', 'decided', 'owns', 'measures', 'waits'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
/** Kinds that belong to no single reform: they stay on a reform's graph when linked into it. */
const CROSS_KINDS: readonly NodeKind[] = ['evidence', 'risk', 'decision', 'institution', 'indicator'];
/** Kinds a person can switch off. Reforms always show: they hold the picture together. */
export const OPTIONAL_KINDS = NODE_KINDS.filter((k) => k !== 'reform');
/** Indicators start switched off, and only programme staff can read them. */
export const DEFAULT_KINDS: readonly NodeKind[] = NODE_KINDS.filter((k) => k !== 'indicator');

export function isNodeKind(value: unknown): value is NodeKind {
  return typeof value === 'string' && (NODE_KINDS as readonly string[]).includes(value);
}
export const nodeKey = (kind: string, id: string): string => `${kind}:${id}`;

/** What the one query returns (src/lib/link-graph-sql.ts). */
export type GraphRows = {
  reforms: { reform_id: string; name_en: string; name_fr: string | null }[];
  items: {
    object_type: 'workstream' | 'deliverable' | 'activity' | 'milestone';
    object_id: string;
    name: string;
    status: string;
    reform_id: string | null;
    parent_type: string | null;
    parent_id: string | null;
    owner_institution: string | null;
    is_sample: boolean;
  }[];
  evidence: { evidence_id: string; title: string; validation_status: string; link_count: number }[];
  risks: { risk_id: string; description: string; status: string; link_count: number; beyond_reform: number }[];
  decisions: { decision_id: string; summary: string; status: string; link_count: number; beyond_reform: number }[];
  indicators: { indicator_code: string; name_en: string; name_fr: string | null }[];
  links: { kind: 'supports' | 'threatens' | 'decided' | 'measures' | 'waits'; from_type: string; from_id: string; to_type: string; to_id: string }[];
  stages: { stage_record_id: string; reform_id: string; label_en: string; label_fr: string }[];
};

export type GraphNode = {
  /** kind:id, the node's name in page addresses (?item=, ?near=). */
  key: string;
  kind: NodeKind;
  /** The record's ID, or an institution's name exactly as written. */
  id: string;
  name: string;
  status: string | null;
  /** The reform it sits under. Null for programme-wide milestones and for kinds that cross reforms. */
  reformId: string | null;
  /** The key of the record it sits under in the delivery chain. */
  parent: string | null;
  /** Items only: the institution that owns it, its own or the one it inherits from up the chain. */
  owner: string | null;
  /** Evidence whose file has not been validated yet (drawn hollow). */
  pending: boolean;
  sample: boolean;
  /** Evidence, risks, decisions: how many links the record has in the database, shown or not. */
  linkCount: number;
  /** Risks and decisions: how many of those links point at something other than a reform. */
  beyondReform: number;
  /** A deliverable standing in for this many activities and milestones on a crowded graph. */
  folded: number;
};
export type GraphLink = {
  from: string;
  to: string;
  kind: LinkKind;
  /** Names of the pathway stages the link was recorded against (drawn as a link to the reform). */
  stages: string[];
};
export type Graph = { nodes: GraphNode[]; links: GraphLink[] };

const blankNode = { status: null, reformId: null, parent: null, owner: null, pending: false, sample: false, linkCount: 0, beyondReform: 0, folded: 0 };

/** Rows in, dots and lines out. A link whose other end the person may not read is left out. */
export function buildGraph(rows: GraphRows, lang: Lang): Graph {
  const nodes = new Map<string, GraphNode>();
  const add = (kind: NodeKind, id: string, name: string, extra: Partial<GraphNode> = {}): string => {
    const key = nodeKey(kind, id);
    nodes.set(key, { ...blankNode, key, kind, id, name, ...extra });
    return key;
  };
  const inLang = (en: string, fr: string | null) => (lang === 'fr' && fr ? fr : en);

  for (const r of rows.reforms) add('reform', r.reform_id, inLang(r.name_en, r.name_fr), { reformId: r.reform_id });
  const itemKeys: string[] = [];
  for (const i of rows.items) {
    itemKeys.push(nodeKey(i.object_type, i.object_id));
    add(i.object_type, i.object_id, i.name, {
      status: i.status,
      reformId: i.reform_id,
      parent: i.parent_type && i.parent_id ? nodeKey(i.parent_type, i.parent_id) : null,
      owner: i.owner_institution,
      sample: i.is_sample,
    });
  }
  for (const e of rows.evidence) add('evidence', e.evidence_id, e.title, { status: e.validation_status, pending: e.validation_status === 'pending', linkCount: e.link_count });
  for (const r of rows.risks) add('risk', r.risk_id, r.description, { status: r.status, linkCount: r.link_count, beyondReform: r.beyond_reform });
  for (const d of rows.decisions) add('decision', d.decision_id, d.summary, { status: d.status, linkCount: d.link_count, beyondReform: d.beyond_reform });
  for (const i of rows.indicators) add('indicator', i.indicator_code, inLang(i.name_en, i.name_fr));

  const links: GraphLink[] = [];
  const byId = new Map<string, GraphLink>();
  const link = (from: string, to: string, kind: LinkKind, stage: string | null = null) => {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return;
    const id = `${kind}|${from}|${to}`;
    let known = byId.get(id);
    if (!known) {
      known = { from, to, kind, stages: [] };
      byId.set(id, known);
      links.push(known);
    }
    if (stage && !known.stages.includes(stage)) known.stages.push(stage);
  };

  // The delivery chain, and the owner each item has: its own, or the nearest one above it.
  const items = itemKeys.map((key) => nodes.get(key)!);
  for (const n of items) if (n.parent) link(n.parent, n.key, 'chain');
  const own = new Map(items.map((n) => [n.key, n.owner]));
  for (const n of items) {
    let at: GraphNode | undefined = n;
    const walked = new Set<string>();
    while (at && !own.get(at.key) && at.parent && !walked.has(at.key)) {
      walked.add(at.key);
      at = nodes.get(at.parent);
    }
    n.owner = (at && own.get(at.key)) || null;
  }
  // One dot per institution name as written. Two spellings stay two dots: never merged by guessing.
  for (const [key, name] of own) {
    if (!name) continue;
    if (!nodes.has(nodeKey('institution', name))) add('institution', name, name);
    link(nodeKey('institution', name), key, 'owns');
  }

  // A link recorded against a pathway stage is drawn to that stage's reform.
  const stages = new Map(rows.stages.map((s) => [s.stage_record_id, s]));
  const end = (type: string, id: string): { key: string; stage: string | null } => {
    if (type !== 'reform_stage') return { key: nodeKey(type, id), stage: null };
    const s = stages.get(id);
    return s ? { key: nodeKey('reform', s.reform_id), stage: inLang(s.label_en, s.label_fr) } : { key: '', stage: null };
  };
  for (const l of rows.links) {
    const from = end(l.from_type, l.from_id);
    const to = end(l.to_type, l.to_id);
    link(from.key, to.key, l.kind, to.stage ?? from.stage);
  }
  return { nodes: [...nodes.values()], links };
}

function within(links: GraphLink[], nodes: GraphNode[]): GraphLink[] {
  const keys = new Set(nodes.map((n) => n.key));
  return links.filter((l) => keys.has(l.from) && keys.has(l.to));
}

/** Every node's neighbours, whichever way the link points. */
export function neighbours(graph: Graph): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>(graph.nodes.map((n) => [n.key, new Set<string>()]));
  for (const l of graph.links) {
    map.get(l.from)?.add(l.to);
    map.get(l.to)?.add(l.from);
  }
  return map;
}

export type GraphFilter = { reform: string | null; kinds: ReadonlySet<NodeKind> };

/** The record types a person ticked, and one reform with whatever is linked into it. */
export function filterGraph(graph: Graph, filter: GraphFilter): Graph {
  let nodes = graph.nodes.filter((n) => n.kind === 'reform' || filter.kinds.has(n.kind));
  let links = within(graph.links, nodes);
  if (filter.reform) {
    const inside = new Set(nodes.filter((n) => n.reformId === filter.reform).map((n) => n.key));
    const touching = new Set<string>();
    for (const l of links) {
      if (inside.has(l.from)) touching.add(l.to);
      if (inside.has(l.to)) touching.add(l.from);
    }
    nodes = nodes.filter((n) => inside.has(n.key) || (CROSS_KINDS.includes(n.kind) && touching.has(n.key)));
    links = within(links, nodes);
  }
  return { nodes, links };
}

export const NEAR_LINKS = 2;

/** One record and everything within two links of it. Null when the record is not on the graph. */
export function nearTo(graph: Graph, key: string, depth = NEAR_LINKS): Graph | null {
  if (!graph.nodes.some((n) => n.key === key)) return null;
  const next = neighbours(graph);
  const keep = new Set([key]);
  let edge = [key];
  for (let step = 0; step < depth; step += 1) {
    const found: string[] = [];
    for (const at of edge) {
      for (const other of next.get(at) ?? []) {
        if (!keep.has(other)) {
          keep.add(other);
          found.push(other);
        }
      }
    }
    edge = found;
  }
  const nodes = graph.nodes.filter((n) => keep.has(n.key));
  return { nodes, links: within(graph.links, nodes) };
}

/**
 * The most dots one drawing holds. It comes from the page's weight on Slow 3G, 150 KB in all, of
 * which the shell, the stylesheet and a full page of the table take about 115 KB: a dot with its
 * lines and its label is about 0.4 KB. A graph with more is thinned in two steps (foldLeaves, then
 * capGraph). The table under the graph always lists everything.
 */
export const MAX_DOTS = 80;

/**
 * Step one for a crowded graph (more than 80 dots): each deliverable's activities and milestones
 * fold into the deliverable, which then carries their count and their links. The record named by `keep` (the one whose panel is
 * open, or the centre of "near this") is never folded away.
 */
export function foldLeaves(graph: Graph, above = MAX_DOTS, keep: string | null = null): Graph {
  if (graph.nodes.length <= above) return graph;
  const byKey = new Map(graph.nodes.map((n) => [n.key, n]));
  const into = new Map<string, string>();
  for (const n of graph.nodes) {
    if (n.key !== keep && (n.kind === 'activity' || n.kind === 'milestone') && n.parent && byKey.get(n.parent)?.kind === 'deliverable') into.set(n.key, n.parent);
  }
  const counts = new Map<string, number>();
  for (const parent of into.values()) counts.set(parent, (counts.get(parent) ?? 0) + 1);
  const nodes = graph.nodes.filter((n) => !into.has(n.key)).map((n) => (counts.has(n.key) ? { ...n, folded: counts.get(n.key)! } : n));
  const links: GraphLink[] = [];
  const seen = new Map<string, GraphLink>();
  for (const l of graph.links) {
    const from = into.get(l.from) ?? l.from;
    const to = into.get(l.to) ?? l.to;
    if (from === to) continue;
    const id = `${l.kind}|${from}|${to}`;
    const known = seen.get(id);
    if (known) {
      for (const s of l.stages) if (!known.stages.includes(s)) known.stages.push(s);
    } else {
      const copy = { ...l, from, to, stages: [...l.stages] };
      seen.set(id, copy);
      links.push(copy);
    }
  }
  return { nodes, links };
}

/**
 * Step two, if folding was not enough: past 80 dots it keeps `keep` (the record that must show: the
 * open one, or the centre of "near this"), then the reforms, then the records named in `first` (in
 * the Gaps view, the records with a gap), then the records with the most links, and drops the rest
 * with their lines. `keep` has a place of its own: there can be more records in `first` than the
 * drawing holds. Ties go by key, so the choice never changes.
 */
export function capGraph(graph: Graph, max = MAX_DOTS, first: ReadonlySet<string> = new Set(), keep: string | null = null): Graph {
  if (graph.nodes.length <= max) return graph;
  const next = neighbours(graph);
  const rank = (n: GraphNode) => (n.key === keep ? 0 : n.kind === 'reform' ? 1 : first.has(n.key) ? 2 : 3);
  const degree = (n: GraphNode) => next.get(n.key)?.size ?? 0;
  const kept = new Set(
    [...graph.nodes]
      .sort((a, b) => rank(a) - rank(b) || degree(b) - degree(a) || (a.key < b.key ? -1 : 1))
      .slice(0, max)
      .map((n) => n.key),
  );
  const nodes = graph.nodes.filter((n) => kept.has(n.key));
  return { nodes, links: within(graph.links, nodes) };
}

// ---- Layout ------------------------------------------------------------------------------------

export type PlacedNode = GraphNode & { x: number; y: number; r: number; degree: number };
export type PlacedLink = GraphLink & { a: number; b: number };
export type PlacedGraph = { nodes: PlacedNode[]; links: PlacedLink[]; width: number; height: number; pad: number };

/** The drawing's size in SVG units. The margin is the room the drawing has to follow the pointer. */
export const FRAME = { width: 1200, height: 720, pad: 90 } as const;

const BASE_RADIUS: Record<NodeKind, number> = { reform: 15, workstream: 8, deliverable: 6.5, activity: 4.5, milestone: 5.5, evidence: 5.5, risk: 5.5, decision: 5.5, institution: 6.5, indicator: 4.5 };
const SPRING: Record<LinkKind, number> = { chain: 55, owns: 80, supports: 90, threatens: 90, decided: 90, measures: 90, waits: 70 };

/** FNV-1a: a number from a record's key, so its starting place never changes. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
/** mulberry32: a small seeded random number generator. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Places every dot. A small force layout: dots push each other apart, links pull their ends
 * together, and each dot leans towards its reform. Reforms are pinned apart first, so each keeps
 * its own region. It runs a fixed number of steps from starting places taken from the record IDs,
 * so the same records always land in the same places (no Math.random, no clock).
 */
export function layoutGraph(graph: Graph, frame: { width: number; height: number; pad: number } = FRAME): PlacedGraph {
  const nodes = [...graph.nodes].sort((p, q) => (p.key < q.key ? -1 : p.key > q.key ? 1 : 0));
  const index = new Map(nodes.map((n, i) => [n.key, i]));
  const links = graph.links
    .map((l) => ({ ...l, a: index.get(l.from) ?? -1, b: index.get(l.to) ?? -1 }))
    .filter((l) => l.a >= 0 && l.b >= 0)
    .sort((p, q) => p.a - q.a || p.b - q.b || (p.kind < q.kind ? -1 : p.kind > q.kind ? 1 : 0));
  const n = nodes.length;
  const degree = new Array<number>(n).fill(0);
  for (const l of links) {
    degree[l.a]! += 1;
    degree[l.b]! += 1;
  }

  // Reforms sit on a ring around the centre; programme-wide milestones lean to a place below it.
  const SPREAD = 230;
  const reforms = nodes.filter((node) => node.kind === 'reform').map((node) => node.id);
  const anchors = new Map<string, { x: number; y: number }>();
  reforms.forEach((id, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / reforms.length;
    anchors.set(id, reforms.length === 1 ? { x: 0, y: 0 } : { x: Math.cos(angle) * SPREAD, y: Math.sin(angle) * SPREAD });
  });
  const centre = { x: 0, y: 0 };
  const programme = { x: 0, y: SPREAD * 1.7 };
  const home = nodes.map((node) => {
    if (node.reformId && anchors.has(node.reformId)) return anchors.get(node.reformId)!;
    return node.kind === 'milestone' ? programme : centre;
  });
  const pinned = nodes.map((node) => node.kind === 'reform');
  const x = new Array<number>(n);
  const y = new Array<number>(n);
  nodes.forEach((node, i) => {
    const random = seeded(hash(node.key));
    x[i] = home[i]!.x + (pinned[i] ? 0 : (random() - 0.5) * 240);
    y[i] = home[i]!.y + (pinned[i] ? 0 : (random() - 0.5) * 240);
  });

  const steps = n > 400 ? 150 : 300;
  const fx = new Array<number>(n);
  const fy = new Array<number>(n);
  for (let step = 0; step < steps; step += 1) {
    fx.fill(0);
    fy.fill(0);
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const dx = x[i]! - x[j]!;
        const dy = y[i]! - y[j]!;
        const d2 = dx * dx + dy * dy + 0.01;
        const d = Math.sqrt(d2);
        const push = 1800 / d2;
        fx[i]! += (dx / d) * push;
        fy[i]! += (dy / d) * push;
        fx[j]! -= (dx / d) * push;
        fy[j]! -= (dy / d) * push;
      }
    }
    for (const l of links) {
      const dx = x[l.b]! - x[l.a]!;
      const dy = y[l.b]! - y[l.a]!;
      const d = Math.sqrt(dx * dx + dy * dy) + 0.01;
      const pull = (d - SPRING[l.kind]) * 0.05;
      fx[l.a]! += (dx / d) * pull;
      fy[l.a]! += (dy / d) * pull;
      fx[l.b]! -= (dx / d) * pull;
      fy[l.b]! -= (dy / d) * pull;
    }
    const heat = 24 * (1 - step / steps) + 0.5;
    for (let i = 0; i < n; i += 1) {
      if (pinned[i]) continue;
      const lean = nodes[i]!.reformId ? 0.02 : 0.008;
      const mx = fx[i]! + (home[i]!.x - x[i]!) * lean;
      const my = fy[i]! + (home[i]!.y - y[i]!) * lean;
      const size = Math.sqrt(mx * mx + my * my) + 0.01;
      const move = Math.min(size, heat);
      x[i]! += (mx / size) * move;
      y[i]! += (my / size) * move;
    }
  }

  // Fit the drawing inside the frame's margin.
  const minX = Math.min(...x, 0);
  const maxX = Math.max(...x, 0);
  const minY = Math.min(...y, 0);
  const maxY = Math.max(...y, 0);
  const fit = (value: number, min: number, max: number, size: number) =>
    max - min < 1 ? size / 2 : frame.pad + ((value - min) / (max - min)) * (size - 2 * frame.pad);
  const round = (value: number) => Math.round(value * 10) / 10;
  const placed: PlacedNode[] = nodes.map((node, i) => ({
    ...node,
    x: round(fit(x[i]!, minX, maxX, frame.width)),
    y: round(fit(y[i]!, minY, maxY, frame.height)),
    r: round(BASE_RADIUS[node.kind] + Math.min(5, Math.sqrt(degree[i]!))),
    degree: degree[i]!,
  }));
  return { nodes: placed, links, width: frame.width, height: frame.height, pad: frame.pad };
}

/** Where "Open the record" goes. Null for kinds with no page of their own that everyone may open. */
export function recordHref(node: Pick<GraphNode, 'kind' | 'id'>): string | null {
  const id = encodeURIComponent(node.id);
  switch (node.kind) {
    case 'workstream':
    case 'deliverable':
    case 'activity':
    case 'milestone':
      return `/items/${node.kind}/${id}`;
    case 'reform':
      return `/pathway?reform=${id}`;
    case 'risk':
      return `/risks?risk=${id}`;
    case 'decision':
      return `/governance?decision=${id}`;
    case 'indicator':
      return `/merl?indicator=${id}`;
    default:
      return null;
  }
}

/** A dot's full name: its tooltip, what a screen reader says, and what search looks in. */
export function nodeTitle(node: Pick<GraphNode, 'kind' | 'id' | 'name'>): string {
  return node.kind === 'institution' ? node.name : `${node.id}: ${node.name}`;
}

/** A text cut to `max` characters, ending in an ellipsis when something was cut. */
export function shorten(text: string, max: number): string {
  return titleParts(text, max).title;
}

const LABEL_MAX = 24;
/** The short text beside a dot: the record's ID, or the start of an institution's name. */
export function nodeLabel(node: Pick<GraphNode, 'id'>): string {
  return shorten(node.id, LABEL_MAX);
}
````

- [ ] **Step 4: Run it and see it pass**

```bash
npx vitest run --project unit tests/unit/link-graph.test.ts 2>&1 | tail -5
```

Expected: `Tests  36 passed (36)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/link-graph.ts tests/unit/link-graph.test.ts && git commit -m "Build, filter, thin and place the Connections graph"
```

---

## Task 3: Gaps

**Files:**
- Create: `src/lib/link-gaps.ts`
- Test: `tests/unit/link-gaps.test.ts`

Facts about links, worked out in one place. Each kind of gap has a fixture that has it and one that
does not. `GAP_RULE` names the gate rule that covers the same fact (B09, B16) so the panel can link
to the Rules page. This file does not read `rules/dq_rules.v1.json` and must not restate a rule.

- [ ] **Step 1: Write the failing test**

Create `tests/unit/link-gaps.test.ts`:

<!-- file: tests/unit/link-gaps.test.ts -->
````ts
// Gaps on the Connections graph (decision 212): for each gap, one record that has it and one
// that does not.
import { describe, expect, it } from 'vitest';
import { RULE_SET_V1 } from '../../src/lib/gate/rules';
import { GAP_KINDS, GAP_RULE_IDS, gapCounts, gapRule, gapsFor, isGapKind } from '../../src/lib/link-gaps';
import { buildGraph, type GraphRows } from '../../src/lib/link-graph';

type Item = GraphRows['items'][number];
const item = (object_type: Item['object_type'], object_id: string, parent_type: string | null, parent_id: string | null, extra: Partial<Item> = {}): Item => ({
  object_type,
  object_id,
  name: object_id,
  status: 'on_track',
  reform_id: 'RA1',
  parent_type,
  parent_id,
  owner_institution: null,
  is_sample: false,
  ...extra,
});

const ROWS: GraphRows = {
  reforms: [{ reform_id: 'RA1', name_en: 'Agricultural Finance', name_fr: null }],
  items: [
    item('workstream', 'WS-RA1-01', 'reform', 'RA1', { owner_institution: 'BCC' }),
    // Has evidence, and inherits its owner from the workstream: no gap.
    item('deliverable', 'DL-RA1-001', 'workstream', 'WS-RA1-01'),
    // No evidence.
    item('deliverable', 'DL-RA1-002', 'workstream', 'WS-RA1-01'),
    // Marked complete: with no evidence, and with evidence.
    item('milestone', 'MS-001', 'deliverable', 'DL-RA1-001', { status: 'complete' }),
    item('milestone', 'MS-002', 'deliverable', 'DL-RA1-001', { status: 'complete' }),
    // Cancelled: nothing is asked of it.
    item('activity', 'AC-RA1-0001', 'deliverable', 'DL-RA1-001', { status: 'cancelled' }),
    // A workstream with no owner anywhere above it.
    item('workstream', 'WS-RA1-02', 'reform', 'RA1'),
  ],
  evidence: [
    { evidence_id: 'EV-001', title: 'Linked', validation_status: 'validated', link_count: 2 },
    { evidence_id: 'EV-002', title: 'Linked to nothing', validation_status: 'pending', link_count: 0 },
  ],
  risks: [
    { risk_id: 'RK-001', description: 'Only on the reform', status: 'open', link_count: 1, beyond_reform: 0 },
    { risk_id: 'RK-002', description: 'On a deliverable', status: 'open', link_count: 2, beyond_reform: 1 },
    { risk_id: 'RK-003', description: 'On nothing', status: 'open', link_count: 0, beyond_reform: 0 },
    { risk_id: 'RK-004', description: 'Closed, only on the reform', status: 'closed', link_count: 1, beyond_reform: 0 },
  ],
  decisions: [
    { decision_id: 'DC-001', summary: 'Only on the reform', status: 'open', link_count: 1, beyond_reform: 0 },
    { decision_id: 'DC-002', summary: 'On a deliverable', status: 'open', link_count: 1, beyond_reform: 1 },
  ],
  indicators: [],
  links: [
    { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'deliverable', to_id: 'DL-RA1-001' },
    { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'milestone', to_id: 'MS-002' },
    { kind: 'threatens', from_type: 'risk', from_id: 'RK-001', to_type: 'reform', to_id: 'RA1' },
    { kind: 'threatens', from_type: 'risk', from_id: 'RK-002', to_type: 'deliverable', to_id: 'DL-RA1-001' },
    { kind: 'decided', from_type: 'decision', from_id: 'DC-001', to_type: 'reform', to_id: 'RA1' },
    { kind: 'decided', from_type: 'decision', from_id: 'DC-002', to_type: 'deliverable', to_id: 'DL-RA1-001' },
  ],
  stages: [],
};

const gaps = gapsFor(buildGraph(ROWS, 'en'));
const of = (key: string) => gaps.get(key) ?? [];

describe('gaps', () => {
  it('no evidence: a deliverable, activity or milestone that nothing supports', () => {
    expect(of('deliverable:DL-RA1-002')).toEqual(['no_evidence']);
    expect(of('deliverable:DL-RA1-001')).toEqual([]);
    // A workstream is never asked for evidence.
    expect(of('workstream:WS-RA1-01')).toEqual([]);
  });

  it('complete with no evidence: named as that, not as plain "no evidence"', () => {
    expect(of('milestone:MS-001')).toEqual(['complete_no_evidence']);
    expect(of('milestone:MS-002')).toEqual([]);
  });

  it('no owner: an item with no institution of its own and none above it', () => {
    expect(of('workstream:WS-RA1-02')).toEqual(['no_owner']);
    expect(of('deliverable:DL-RA1-001')).toEqual([]);
  });

  it('linked only to a reform: a risk or decision tied to nothing more exact', () => {
    expect(of('risk:RK-001')).toEqual(['reform_only']);
    expect(of('decision:DC-001')).toEqual(['reform_only']);
    expect(of('risk:RK-002')).toEqual([]);
    expect(of('decision:DC-002')).toEqual([]);
  });

  it('linked to nothing: evidence, a risk or a decision with no link at all', () => {
    expect(of('evidence:EV-002')).toEqual(['unlinked']);
    expect(of('risk:RK-003')).toEqual(['unlinked']);
    expect(of('evidence:EV-001')).toEqual([]);
  });

  it('asks nothing of work that is over', () => {
    expect(of('activity:AC-RA1-0001')).toEqual([]);
    expect(of('risk:RK-004')).toEqual([]);
  });

  it('counts the records that have each gap', () => {
    expect(gapCounts(gaps)).toEqual({ no_evidence: 1, complete_no_evidence: 1, no_owner: 1, reform_only: 2, unlinked: 2 });
  });

  it('knows its own kinds', () => {
    expect(GAP_KINDS.every(isGapKind)).toBe(true);
    expect(isGapKind('missing')).toBe(false);
  });

  it('points at the gate rule for the same fact, and only at rules that exist', () => {
    expect(gapRule('complete_no_evidence', 'milestone')).toBe('B09');
    expect(gapRule('unlinked', 'evidence')).toBe('B16');
    // The rule about unlinked evidence says nothing about risks or decisions.
    expect(gapRule('unlinked', 'risk')).toBeNull();
    expect(gapRule('no_owner', 'workstream')).toBeNull();
    const ids = RULE_SET_V1.rules.map((r) => r.id);
    for (const rule of Object.values(GAP_RULE_IDS)) expect(ids).toContain(rule);
  });
});
````

- [ ] **Step 2: Run it and see it fail**

```bash
npx vitest run --project unit tests/unit/link-gaps.test.ts 2>&1 | tail -12
```

Expected: FAIL. The file `src/lib/link-gaps` cannot be found.

- [ ] **Step 3: Write the code**

Create `src/lib/link-gaps.ts`:

<!-- file: src/lib/link-gaps.ts -->
````ts
// Gaps on the Connections graph (decision 212): what is not connected. Facts about links, worked
// out in one place. The graph never passes or fails anything: the data quality gate still decides.
// Where the gate has a rule for the same fact, the gap names that rule so the page can point to it.
import type { Graph, GraphNode, NodeKind } from './link-graph';

export const GAP_KINDS = ['no_evidence', 'complete_no_evidence', 'no_owner', 'reform_only', 'unlinked'] as const;
export type GapKind = (typeof GAP_KINDS)[number];

/** The gate rules that check the same facts (rules/dq_rules.v1.json). The rules decide; a gap only points. */
export const GAP_RULE_IDS = { completeNoEvidence: 'B09', evidenceUnlinked: 'B16' } as const;

/** The gate rule for this gap on this kind of record, if there is one. B16 is about evidence only. */
export function gapRule(gap: GapKind, kind: NodeKind): string | null {
  if (gap === 'complete_no_evidence') return GAP_RULE_IDS.completeNoEvidence;
  if (gap === 'unlinked' && kind === 'evidence') return GAP_RULE_IDS.evidenceUnlinked;
  return null;
}

export function isGapKind(value: unknown): value is GapKind {
  return typeof value === 'string' && (GAP_KINDS as readonly string[]).includes(value);
}

const NEEDS_EVIDENCE = new Set(['deliverable', 'activity', 'milestone']);
const NEEDS_OWNER = new Set(['workstream', 'deliverable', 'activity', 'milestone']);
/** Work that is over: nobody will add evidence or an owner to it now. */
const OVER = new Set(['cancelled', 'closed']);

/** The gaps of every record that has one, by the record's key. Give it the whole graph, before any filter. */
export function gapsFor(graph: Graph): Map<string, GapKind[]> {
  const supported = new Set(graph.links.filter((l) => l.kind === 'supports').map((l) => l.to));
  const gaps = new Map<string, GapKind[]>();
  for (const node of graph.nodes) {
    const found = gapsOf(node, supported.has(node.key));
    if (found.length > 0) gaps.set(node.key, found);
  }
  return gaps;
}

function gapsOf(node: GraphNode, hasEvidence: boolean): GapKind[] {
  if (node.status !== null && OVER.has(node.status)) return [];
  const found: GapKind[] = [];
  if (NEEDS_EVIDENCE.has(node.kind) && !hasEvidence) found.push(node.status === 'complete' ? 'complete_no_evidence' : 'no_evidence');
  if (NEEDS_OWNER.has(node.kind) && !node.owner) found.push('no_owner');
  if (node.kind === 'risk' || node.kind === 'decision') {
    if (node.linkCount === 0) found.push('unlinked');
    else if (node.beyondReform === 0) found.push('reform_only');
  }
  if (node.kind === 'evidence' && node.linkCount === 0) found.push('unlinked');
  return found;
}

/** How many records have each gap. */
export function gapCounts(gaps: Map<string, GapKind[]>): Record<GapKind, number> {
  const counts = Object.fromEntries(GAP_KINDS.map((k) => [k, 0])) as Record<GapKind, number>;
  for (const found of gaps.values()) for (const kind of found) counts[kind] += 1;
  return counts;
}
````

- [ ] **Step 4: Run it and see it pass**

```bash
npx vitest run --project unit tests/unit/link-gaps.test.ts 2>&1 | tail -5
```

Expected: `Tests  9 passed (9)`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/link-gaps.ts tests/unit/link-gaps.test.ts && git commit -m "Work out the gaps on the Connections graph"
```

---

## Task 4: The query, and what each role gets from it

**Files:**
- Create: `src/lib/link-graph-sql.ts`
- Create: `src/lib/link-graph-server.ts`
- Test: `tests/db/link-graph.test.ts`

The database decides who sees what. The query reads the tables and views with the reader's rights,
so row-level security does the filtering. The test runs the same text as each role: a stranger gets
nothing, the six internal roles get everything, and a counterpart of RA1 gets RA1's records and the
shared ones, with no indicators and no dependencies even when asked for.

- [ ] **Step 1: Write the failing test**

Create `tests/db/link-graph.test.ts`:

<!-- file: tests/db/link-graph.test.ts -->
````ts
// The Connections graph (decision 212): what its one query returns to each role. The database
// decides (CLAUDE.md non-negotiable 1); the page only draws what comes back. The test runs the
// very text the page runs (src/lib/link-graph-sql.ts), as each role, inside a transaction that is
// rolled back.
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import type { GraphRows } from '../../src/lib/link-graph';
import { GRAPH_LOOKUPS, GRAPH_SQL } from '../../src/lib/link-graph-sql';
import { actAs, actAsServer, addActivity, addDecision, addDeliverable, addMilestone, addRisk, addWorkstream, type UserKey, withUsers } from './harness';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

const INTERNAL: UserKey[] = ['super_admin', 'programme_admin', 'lead_ra1', 'contributor_ra1', 'merl', 'viewer'];

async function graph(internal: boolean): Promise<GraphRows> {
  const { rows } = await client.query<GraphRows>(GRAPH_SQL, [internal, GRAPH_LOOKUPS]);
  return rows[0]!;
}

/**
 * Records in two reforms. In RA1: a workstream, an instrument, an activity and a milestone, with a
 * risk, a decision and four pieces of evidence. In RA2: a workstream and an instrument, with a
 * risk and a decision. A programme-wide milestone, a dependency and an indicator link.
 */
async function records(): Promise<void> {
  await addWorkstream(client, 'WS-RA1-81', 'RA1', { owner_institution: '  Test ministry  ' });
  await addDeliverable(client, 'DL-RA1-810', 'WS-RA1-81');
  await addActivity(client, 'AC-RA1-8101', 'DL-RA1-810');
  await addMilestone(client, 'MS-881', 'RA1', { deliverable_id: 'DL-RA1-810' });
  await addMilestone(client, 'MS-882', null);
  await addWorkstream(client, 'WS-RA2-81', 'RA2');
  await addDeliverable(client, 'DL-RA2-810', 'WS-RA2-81');
  await addRisk(client, 'RK-881', ['RA1']);
  await addRisk(client, 'RK-882', ['RA2']);
  await addDecision(client, 'DC-881', ['RA1']);
  await addDecision(client, 'DC-882', ['RA2']);
  await actAsServer(client);
  await client.query(
    `insert into evidence_items (evidence_id, title, evidence_type, access_level, validation_status) values
       ('EV-9881', 'Shared with partners', 'report', 'external', 'pending'),
       ('EV-9882', 'For programme staff only', 'report', 'internal', 'pending'),
       ('EV-9883', 'Restricted and rejected', 'report', 'restricted', 'rejected'),
       ('EV-9884', 'Linked to nothing', 'report', 'internal', 'pending')`,
  );
  await client.query(
    `insert into evidence_links (evidence_id, object_type, object_id) values
       ('EV-9881', 'deliverable', 'DL-RA1-810'),
       ('EV-9881', 'deliverable', 'DL-RA2-810'),
       ('EV-9882', 'deliverable', 'DL-RA1-810'),
       ('EV-9883', 'deliverable', 'DL-RA1-810')`,
  );
  await client.query("insert into risk_links (risk_id, object_type, object_id) values ('RK-881', 'deliverable', 'DL-RA1-810')");
  await client.query("insert into dependencies (from_type, from_id, to_type, to_id) values ('milestone', 'MS-881', 'deliverable', 'DL-RA1-810')");
  await client.query("insert into indicator_reform_links (indicator_code, reform_id) select indicator_code, 'RA1' from indicators order by indicator_code limit 1 on conflict do nothing");
}

const ids = <T>(rows: T[], key: keyof T) => rows.map((r) => String(r[key]));
const linksTo = (g: GraphRows, id: string) => g.links.filter((l) => l.to_id === id);

describe('the Connections query', () => {
  it('gives a signed-in person with no account nothing', async () => {
    await withUsers(client, async () => {
      await records();
      await actAs(client, randomUUID());
      const g = await graph(true);
      expect([g.reforms, g.items, g.evidence, g.risks, g.decisions, g.indicators, g.links, g.stages].map((list) => list.length)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    });
  });

  it.each(INTERNAL)('gives %s every record and every link', async (key) => {
    await withUsers(client, async (users) => {
      await records();
      await actAs(client, users[key]);
      const g = await graph(true);
      expect(ids(g.reforms, 'reform_id')).toEqual(['RA1', 'RA2', 'RA3']);
      const items = ids(g.items, 'object_id');
      for (const id of ['WS-RA1-81', 'DL-RA1-810', 'AC-RA1-8101', 'MS-881', 'MS-882', 'WS-RA2-81', 'DL-RA2-810']) expect(items).toContain(id);
      for (const id of ['RK-881', 'RK-882']) expect(ids(g.risks, 'risk_id')).toContain(id);
      for (const id of ['DC-881', 'DC-882']) expect(ids(g.decisions, 'decision_id')).toContain(id);
      for (const id of ['EV-9881', 'EV-9882', 'EV-9883', 'EV-9884']) expect(ids(g.evidence, 'evidence_id')).toContain(id);
      expect(g.indicators.length).toBeGreaterThan(0);
      expect(linksTo(g, 'DL-RA1-810').map((l) => l.kind).sort()).toEqual(['supports', 'supports', 'supports', 'threatens', 'waits']);
      expect(g.links.some((l) => l.kind === 'measures')).toBe(true);
    });
  });

  it('shapes each record for the graph: parents, reforms, trimmed owners and counts of links', async () => {
    await withUsers(client, async (users) => {
      await records();
      await actAs(client, users.viewer);
      const g = await graph(true);
      const item = (id: string) => g.items.find((i) => i.object_id === id)!;
      expect(item('WS-RA1-81')).toMatchObject({ object_type: 'workstream', reform_id: 'RA1', parent_type: 'reform', parent_id: 'RA1', owner_institution: 'Test ministry' });
      expect(item('DL-RA1-810')).toMatchObject({ object_type: 'deliverable', reform_id: 'RA1', parent_type: 'workstream', parent_id: 'WS-RA1-81', owner_institution: null });
      expect(item('AC-RA1-8101')).toMatchObject({ object_type: 'activity', reform_id: 'RA1', parent_type: 'deliverable', parent_id: 'DL-RA1-810' });
      expect(item('MS-881')).toMatchObject({ object_type: 'milestone', reform_id: 'RA1', parent_type: 'deliverable', parent_id: 'DL-RA1-810' });
      // Programme-wide: no reform and no parent.
      expect(item('MS-882')).toMatchObject({ reform_id: null, parent_type: null, parent_id: null });
      expect(g.evidence.find((e) => e.evidence_id === 'EV-9881')).toMatchObject({ validation_status: 'pending', link_count: 2 });
      expect(g.evidence.find((e) => e.evidence_id === 'EV-9884')).toMatchObject({ link_count: 0 });
      // RK-881 is linked to its reform and to an instrument; RK-882 to its reform only.
      expect(g.risks.find((r) => r.risk_id === 'RK-881')).toMatchObject({ link_count: 2, beyond_reform: 1 });
      expect(g.risks.find((r) => r.risk_id === 'RK-882')).toMatchObject({ link_count: 1, beyond_reform: 0 });
    });
  });

  it('leaves indicators out when they are not asked for', async () => {
    await withUsers(client, async (users) => {
      await records();
      await actAs(client, users.viewer);
      const g = await graph(false);
      expect(g.indicators).toEqual([]);
      expect(g.links.some((l) => l.kind === 'measures')).toBe(false);
    });
  });

  it('gives a government counterpart their own reform, and only what is shared with them', async () => {
    await withUsers(client, async (users) => {
      await records();
      await actAs(client, users.counterpart_ra1);
      // Asked for indicators as well: the database still refuses them.
      const g = await graph(true);
      expect(ids(g.reforms, 'reform_id')).toEqual(['RA1']);
      expect(g.items.every((i) => i.reform_id === 'RA1' || i.reform_id === null)).toBe(true);
      const items = ids(g.items, 'object_id');
      for (const id of ['WS-RA1-81', 'DL-RA1-810', 'AC-RA1-8101', 'MS-881', 'MS-882']) expect(items).toContain(id);
      for (const id of ['WS-RA2-81', 'DL-RA2-810']) expect(items).not.toContain(id);
      // Their reform's risks and decisions, not another reform's.
      expect(ids(g.risks, 'risk_id')).toContain('RK-881');
      expect(ids(g.risks, 'risk_id')).not.toContain('RK-882');
      expect(ids(g.decisions, 'decision_id')).toContain('DC-881');
      expect(ids(g.decisions, 'decision_id')).not.toContain('DC-882');
      // Evidence that may be shared, never internal evidence or restricted evidence that was rejected.
      const evidence = ids(g.evidence, 'evidence_id');
      expect(evidence).toContain('EV-9881');
      for (const id of ['EV-9882', 'EV-9883', 'EV-9884']) expect(evidence).not.toContain(id);
      // No link gives away a record they may not read.
      expect(linksTo(g, 'DL-RA2-810')).toEqual([]);
      expect(g.links.some((l) => ['EV-9882', 'EV-9883', 'RK-882', 'DC-882'].includes(l.from_id))).toBe(false);
      expect(linksTo(g, 'DL-RA1-810').map((l) => l.kind).sort()).toEqual(['supports', 'threatens']);
      // Indicators and dependencies are for programme staff.
      expect(g.indicators).toEqual([]);
      expect(g.links.some((l) => l.kind === 'measures' || l.kind === 'waits')).toBe(false);
    });
  });
});
````

- [ ] **Step 2: Run it and see it fail**

```bash
npm run test:db -- tests/db/link-graph.test.ts 2>&1 | tail -12
```

Expected: FAIL. The file `src/lib/link-graph-sql` cannot be found. (If it fails because it cannot
reach the database, start the local stack with `supabase start` and check `.env`.)

- [ ] **Step 3: Write the query**

Create `src/lib/link-graph-sql.ts`:

<!-- file: src/lib/link-graph-sql.ts -->
````ts
// The one query behind the Connections graph (decision 212). It is run as the signed-in person
// (asUser), so row-level security decides what comes back: a government counterpart gets their own
// reforms, the risks, decisions and evidence shared with them, and nothing else. Kept in its own
// file, with no imports, so the database tests run the very same text (tests/db/link-graph.test.ts).
//
// $1: whether to read indicators (programme staff only; the database refuses anyone else anyway).
// $2: the lists whose labels the page needs.
export const GRAPH_LOOKUPS = ['delivery_status', 'risk_status', 'decision_status', 'validation_status'];

export const GRAPH_SQL = `
select
  coalesce((select json_agg(t order by t.reform_id) from (
      select reform_id, name_en, name_fr from reforms
  ) t), '[]'::json) as reforms,
  coalesce((select json_agg(t) from (
      select 'workstream' as object_type, w.workstream_id as object_id, w.name, w.status, w.reform_id,
             'reform' as parent_type, w.reform_id as parent_id,
             nullif(btrim(w.owner_institution), '') as owner_institution, w.is_sample
        from workstreams w
       where w.archived_at is null
      union all
      select 'deliverable', d.deliverable_id, d.name, d.status, w.reform_id,
             'workstream', d.workstream_id,
             nullif(btrim(d.owner_institution), ''), d.is_sample
        from deliverables d join workstreams w on w.workstream_id = d.workstream_id
       where d.archived_at is null
      union all
      select 'activity', a.activity_id, a.name, a.status, w.reform_id,
             'deliverable', a.deliverable_id,
             nullif(btrim(a.owner_institution), ''), a.is_sample
        from activities a
        join deliverables d on d.deliverable_id = a.deliverable_id
        join workstreams w on w.workstream_id = d.workstream_id
       where a.archived_at is null
      union all
      select 'milestone', m.milestone_id, m.name, m.status, m.reform_id,
             case when m.deliverable_id is not null then 'deliverable' when m.reform_id is not null then 'reform' end,
             coalesce(m.deliverable_id, m.reform_id),
             nullif(btrim(m.owner_institution), ''), m.is_sample
        from milestones m
       where m.archived_at is null
  ) t), '[]'::json) as items,
  coalesce((select json_agg(t) from (
      select e.evidence_id, e.title, e.validation_status,
             (select count(*)::int from evidence_links l where l.evidence_id = e.evidence_id) as link_count
        from v_evidence_register e
  ) t), '[]'::json) as evidence,
  coalesce((select json_agg(t) from (
      select r.risk_id, r.description, r.status,
             (select count(*)::int from risk_links l where l.risk_id = r.risk_id) as link_count,
             (select count(*)::int from risk_links l where l.risk_id = r.risk_id and l.object_type <> 'reform') as beyond_reform
        from v_risk_register r
  ) t), '[]'::json) as risks,
  coalesce((select json_agg(t) from (
      select d.decision_id, d.summary, d.status,
             (select count(*)::int from decision_links l where l.decision_id = d.decision_id) as link_count,
             (select count(*)::int from decision_links l where l.decision_id = d.decision_id and l.object_type <> 'reform') as beyond_reform
        from v_decision_log d
  ) t), '[]'::json) as decisions,
  coalesce((select json_agg(t) from (
      select indicator_code, name_en, name_fr from indicators where is_active and $1::boolean
  ) t), '[]'::json) as indicators,
  coalesce((select json_agg(t) from (
      select 'supports' as kind, 'evidence' as from_type, evidence_id as from_id, object_type as to_type, object_id as to_id from evidence_links
      union all
      select 'threatens', 'risk', risk_id, object_type, object_id from risk_links
      union all
      select 'decided', 'decision', decision_id, object_type, object_id from decision_links
      union all
      select 'measures', 'indicator', indicator_code, 'reform', reform_id from indicator_reform_links where $1::boolean
      union all
      select 'waits', from_type, from_id, to_type, to_id from dependencies
  ) t), '[]'::json) as links,
  coalesce((select json_agg(t) from (
      select s.stage_record_id, s.reform_id, p.label_en, p.label_fr
        from reform_stages s join pathway_stages p on p.code = s.stage
  ) t), '[]'::json) as stages,
  coalesce((select json_agg(t) from (
      select list_name, code, label_en, label_fr from lookup_values where list_name = any ($2::text[])
  ) t), '[]'::json) as lookups
`;
````

- [ ] **Step 4: Write the loader**

Create `src/lib/link-graph-server.ts`:

<!-- file: src/lib/link-graph-server.ts -->
````ts
// Reads the records behind the Connections graph (decision 212) as the signed-in person, so
// row-level security decides what comes back. One round trip.
import type { AuthClaims } from './auth';
import type { GraphRows } from './link-graph';
import { GRAPH_LOOKUPS, GRAPH_SQL } from './link-graph-sql';
import { asUser } from './server-db';
import type { LookupRow } from './views';

export type GraphData = GraphRows & { lookups: LookupRow[] };

/** `internal` is whether to ask for indicators. The database refuses them to anyone else anyway. */
export async function loadGraph(claims: AuthClaims, internal: boolean): Promise<GraphData> {
  return asUser(claims, async (db) => {
    const { rows } = await db.query<GraphData>(GRAPH_SQL, [internal, GRAPH_LOOKUPS]);
    const row = rows[0];
    if (!row) throw new Error('The Connections query returned no row.');
    return row;
  });
}
````

- [ ] **Step 5: Run it and see it pass**

```bash
npm run test:db -- tests/db/link-graph.test.ts 2>&1 | tail -5
```

Expected: `Tests  10 passed (10)`.

- [ ] **Step 6: Check the types, then commit**

```bash
npx tsc --noEmit && git add src/lib/link-graph-sql.ts src/lib/link-graph-server.ts tests/db/link-graph.test.ts && git commit -m "Read the Connections graph with the reader's rights, tested for every role"
```

Expected: `tsc` prints nothing.

---

## Task 5: The words, in English and French

**Files:**
- Modify: `src/i18n/en.json`
- Modify: `src/i18n/fr.json`
- Test: `tests/unit/i18n.test.ts` (exists; it checks both files have the same keys, the same
  placeholders and no em dashes)

French is typed against English, so English goes first and the existing test fails until French
follows.

- [ ] **Step 1: Add the English words**

In `src/i18n/en.json`, in the `nav` group near the top, find:

````json
    "gantt": "Gantt chart"
  },
````

and replace it with:

````json
    "gantt": "Gantt chart",
    "connections": "Connections"
  },
````

Then add a `connections` group as the **last** group of the file. The file ends with a line `  }`
(closing the last group) and a line `}`. Change that `  }` to `  },` and put this between it and
the final `}`:

````json
  "connections": {
    "title": "Connections",
    "question": "How do the records link to each other, and what is not linked yet?",
    "intro": "Each dot is a record and each line is a link between two records. Point at a dot to see what it is linked to. Select it to read more.",
    "summary": "Records: {nodes}. Links: {links}.",
    "summary_gaps": "Records with a gap: {n}.",
    "graph_label": "Graph of the records and the links between them",
    "skip": "Skip the graph and go to the table",
    "empty": "There are no records to show yet.",
    "none_match": "No record matches.",
    "show_label": "Show",
    "search_label": "Find a record",
    "view_label": "What the graph shows",
    "view_all": "All links",
    "view_gaps": "Gaps",
    "all_reforms": "All reforms",
    "near_note": "Showing only what is within two links of {id}.",
    "near_clear": "Show everything",
    "not_here": "That record is not on this graph.",
    "folded_note": "The graph is crowded, so activities and milestones are folded into their deliverable. The table below lists every record.",
    "capped_note": "The graph draws the {shown} records with the most links, out of {total}. Choose a reform or fewer record types to draw the rest. The table below lists every record.",
    "folded": "activities and milestones folded in: {n}",
    "legend_title": "How to read the graph",
    "legend_size": "A bigger dot has more links.",
    "legend_pending": "Evidence not yet validated (hollow)",
    "legend_waits": "A dashed line means one record waits for another.",
    "legend_gap": "In the Gaps view, an amber ring marks a record with a gap.",
    "kind_reform": "Reform",
    "kind_workstream": "Workstream",
    "kind_deliverable": "Deliverable",
    "kind_activity": "Activity",
    "kind_milestone": "Milestone",
    "kind_evidence": "Evidence",
    "kind_risk": "Risk",
    "kind_decision": "Decision",
    "kind_institution": "Institution",
    "kind_indicator": "Indicator",
    "table_title": "The same records as a table",
    "col_record": "Record",
    "col_type": "Type",
    "col_links": "Links",
    "col_gaps": "Gaps",
    "gaps_title": "Gaps",
    "gap_none": "None",
    "gap_all": "All gaps: {n}",
    "gap_count": "{label}: {n}",
    "gap_no_evidence": "No evidence",
    "gap_complete_no_evidence": "Complete, with no evidence",
    "gap_no_owner": "No institutional owner",
    "gap_reform_only": "Linked only to a reform",
    "gap_unlinked": "Linked to nothing",
    "see_rule": "See rule {rule}",
    "panel_owner": "Institutional owner",
    "panel_links": "Links",
    "panel_no_links": "This record has no links.",
    "panel_stage": "(stage: {stages})",
    "open_record": "Open the record",
    "near_this": "Show only what is near this",
    "rel_chain_out": "Contains",
    "rel_chain_in": "Part of",
    "rel_supports_out": "Supports",
    "rel_supports_in": "Supported by",
    "rel_threatens_out": "Is a risk to",
    "rel_threatens_in": "Risks",
    "rel_decided_out": "Decides on",
    "rel_decided_in": "Decisions",
    "rel_owns_out": "Owns",
    "rel_owns_in": "Owned by",
    "rel_measures_out": "Measures",
    "rel_measures_in": "Measured by",
    "rel_waits_out": "Waits for",
    "rel_waits_in": "Waited for by"
  }
````

- [ ] **Step 2: Run the catalogue test and see it fail**

```bash
npx vitest run --project unit tests/unit/i18n.test.ts 2>&1 | tail -12
```

Expected: FAIL in "EN and FR have exactly the same keys".

- [ ] **Step 3: Add the French words**

In `src/i18n/fr.json`, in the `nav` group, find:

````json
    "gantt": "Diagramme de Gantt"
  },
````

and replace it with:

````json
    "gantt": "Diagramme de Gantt",
    "connections": "Liens"
  },
````

Then add the group as the last group of the file, the same way:

````json
  "connections": {
    "title": "Liens",
    "question": "Comment les éléments sont-ils liés entre eux, et qu'est-ce qui n'est pas encore lié ?",
    "intro": "Chaque point est un élément et chaque trait est un lien entre deux éléments. Pointez sur un point pour voir à quoi il est lié. Sélectionnez-le pour en savoir plus.",
    "summary": "Éléments : {nodes}. Liens : {links}.",
    "summary_gaps": "Éléments avec une lacune : {n}.",
    "graph_label": "Graphe des éléments et des liens entre eux",
    "skip": "Passer le graphe et aller au tableau",
    "empty": "Il n'y a encore aucun élément à afficher.",
    "none_match": "Aucun élément ne correspond.",
    "show_label": "Afficher",
    "search_label": "Trouver un élément",
    "view_label": "Ce que montre le graphe",
    "view_all": "Tous les liens",
    "view_gaps": "Lacunes",
    "all_reforms": "Toutes les réformes",
    "near_note": "Seul ce qui se trouve à deux liens au plus de {id} est affiché.",
    "near_clear": "Tout afficher",
    "not_here": "Cet élément n'est pas sur ce graphe.",
    "folded_note": "Le graphe est chargé : les activités et les jalons sont regroupés dans leur livrable. Le tableau ci-dessous présente tous les éléments.",
    "capped_note": "Le graphe dessine les {shown} éléments qui ont le plus de liens, sur {total}. Choisissez une réforme ou moins de types d'éléments pour dessiner les autres. Le tableau ci-dessous présente tous les éléments.",
    "folded": "activités et jalons regroupés : {n}",
    "legend_title": "Comment lire le graphe",
    "legend_size": "Plus un point est gros, plus il a de liens.",
    "legend_pending": "Preuve pas encore validée (point creux)",
    "legend_waits": "Un trait en pointillé signifie qu'un élément en attend un autre.",
    "legend_gap": "Dans la vue Lacunes, un anneau orange signale un élément qui a une lacune.",
    "kind_reform": "Réforme",
    "kind_workstream": "Axe de travail",
    "kind_deliverable": "Livrable",
    "kind_activity": "Activité",
    "kind_milestone": "Jalon",
    "kind_evidence": "Preuve",
    "kind_risk": "Risque",
    "kind_decision": "Décision",
    "kind_institution": "Institution",
    "kind_indicator": "Indicateur",
    "table_title": "Les mêmes éléments en tableau",
    "col_record": "Élément",
    "col_type": "Type",
    "col_links": "Liens",
    "col_gaps": "Lacunes",
    "gaps_title": "Lacunes",
    "gap_none": "Aucune",
    "gap_all": "Toutes les lacunes : {n}",
    "gap_count": "{label} : {n}",
    "gap_no_evidence": "Aucune preuve",
    "gap_complete_no_evidence": "Terminé, sans preuve",
    "gap_no_owner": "Aucune institution responsable",
    "gap_reform_only": "Lié seulement à une réforme",
    "gap_unlinked": "Lié à rien",
    "see_rule": "Voir la règle {rule}",
    "panel_owner": "Institution responsable",
    "panel_links": "Liens",
    "panel_no_links": "Cet élément n'a aucun lien.",
    "panel_stage": "(étape : {stages})",
    "open_record": "Ouvrir l'élément",
    "near_this": "Afficher seulement ce qui est proche",
    "rel_chain_out": "Contient",
    "rel_chain_in": "Fait partie de",
    "rel_supports_out": "Appuie",
    "rel_supports_in": "Appuyé par",
    "rel_threatens_out": "Est un risque pour",
    "rel_threatens_in": "Risques",
    "rel_decided_out": "Porte sur",
    "rel_decided_in": "Décisions",
    "rel_owns_out": "Responsable de",
    "rel_owns_in": "Sous la responsabilité de",
    "rel_measures_out": "Mesure",
    "rel_measures_in": "Mesuré par",
    "rel_waits_out": "Attend",
    "rel_waits_in": "Attendu par"
  }
````

Note: a chain link runs from parent to child. So `rel_chain_out` is "Contains" / "Contient" and
`rel_chain_in` is "Part of" / "Fait partie de". Do not swap them.

- [ ] **Step 4: Run the catalogue test and see it pass**

```bash
npx vitest run --project unit tests/unit/i18n.test.ts 2>&1 | tail -5
```

Expected: every test in the file passes.

- [ ] **Step 5: Commit**

```bash
git add src/i18n/en.json src/i18n/fr.json && git commit -m "Add the words for Connections in English and French"
```

---

## Task 6: Five colours for dots

**Files:**
- Modify: `src/styles/tokens.css`
- Modify: `src/styles/tokens-dark.css`
- Test: `tests/unit/contrast.test.ts` (exists)

The delivery chain (reform to milestone) takes the accent green. Evidence, risks, decisions,
institutions and indicators each get a colour, and each must pass 4.5:1 on the surface in both
themes.

- [ ] **Step 1: Add the pairs to the contrast test**

In `tests/unit/contrast.test.ts`, find the end of the `PAIRS` list:

````ts
    ['color-heading', 'color-surface'],
  ];
````

and replace it with:

````ts
    ['color-heading', 'color-surface'],
    // The Connections graph (decision 212): each kind of dot on the surface it is drawn on.
    ['color-node-evidence', 'color-surface'],
    ['color-node-risk', 'color-surface'],
    ['color-node-decision', 'color-surface'],
    ['color-node-institution', 'color-surface'],
    ['color-node-indicator', 'color-surface'],
  ];
````

- [ ] **Step 2: Run it and see it fail**

```bash
npx vitest run --project unit tests/unit/contrast.test.ts 2>&1 | tail -12
```

Expected: FAIL for the five new pairs in each theme (the tokens do not exist yet).

- [ ] **Step 3: Add the light colours**

In `src/styles/tokens.css`, find the line `  --color-rag-blue-bg: #e7eef9;` and add after it:

````css
  /* The Connections graph (decision 212): one colour for each kind of record outside the
     delivery chain, which takes --color-accent. Each passes 4.5:1 on the surface in both themes. */
  --color-node-evidence: #1d4f91;
  --color-node-risk: #b4491f;
  --color-node-decision: #6b3fa0;
  --color-node-institution: #5b636e;
  --color-node-indicator: #0f6b7a;
````

- [ ] **Step 4: Add the dark colours, twice**

`src/styles/tokens-dark.css` has two identical blocks (one for the system setting, one for the
person's own choice). The line `--color-rag-blue-bg: #16263f;` appears in each. After **each** of
the two, add (matching the indentation of the lines around it):

````css
    --color-node-evidence: #9dbdf0;
    --color-node-risk: #f0a27a;
    --color-node-decision: #c7a8f0;
    --color-node-institution: #b3bcc6;
    --color-node-indicator: #7fd0dc;
````

- [ ] **Step 5: Run the contrast test and see it pass**

```bash
npx vitest run --project unit tests/unit/contrast.test.ts 2>&1 | tail -5 && grep -c -- '--color-node-' src/styles/tokens.css src/styles/tokens-dark.css
```

Expected: every test passes; `5` in `tokens.css` and `10` in `tokens-dark.css`.

- [ ] **Step 6: Commit**

```bash
git add src/styles/tokens.css src/styles/tokens-dark.css tests/unit/contrast.test.ts && git commit -m "Add colours for the kinds of dot on the Connections graph"
```

---

## Task 7: The drawing

**Files:**
- Create: `src/components/LinkGraph.astro`
- Modify: `src/styles/motion.css`

The component draws what it is given and knows nothing of filters or gaps beyond the sets of keys
passed in. Points that are easy to get wrong:

- The style is **global** (`<style is:global>`), not scoped. A scoped style would stamp an
  attribute on every dot and line and break the page weight (A5).
- Places are whole numbers. A line names its two dots by their place in the list of dots
  (`data-a`, `data-b`); the page script reads that.
- A dot's title comes from `titleParts` (Task 1). Most dots carry no `data-` attribute. A dot
  whose title was cut carries `data-rest` (what was cut off); a deliverable with records folded
  into it carries `data-own` (how much of its title is its own ID and name). The page script needs
  them to search the whole ID and name as you type.
- A dot is an `<a>`, so it is a link, takes keyboard focus and has a `<title>`.
- What moves is not here: it is in `motion.css` and the page script.

- [ ] **Step 1: Write the component**

Create `src/components/LinkGraph.astro`:

<!-- file: src/components/LinkGraph.astro -->
````astro
---
// The Connections graph as a drawing (decision 212): server-rendered SVG in which every dot is a
// link, so it works with no script, with the keyboard and with a screen reader.
// The style is global, not scoped: a scoped style would stamp data-astro-cid attributes on every
// dot and line (decision 41). Every class here starts with "lg" or "k-" and is used by nothing else.
// What moves (the fades, arriving, following the pointer) is in src/styles/motion.css and
// src/scripts/link-graph.ts, as docs/08 section 5 asks.
import { nodeLabel, nodeTitle, type PlacedGraph, type PlacedNode } from '../lib/link-graph';
import { titleParts } from '../lib/link-search';

interface Props {
  graph: PlacedGraph;
  /** The page address that opens a record's panel. */
  hrefFor: (key: string) => string;
  /** What the drawing is, for screen readers. */
  label: string;
  /** The id of the summary line, read after the label. */
  describedBy: string;
  /** Keys of the records to ring, in the Gaps view. Null in the All links view. */
  rings: ReadonlySet<string> | null;
  /** Keys of the records a search matched. Null when nothing was searched for. */
  hits: ReadonlySet<string> | null;
  /** The record whose panel is open, or the centre of "near this". */
  openKey: string | null;
  /** The words for a deliverable that stands for folded activities and milestones. */
  foldedText: (count: number) => string;
}
const { graph, hrefFor, label, describedBy, rings, hits, openKey, foldedText } = Astro.props;

// Whole numbers for places: the drawing is 1200 units wide, and every digit saved counts on a
// slow connection. Sizes keep one decimal.
const tenth = (value: number) => Math.round(value * 10) / 10;
const at = (n: PlacedNode) => ({ x: Math.round(n.x), y: Math.round(n.y) });
const diamond = (n: PlacedNode) => {
  const { x, y } = at(n);
  return `M${x} ${tenth(y - n.r)}L${tenth(x + n.r)} ${y}L${x} ${tenth(y + n.r)}L${tenth(x - n.r)} ${y}Z`;
};
// A dot's title is its ID and the start of its name: the side panel and the table have all of it.
const TITLE_MAX = 72;
// As you type, the page script searches the whole ID and name, as the server does: where the title
// is not that text, the dot also carries what the script needs to put it back together.
const title = (n: PlacedNode) => titleParts(nodeTitle(n), TITLE_MAX, n.folded > 0 ? foldedText(n.folded) : '');
const text = (n: PlacedNode) => (n.folded > 0 ? `${nodeLabel(n)} +${n.folded}` : nodeLabel(n));
const places = graph.nodes.map(at);
---

<svg
  class:list={['lg', rings && 'lg-gaps', hits && hits.size > 0 && 'lg-search']}
  viewBox={`0 0 ${graph.width} ${graph.height}`}
  role="group"
  aria-label={label}
  aria-describedby={describedBy}
  data-link-graph
  data-room={graph.pad - 20}
  data-testid="link-graph"
>
  <g data-body>
    {/* A line names its two dots by their place in the list of dots: the page script reads that. */}
    {graph.links.map((l) => <line class={l.kind === 'waits' ? 'waits' : undefined} x1={places[l.a]!.x} y1={places[l.a]!.y} x2={places[l.b]!.x} y2={places[l.b]!.y} data-a={l.a} data-b={l.b} />)}
    {
      graph.nodes.map((n, i) => {
        const { x, y } = places[i]!;
        return (
          <a class:list={[`k-${n.kind}`, n.pending && 'pending', rings?.has(n.key) && 'gap', hits?.has(n.key) && 'hit', n.key === openKey && 'open']} href={hrefFor(n.key)} data-own={title(n).own} data-rest={title(n).rest}>
            <title>{title(n).title}</title>
            {rings?.has(n.key) && <circle class="ring" cx={x} cy={y} r={tenth(n.r + 4)} />}
            {n.kind === 'milestone' && <path d={diamond(n)} />}
            {n.kind === 'indicator' && <rect x={tenth(x - n.r)} y={tenth(y - n.r)} width={tenth(n.r * 2)} height={tenth(n.r * 2)} />}
            {n.kind !== 'milestone' && n.kind !== 'indicator' && <circle cx={x} cy={y} r={n.r} />}
            <text x={x} y={Math.round(y + n.r + 13)}>{text(n)}</text>
          </a>
        );
      })
    }
  </g>
</svg>

<style is:global>
  .lg {
    display: block;
    width: 100%;
    height: auto;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
  }
  .lg line {
    stroke: var(--color-border-strong);
    stroke-width: 1;
  }
  .lg line.waits {
    stroke-dasharray: 5 4;
  }
  .lg line.on {
    stroke: var(--color-text-muted);
    stroke-width: 1.5;
  }
  /* A dot takes its colour from its kind. The delivery chain (reform to milestone) is one colour:
     size and shape tell its levels apart. The legend uses the same classes. */
  :is(.lg, .lg-legend) :is(a, .lg-swatch) {
    color: var(--color-accent);
  }
  :is(.lg, .lg-legend) .k-evidence {
    color: var(--color-node-evidence);
  }
  :is(.lg, .lg-legend) .k-risk {
    color: var(--color-node-risk);
  }
  :is(.lg, .lg-legend) .k-decision {
    color: var(--color-node-decision);
  }
  :is(.lg, .lg-legend) .k-institution {
    color: var(--color-node-institution);
  }
  :is(.lg, .lg-legend) .k-indicator {
    color: var(--color-node-indicator);
  }
  .lg a > :is(circle, path, rect) {
    fill: currentColor;
    stroke: currentColor;
    stroke-width: 1.5;
  }
  /* Evidence whose file is not validated yet is hollow. */
  .lg a.pending > circle:not(.ring) {
    fill: var(--color-surface);
  }
  .lg a > circle.ring {
    fill: none;
    stroke: var(--color-rag-amber);
    stroke-width: 2;
  }
  /* A dot's ID shows for reforms always, and for the rest when pointed at, focused, lit as a
     neighbour, matched by a search or open in the panel. The halo keeps it readable over lines. */
  .lg text {
    fill: var(--color-text);
    stroke: var(--color-surface);
    stroke-width: 3px;
    paint-order: stroke;
    font-size: 11px;
    text-anchor: middle;
    opacity: 0;
    pointer-events: none;
  }
  .lg a:is(.k-reform, .on, .hit, .open, :hover, :focus-visible) > text {
    opacity: 1;
  }
  .lg a.k-reform > text {
    font-size: 13px;
    font-weight: 600;
  }
  .lg a:focus-visible {
    outline: none;
  }
  .lg a:is(:focus-visible, .open) > :is(circle, path, rect):not(.ring) {
    stroke: var(--color-text);
    stroke-width: 3;
  }
  /* What is not the point steps back: everything but a dot and its neighbours, everything without
     a gap, everything a search did not match. */
  .lg-focus :is(a:not(.on), line:not(.on)),
  .lg-gaps:not(.lg-focus) :is(a:not(.gap), line),
  .lg-search:not(.lg-focus) :is(a:not(.hit), line) {
    opacity: 0.18;
  }
</style>
````

- [ ] **Step 2: Add the fades and the arrival to the motion stylesheet**

`src/styles/motion.css` ends with a block `@media (prefers-reduced-motion: no-preference) { ... }`.
Inside that block, after its last rule (before the block's closing `}` on the last line of the
file), add:

````css
  /* The Connections graph (decision 212). Highlights fade; on arriving, dots fade in and lines
     after them, once. Following the pointer is src/scripts/link-graph.ts: one transform on one
     group, which stops when it arrives. */
  .lg :is(a, line) {
    transition: opacity 150ms ease-out;
  }
  .lg a > text {
    transition: opacity 150ms ease-out;
  }
  [data-motion='enter'] .lg a {
    animation: motion-fade var(--motion-enter) ease-out backwards;
  }
  [data-motion='enter'] .lg line {
    animation: motion-fade var(--motion-enter) ease-out 200ms backwards;
  }
````

- [ ] **Step 3: Check the types**

```bash
npm run typecheck 2>&1 | tail -6
```

Expected: `0 errors`, `0 warnings`, `0 hints`, and `tsc` prints nothing.

- [ ] **Step 4: Commit**

```bash
git add src/components/LinkGraph.astro src/styles/motion.css && git commit -m "Draw the Connections graph as SVG in which every dot is a link"
```

---

## Task 8: The page script

**Files:**
- Create: `src/scripts/link-graph.ts`

It only adds to what the server drew. Three things:

1. **Follow the pointer.** One CSS transform on the group `[data-body]`. Each frame the offset
   moves 8% of the way to its target, and the loop **ends** when it arrives, so nothing loops
   (decision 117). The offset is clamped to `data-room` so nothing is cut off. It is off for
   reduced motion and for anything but a mouse, and it holds still while a dot is lit.
2. **Highlight.** On hover or focus of a dot: class `lg-focus` on the SVG, class `on` on the dot,
   its neighbours and the lines between them.
3. **Search as you type.** Class `hit` on matching dots and `lg-search` on the SVG, using the same
   `searchHit` as the server on the same text: `wholeTitle` rebuilds each dot's whole ID and name
   from its title, `data-own` and `data-rest`. Typing can only mark the dots that are drawn.
   Sending the form (Enter or **Apply**) searches every record on the server: that also finds a
   record folded into a deliverable or left out of a crowded drawing, and filters the table. Do
   not try to close that gap by sending folded records' names to the browser: it would break the
   weight budget (A5).

- [ ] **Step 1: Write the script**

Create `src/scripts/link-graph.ts`:

<!-- file: src/scripts/link-graph.ts -->
````ts
// The Connections graph in the browser (decision 212): the drawing follows the pointer, a dot and
// its neighbours light up, and the search box marks matches as you type. It only adds to what the
// server drew: with no script every dot is still a link, and filters and search still work.
//
// Motion rules (decision 117): one transform on one group, eased; it stops when it arrives, so
// nothing loops; off for reduced motion and for touch (no hover there).
import { searchHit, wholeTitle } from '../lib/link-search';

const svg = document.querySelector<SVGSVGElement>('[data-link-graph]');
const body = svg?.querySelector<SVGGElement>('[data-body]');
if (svg && body) {
  const dots = [...body.querySelectorAll<SVGAElement>(':scope > a')];
  const lines = [...svg.querySelectorAll<SVGLineElement>('line[data-a]')];
  // A dot's number is its place among the dots; each line names its two dots by number (data-a, data-b).
  const numbers = new Map<Element, string>(dots.map((dot, i) => [dot, String(i)]));
  const numberOf = (dot: Element | null | undefined) => (dot ? (numbers.get(dot) ?? null) : null);
  const endsOf = (line: Element): [string, string] => [line.getAttribute('data-a') ?? '', line.getAttribute('data-b') ?? ''];
  const next = new Map<string, Set<string>>();
  const join = (a: string, b: string) => next.set(a, (next.get(a) ?? new Set<string>()).add(b));
  for (const line of lines) {
    const [a, b] = endsOf(line);
    join(a, b);
    join(b, a);
  }

  // Follow the pointer: the offset eases towards its target and the loop ends when it gets there.
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const room = Number(svg.getAttribute('data-room'));
  let x = 0;
  let y = 0;
  let toX = 0;
  let toY = 0;
  let frame = 0;
  let held = false;
  const step = () => {
    x += (toX - x) * 0.08;
    y += (toY - y) * 0.08;
    const there = Math.abs(toX - x) < 0.05 && Math.abs(toY - y) < 0.05;
    if (there) {
      x = toX;
      y = toY;
    }
    body.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
    frame = there ? 0 : requestAnimationFrame(step);
  };
  const aim = (nx: number, ny: number) => {
    toX = nx;
    toY = ny;
    if (!frame) frame = requestAnimationFrame(step);
  };
  svg.addEventListener('pointermove', (event) => {
    if (held || event.pointerType !== 'mouse' || still.matches) return;
    const box = svg.getBoundingClientRect();
    aim((((event.clientX - box.left) / box.width) * 2 - 1) * room, (((event.clientY - box.top) / box.height) * 2 - 1) * room);
  });
  svg.addEventListener('pointerleave', () => {
    held = false;
    aim(0, 0);
  });

  // A dot and its neighbours stay lit; the rest fade. The drawing holds still meanwhile, so the
  // dot does not slide out from under the pointer.
  const light = (i: string | null) => {
    held = i !== null;
    if (held) aim(x, y);
    svg.classList.toggle('lg-focus', held);
    const lit = i === null ? null : (next.get(i) ?? new Set<string>());
    for (const dot of dots) {
      const n = numberOf(dot);
      dot.classList.toggle('on', lit !== null && n !== null && (n === i || lit.has(n)));
    }
    for (const line of lines) line.classList.toggle('on', i !== null && endsOf(line).includes(i));
  };
  const dotOf = (target: EventTarget | null) => numberOf(target instanceof Element ? target.closest('[data-body] > a') : null);
  svg.addEventListener('pointerover', (event) => light(dotOf(event.target)));
  svg.addEventListener('focusin', (event) => light(dotOf(event.target)));
  svg.addEventListener('focusout', () => light(null));

  // Search as you type, in each dot's whole ID and name: its title, without the note about what is
  // folded in (data-own) and with what was cut off (data-rest). Enter still sends the form: that
  // also finds records folded into a deliverable or left out of a crowded drawing, and filters the
  // table below.
  const search = document.querySelector<HTMLInputElement>('[data-link-search]');
  search?.addEventListener('input', () => {
    let any = false;
    for (const dot of dots) {
      const hit = searchHit(wholeTitle(dot.querySelector('title')?.textContent ?? '', dot.getAttribute('data-own'), dot.getAttribute('data-rest')), search.value);
      dot.classList.toggle('hit', hit);
      any ||= hit;
    }
    svg.classList.toggle('lg-search', any);
  });
}
````

- [ ] **Step 2: Check the types and the lint**

```bash
npx tsc --noEmit && npx eslint src/scripts/link-graph.ts src/lib/link-search.ts
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add src/scripts/link-graph.ts && git commit -m "Make the Connections graph follow the pointer and light a dot's links"
```

---

## Task 9: The browser test and the menu tests, first

**Files:**
- Create: `tests/e2e/connections.spec.ts`
- Modify: `tests/unit/help.test.ts`
- Modify: `tests/e2e/views-four.spec.ts`
- Modify: `tests/e2e/counterpart.spec.ts`

The tests come before the page and the menu entry, and fail. Nothing is committed in this task: the
tests are committed with the page in Task 10.

- [ ] **Step 1: Write the browser test**

Create `tests/e2e/connections.spec.ts`:

<!-- file: tests/e2e/connections.spec.ts -->
````ts
// Connections (decision 212): the graph of how the records link. Exploring (a dot opens the side
// panel; "near this"; the filters; search), the Gaps view for programme staff, what a government
// counterpart sees, a crowded graph, French, no JavaScript, the motion, and the Slow 3G budget.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { addDecision, addInstrument, addMilestone, addRisk, addWorkstream, afterTest, createAccount, query, removeTestRecords, signIn } from './helpers';

// Records of this file's own, all in RA2: workstream WS-RA2-84 (with an institution), instrument
// DL-RA2-840, milestones MS-817 (with evidence) and MS-818 (with none), the programme-wide
// milestone MS-819, risk RK-840 and decision DC-840 (each linked to the reform only), evidence
// EV-9840 (external, linked to MS-817 and the instrument) and EV-9841 (internal, linked to nothing).
// One test adds activities AC-RA2-8400 to AC-RA2-8489 under the instrument, removed with it.
test.afterEach(removeTestRecords);

const OWNER = 'Test insurance authority';
const key = { ws: 'workstream:WS-RA2-84', dl: 'deliverable:DL-RA2-840', ms: 'milestone:MS-817', bare: 'milestone:MS-818', wide: 'milestone:MS-819', risk: 'risk:RK-840', decision: 'decision:DC-840', ev: 'evidence:EV-9840', loose: 'evidence:EV-9841' };

async function addEvidence(id: string, access: 'external' | 'internal', links: [string, string][]): Promise<void> {
  const remove = async () => {
    await query('delete from evidence_links where evidence_id = $1', [id]);
    await query('delete from evidence_items where evidence_id = $1', [id]);
  };
  await remove();
  await query("insert into evidence_items (evidence_id, title, evidence_type, evidence_date, source_institution, access_level) values ($1, $2, 'report', '2026-11-02', 'Test ministry', $3)", [id, `Test evidence ${id}`, access]);
  for (const [type, object] of links) await query('insert into evidence_links (evidence_id, object_type, object_id) values ($1, $2, $3)', [id, type, object]);
  afterTest(remove);
}

async function addRecords(): Promise<void> {
  const fresh = { planned_date: '2027-06-30', last_confirmed_at: new Date().toISOString() };
  const ws = await addWorkstream('WS-RA2-84', 'RA2', { owner_institution: OWNER });
  const dl = await addInstrument('DL-RA2-840', ws.id);
  await addMilestone('MS-817', 'RA2', null, { ...fresh, deliverable_id: dl.id });
  await addMilestone('MS-818', 'RA2', null, { ...fresh, deliverable_id: dl.id });
  await addMilestone('MS-819', null, null, fresh);
  await addRisk('RK-840', ['RA2']);
  await addDecision('DC-840', ['RA2']);
  await addEvidence('EV-9840', 'external', [
    ['milestone', 'MS-817'],
    ['deliverable', 'DL-RA2-840'],
  ]);
  await addEvidence('EV-9841', 'internal', []);
}

/** Pieces of evidence linked to nothing (EV-9850 onwards): each one is a record with a gap. Returns their IDs. */
async function addLooseEvidence(count: number): Promise<string[]> {
  const ids = Array.from({ length: count }, (_, i) => `EV-${9850 + i}`);
  const remove = () => query('delete from evidence_items where evidence_id = any($1::text[])', [ids]).then(() => undefined);
  await remove();
  afterTest(remove);
  await query("insert into evidence_items (evidence_id, title, evidence_type, access_level) select id, 'Test evidence ' || id || ' with a title of the usual length for a record', 'report', 'internal' from unnest($1::text[]) as id", [ids]);
  return ids;
}

async function asStaff(page: Page, label: string): Promise<void> {
  await signIn(page, await createAccount(label, { role: 'viewer_internal' }));
}

const graph = (page: Page) => page.getByTestId('link-graph');
const dots = (page: Page) => graph(page).locator('[data-body] > a');
/** A record's dot: the link whose address ends with that record as its item. */
const dot = (page: Page, k: string) => graph(page).locator(`a[href$="${new URLSearchParams({ item: k }).toString()}"]`);

/** A second browser window with the same sign-in and other settings (no JavaScript, a phone). */
async function sameSignIn(browser: Browser, page: Page, options: Parameters<Browser['newContext']>[0]): Promise<Page> {
  const context = await browser.newContext(options);
  await context.addCookies(await page.context().cookies());
  return context.newPage();
}

test('exploring: a dot opens the panel with its links; "near this" redraws around it', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lgexplore');
  await page.getByTestId('nav-views').getByRole('link', { name: 'Connections', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Connections', level: 1 })).toBeVisible();
  await expect(graph(page)).toHaveAttribute('aria-label', 'Graph of the records and the links between them');
  await expect(page.getByTestId('link-summary')).toContainText(/Records: \d+\. Links: \d+\./);

  // One reform, so nothing is folded away. The keyboard reaches a dot, and Enter opens it.
  await page.goto('/connections?reform=RA2');
  await dot(page, key.dl).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/item=deliverable%3ADL-RA2-840/);
  const panel = page.getByTestId('side-panel');
  await expect(panel.getByRole('heading', { name: 'DL-RA2-840', level: 2 })).toBeVisible();
  // The institution comes down from the workstream.
  await expect(panel.getByTestId('link-facts')).toContainText(OWNER);
  const links = panel.getByTestId('panel-links');
  for (const heading of ['Part of', 'Contains', 'Supported by']) await expect(links.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  for (const id of ['WS-RA2-84', 'MS-817', 'MS-818', 'EV-9840']) await expect(links.getByRole('link', { name: id, exact: true })).toBeVisible();
  await expect(panel.getByTestId('link-open-record')).toHaveAttribute('href', '/items/deliverable/DL-RA2-840');
  await expect(dot(page, key.dl)).toHaveClass(/open/);
  // Each link is named from the open record's side: a milestone is part of its instrument.
  await page.goto(`/connections?reform=RA2&item=${encodeURIComponent(key.bare)}`);
  await expect(page.getByTestId('side-panel').getByTestId('panel-links').getByRole('heading', { name: 'Part of', exact: true })).toBeVisible();
  await expect(page.getByTestId('side-panel').getByTestId('panel-links').getByRole('heading', { name: 'Contains', exact: true })).toHaveCount(0);
  await page.goto(`/connections?reform=RA2&item=${encodeURIComponent(key.dl)}`);

  // A link in the panel opens that record's panel.
  await links.getByRole('link', { name: 'EV-9840', exact: true }).click();
  await expect(page.getByTestId('side-panel').getByRole('heading', { name: 'EV-9840', level: 2 })).toBeVisible();
  await expect(page.getByTestId('side-panel').getByTestId('panel-links').getByRole('heading', { name: 'Supports', exact: true })).toBeVisible();

  // Near this: the record and everything within two links of it.
  await page.getByTestId('link-near').click();
  await expect(page.getByTestId('near-note')).toContainText('Showing only what is within two links of EV-9840.');
  for (const k of [key.ev, key.ms, key.dl, key.ws, key.bare]) await expect(dot(page, k)).toHaveCount(1);
  for (const k of [key.risk, key.wide]) await expect(dot(page, k)).toHaveCount(0);
  await page.getByTestId('near-note').getByRole('link', { name: 'Show everything' }).click();
  await expect(page.getByTestId('near-note')).toHaveCount(0);
  await expect(dot(page, key.risk)).toHaveCount(1);
});

test('the filters: one reform, a record type switched off, and search, in the graph and the table', async ({ page }) => {
  await addRecords();
  // A name longer than the title a dot shows: its last word is past the cut.
  await query("update milestones set name = 'Test milestone whose name runs well past the length that a dot shows, ending in zanzibar' where milestone_id = 'MS-818'");
  await asStaff(page, 'lgfilter');
  await page.goto('/connections');
  // Programme-wide milestones are on the whole graph, joined to no reform.
  await expect(dot(page, key.wide)).toHaveCount(1);
  const filter = page.getByTestId('link-filter');
  await filter.getByLabel('Reform').selectOption('RA2');
  await filter.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(/reform=RA2/);
  await expect(dot(page, 'reform:RA2')).toHaveCount(1);
  await expect(dot(page, 'reform:RA1')).toHaveCount(0);
  await expect(dot(page, key.wide)).toHaveCount(0);
  // The institution is a dot of its own, joined to the workstream that names it.
  await expect(dot(page, `institution:${OWNER}`)).toHaveCount(1);

  await filter.getByLabel('Evidence').uncheck();
  await filter.getByRole('button', { name: 'Apply' }).click();
  await expect(dot(page, key.ev)).toHaveCount(0);
  await expect(dot(page, key.ms)).toHaveCount(1);
  // The page's own links carry the choice in its short form.
  await expect(dot(page, key.ms)).toHaveAttribute('href', '/connections?reform=RA2&hide=evidence&item=milestone%3AMS-817');
  await page.goto('/connections?reform=RA2&hide=evidence');
  await expect(filter.getByLabel('Evidence')).not.toBeChecked();
  await expect(filter.getByLabel('Risk')).toBeChecked();

  // As you type, the graph marks what the search finds once it is sent: the whole name counts,
  // not only the part a dot's title shows.
  await expect(dot(page, key.bare).locator('title')).not.toContainText('zanzibar');
  await filter.getByLabel('Find a record').fill('zanzibar');
  await expect(dot(page, key.bare)).toHaveClass(/hit/);
  await expect(dot(page, key.ms)).not.toHaveClass(/hit/);
  await filter.getByLabel('Find a record').press('Enter');
  await expect(page).toHaveURL(/q=zanzibar/);
  await expect(dot(page, key.bare)).toHaveClass(/hit/);
  await expect(dot(page, key.ms)).not.toHaveClass(/hit/);

  await filter.getByLabel('Find a record').fill('ms-818');
  await filter.getByLabel('Find a record').press('Enter');
  await expect(page).toHaveURL(/q=ms-818/);
  await expect(dot(page, key.bare)).toHaveClass(/hit/);
  await expect(dot(page, key.ms)).not.toHaveClass(/hit/);
  const rows = page.getByTestId('link-table').locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('MS-818');
  await expect(rows).toContainText('Milestone');

  await page.goto('/connections?q=nothing-is-called-this');
  await expect(page.getByTestId('link-none')).toHaveText('No record matches.');
});

test('the Gaps view rings what is not connected, counts each gap and points to the rule', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lggaps');
  await page.goto('/connections?reform=RA2');
  await expect(page.getByTestId('link-summary')).toContainText(/Records with a gap: \d+\./);
  await page.getByTestId('link-view').getByRole('link', { name: 'Gaps', exact: true }).click();
  await expect(page).toHaveURL(/view=gaps/);
  await expect(graph(page)).toHaveClass(/lg-gaps/);
  // A milestone with no evidence has a gap; the one with evidence and an inherited institution has none.
  await expect(dot(page, key.bare)).toHaveClass(/gap/);
  await expect(dot(page, key.ms)).not.toHaveClass(/gap/);
  await expect(dot(page, key.risk)).toHaveClass(/gap/);
  const counts = page.getByTestId('gap-counts');
  await expect(counts.locator('[data-gap="no_evidence"]')).toContainText(/No evidence: \d+/);

  await counts.locator('[data-gap="reform_only"]').click();
  await expect(page).toHaveURL(/gap=reform_only/);
  await expect(dot(page, key.risk)).toHaveClass(/gap/);
  await expect(dot(page, key.decision)).toHaveClass(/gap/);
  await expect(dot(page, key.bare)).not.toHaveClass(/gap/);
  const rows = page.getByTestId('link-table').locator('tbody tr');
  await expect(rows.filter({ hasText: 'RK-840' })).toContainText('Linked only to a reform');
  await expect(rows.filter({ hasText: 'MS-818' })).toHaveCount(0);

  // The panel names a record's gaps. Where the check has a rule for the same fact, it links to it.
  await page.goto(`/connections?view=gaps&item=${encodeURIComponent(key.loose)}`);
  const gaps = page.getByTestId('side-panel').getByTestId('panel-gaps');
  await expect(gaps).toContainText('Linked to nothing');
  await expect(gaps.getByRole('link', { name: 'See rule B16' })).toHaveAttribute('href', '/rules?open=B16');
  await page.goto(`/connections?view=gaps&item=${encodeURIComponent(key.wide)}`);
  await expect(page.getByTestId('side-panel').getByTestId('panel-gaps')).toContainText('No institutional owner');
});

test('a government counterpart explores their own reform, with no gaps and nothing kept from them hinted at', async ({ page }) => {
  await addRecords();
  await addWorkstream('WS-RA1-84', 'RA1');
  await signIn(page, await createAccount('lgcounterpart', { role: 'viewer_counterpart', scope: [{ reformId: 'RA2', canApprove: false }] }));
  await page.getByTestId('nav-views').getByRole('link', { name: 'Connections', exact: true }).click();
  await expect(page.getByTestId('counterpart-note')).toBeVisible();
  for (const k of ['reform:RA2', key.ws, key.dl, key.ms, key.risk, key.decision, key.ev]) await expect(dot(page, k)).toHaveCount(1);
  // Another reform, and evidence for programme staff only, are not there.
  for (const k of ['reform:RA1', 'workstream:WS-RA1-84', key.loose]) await expect(dot(page, k)).toHaveCount(0);
  // No Gaps view, no count of gaps, no Gaps column, no tick box for indicators.
  await expect(page.getByTestId('link-view')).toHaveCount(0);
  await expect(page.getByTestId('link-summary')).not.toContainText('gap');
  await expect(page.getByTestId('link-table').getByRole('columnheader', { name: 'Gaps' })).toHaveCount(0);
  await expect(page.getByTestId('link-filter').getByLabel('Indicator')).toHaveCount(0);
  await page.goto('/connections?view=gaps');
  await expect(graph(page)).not.toHaveClass(/lg-gaps/);
  await expect(page.getByTestId('gap-counts')).toHaveCount(0);
  // Asking for a record they may not read says only that it is not on this graph.
  await page.goto(`/connections?item=${encodeURIComponent(key.loose)}`);
  await expect(page.getByTestId('link-not-here')).toHaveText('That record is not on this graph.');
  await expect(page.getByTestId('side-panel')).toHaveCount(0);
  await page.goto(`/connections?item=${encodeURIComponent(key.dl)}`);
  await expect(page.getByTestId('side-panel').getByTestId('panel-gaps')).toHaveCount(0);
});

test('a crowded graph folds activities and milestones into their deliverable; the table still lists them all', async ({ page }) => {
  await addRecords();
  // Ninety activities under one instrument: more dots than one drawing holds before it is thinned.
  await query("insert into activities (activity_id, deliverable_id, name, status) select 'AC-RA2-84' || lpad(i::text, 2, '0'), 'DL-RA2-840', 'Test activity ' || i, 'on_track' from generate_series(0, 89) as i");
  await asStaff(page, 'lgcrowded');
  await page.goto('/connections?reform=RA2');
  await expect(page.getByTestId('link-folded')).toContainText('activities and milestones are folded into their deliverable');
  await expect(dot(page, 'activity:AC-RA2-8400')).toHaveCount(0);
  await expect(dot(page, key.ms)).toHaveCount(0);
  // The deliverable stands for them: 90 activities and two milestones.
  await expect(dot(page, key.dl).locator('text')).toHaveText('DL-RA2-840 +92');
  await expect(dot(page, key.dl).locator('title')).toHaveText(/\(activities and milestones folded in: 92\)$/);
  expect(await dots(page).count()).toBeLessThanOrEqual(80);
  // The summary and the table are about every record, folded or not.
  const records = Number(/Records: (\d+)\./.exec((await page.getByTestId('link-summary').textContent()) ?? '')?.[1]);
  expect(records).toBeGreaterThan(92);
  await expect(page.getByTestId('link-table').locator('tbody tr')).toHaveCount(50);
  await expect(page.locator('#link-table .pager')).toContainText(`Page 1 of ${Math.ceil(records / 50)}`);

  // Typing matches a dot's own ID and name, not the note about what is folded into it.
  const find = page.getByTestId('link-filter').getByLabel('Find a record');
  await find.fill('dl-ra2-840');
  await expect(dot(page, key.dl)).toHaveClass(/hit/);
  await find.fill('folded in');
  await expect(dot(page, key.dl)).not.toHaveClass(/hit/);

  // Searching for a folded record lights the deliverable it is in, and the table finds the record.
  await page.goto('/connections?reform=RA2&q=AC-RA2-8407');
  await expect(dot(page, key.dl)).toHaveClass(/hit/);
  await expect(page.getByTestId('link-table').locator('tbody tr')).toHaveCount(1);
  // Opening it from the table draws its own dot again, with its panel.
  await page.getByTestId('link-table').getByRole('link', { name: 'AC-RA2-8407', exact: true }).click();
  await expect(page.getByTestId('side-panel').getByRole('heading', { name: 'AC-RA2-8407', level: 2 })).toBeVisible();
  await expect(dot(page, 'activity:AC-RA2-8407')).toHaveClass(/open/);
  await expect(dot(page, key.dl).locator('text')).toHaveText('DL-RA2-840 +91');
  // In the Gaps view the deliverable is ringed for the gaps of what is folded into it.
  await page.goto('/connections?reform=RA2&view=gaps&gap=no_evidence');
  await expect(dot(page, key.dl)).toHaveClass(/gap/);
  await expect(page.getByTestId('gap-counts').locator('[data-gap="no_evidence"]')).toContainText(/No evidence: (9[1-9]|\d{3})/);
});

test('in a Gaps view too full to draw, the record that is open still has its dot', async ({ page }) => {
  await addRecords();
  // More records with a gap than one drawing holds, so some of them are left out.
  const loose = await addLooseEvidence(100);
  await asStaff(page, 'lgcapopen');
  await page.goto('/connections?view=gaps');
  await expect(dots(page)).toHaveCount(80);
  await expect(page.getByTestId('link-capped')).toContainText('The graph draws the 80 records with the most links');
  let leftOut: string | null = null;
  for (const id of loose) if ((await dot(page, `evidence:${id}`).count()) === 0) leftOut = id;
  expect(leftOut).not.toBeNull();
  // Opened by its address, as the table's link does, it is drawn, with its panel.
  await page.goto(`/connections?${new URLSearchParams({ view: 'gaps', item: `evidence:${leftOut}` }).toString()}`);
  await expect(dot(page, `evidence:${leftOut}`)).toHaveClass(/open/);
  await expect(page.getByTestId('side-panel').getByRole('heading', { name: leftOut!, level: 2 })).toBeVisible();
  await expect(dots(page)).toHaveCount(80);
});

test('in French the page is Liens, with its labels in French', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lgfrench');
  await page.request.post('/api/lang', { form: { lang: 'fr', return_to: '/connections' } });
  await page.goto(`/connections?view=gaps&item=${encodeURIComponent(key.bare)}`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('heading', { name: 'Liens', level: 1 })).toBeVisible();
  await expect(page.getByTestId('nav-views').getByRole('link', { name: 'Liens', exact: true })).toHaveAttribute('href', '/connections');
  await expect(page.getByTestId('link-view').getByRole('link', { name: 'Lacunes', exact: true })).toBeVisible();
  await expect(page.getByTestId('side-panel').getByTestId('panel-gaps')).toContainText('Aucune preuve');
  await expect(page.getByTestId('side-panel').getByTestId('panel-links').getByRole('heading', { name: 'Fait partie de', exact: true })).toBeVisible();
});

test('with no JavaScript every dot is still a link, and the filters and search still work', async ({ page, browser }) => {
  await addRecords();
  await asStaff(page, 'lgnojs');
  const plain = await sameSignIn(browser, page, { javaScriptEnabled: false });
  await plain.goto('/connections?reform=RA2');
  await expect(dot(plain, key.dl)).toHaveAttribute('href', /item=deliverable%3ADL-RA2-840/);
  await dot(plain, key.dl).focus();
  await plain.keyboard.press('Enter');
  await expect(plain.getByTestId('side-panel').getByRole('heading', { name: 'DL-RA2-840', level: 2 })).toBeVisible();
  await plain.getByTestId('side-panel').getByTestId('link-near').click();
  await expect(plain.getByTestId('near-note')).toBeVisible();
  await plain.getByTestId('link-filter').getByLabel('Find a record').fill('MS-817');
  await plain.getByTestId('link-filter').getByRole('button', { name: 'Apply' }).click();
  await expect(dot(plain, key.ms)).toHaveClass(/hit/);
  await plain.context().close();
});

const transformOf = (page: Page) => graph(page).locator('[data-body]').evaluate((el) => (el as SVGGElement).style.transform);
/** Moves the mouse to a corner of the graph, inside its empty margin, where there is no dot. */
async function pointAtCorner(page: Page): Promise<void> {
  const box = (await graph(page).boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.04);
  await page.mouse.move(box.x + box.width * 0.03, box.y + box.height * 0.04, { steps: 4 });
}

test('for people who ask for reduced motion the graph holds still; a dot and its neighbours still light up', async ({ page }) => {
  await addRecords();
  await asStaff(page, 'lgstill');
  await page.goto('/connections?reform=RA2');
  await pointAtCorner(page);
  await page.waitForTimeout(300);
  expect(await transformOf(page)).toBe('');
  // The keyboard lights a dot and what it is linked to; the rest step back.
  await dot(page, key.dl).focus();
  await expect(graph(page)).toHaveClass(/lg-focus/);
  for (const k of [key.dl, key.ws, key.ms, key.ev]) await expect(dot(page, k)).toHaveClass(/\bon\b/);
  await expect(dot(page, key.risk)).not.toHaveClass(/\bon\b/);
  // Search marks matches as you type, before the form is sent.
  await page.getByTestId('link-filter').getByLabel('Find a record').fill('ev-9840');
  await expect(dot(page, key.ev)).toHaveClass(/hit/);
  await expect(dot(page, key.ms)).not.toHaveClass(/hit/);
  await expect(page).not.toHaveURL(/q=/);
});

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('the whole graph follows the pointer, comes to rest, and goes back when the pointer leaves', async ({ page }) => {
    await addRecords();
    await asStaff(page, 'lgmotion');
    await page.goto('/connections?reform=RA2');
    await pointAtCorner(page);
    // Towards the top left corner: both offsets are negative, and the move settles on one value.
    await expect.poll(() => transformOf(page)).toMatch(/^translate\(-\d+(\.\d+)?px, -\d+(\.\d+)?px\)$/);
    await expect
      .poll(async () => {
        const first = await transformOf(page);
        await page.waitForTimeout(250);
        return first === (await transformOf(page));
      })
      .toBe(true);
    // It never travels further than the room the frame leaves, so nothing is cut off.
    const room = Number(await graph(page).getAttribute('data-room'));
    const [x, y] = (await transformOf(page)).match(/-?\d+(\.\d+)?/g)!.map(Number);
    expect(Math.abs(x!)).toBeLessThanOrEqual(room);
    expect(Math.abs(y!)).toBeLessThanOrEqual(room);
    await page.mouse.move(0, 0);
    await expect.poll(() => transformOf(page)).toBe('translate(0px, 0px)');
  });
});

test('on a phone over Slow 3G the heaviest view is usable within 8 seconds, under 150 KB', async ({ page, browser }) => {
  await addRecords();
  // The heaviest this page gets: the Gaps view with as many dots as one drawing holds, each one
  // ringed, and a full page of the table. Fifty pieces of evidence linked to nothing see to that.
  await addLooseEvidence(50);
  await asStaff(page, 'lg3g');
  const phone = await sameSignIn(browser, page, { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const cdp = await phone.context().newCDPSession(phone);
  await cdp.send('Network.enable');
  // Chrome DevTools' "Slow 3G": 2 s latency, 400 kbit/s each way.
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: 50_000, uploadThroughput: 50_000 });
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await phone.goto('/connections?view=gaps', { waitUntil: 'load', timeout: 30_000 });
  const measured = await phone.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    return {
      loadMs: nav.loadEventEnd - nav.startTime,
      bytes: nav.transferSize + resources.reduce((sum, r) => sum + r.transferSize, 0),
      scripts: [...document.scripts].filter((s) => s.type !== 'application/json').length,
      scriptBytes: resources.filter((r) => r.initiatorType === 'script').reduce((sum, r) => sum + r.transferSize, 0),
    };
  });
  console.log(`/connections?view=gaps on Slow 3G: ${Math.round(measured.loadMs)} ms, ${Math.round(measured.bytes / 1024)} KB, ${measured.scripts} scripts (${measured.scriptBytes} bytes)`);
  expect(measured.loadMs).toBeLessThan(8000);
  expect(measured.bytes).toBeLessThan(150 * 1024);
  // The shared shortcut script and the graph's own, which is small enough to travel inside the page.
  expect(measured.scripts).toBeLessThanOrEqual(2);
  expect(measured.scriptBytes).toBeLessThan(2 * 1024);
  // The page measured is a full one: the drawing at its limit and saying so, and 50 rows.
  await expect(dots(phone)).toHaveCount(80);
  await expect(phone.getByTestId('link-capped')).toContainText('The graph draws the 80 records with the most links');
  await expect(phone.getByTestId('link-table').locator('tbody tr')).toHaveCount(50);
  await phone.context().close();
});
````

- [ ] **Step 2: Update the menu's unit test**

In `tests/unit/help.test.ts`, replace:

````ts
  it('gives a government counterpart Executive, Pathway, the Gantt chart, Risks and Governance, and no staff pages', () => {
````

with:

````ts
  it('gives a government counterpart Executive, Pathway, the Gantt chart, Connections, Risks and Governance, and no staff pages', () => {
````

In the same test, replace:

````ts
    expect(nav.views.map((l) => l.href)).toEqual(['/executive', '/pathway', '/gantt', '/risks', '/governance']);
````

with:

````ts
    expect(nav.views.map((l) => l.href)).toEqual(['/executive', '/pathway', '/gantt', '/connections', '/risks', '/governance']);
````

In the next test (programme administrator), replace:

````ts
    expect(nav.views.map((l) => l.href)).toEqual(['/executive', '/reports/executive', '/portfolio', '/pathway', '/gantt', '/risks', '/merl', '/governance']);
````

with:

````ts
    expect(nav.views.map((l) => l.href)).toEqual(['/executive', '/reports/executive', '/portfolio', '/pathway', '/gantt', '/connections', '/risks', '/merl', '/governance']);
````

- [ ] **Step 3: Update the menu counts in two browser tests**

In `tests/e2e/views-four.spec.ts`, replace:

````ts
test('the sidebar: work, the seven views and the executive report, admin; Admin opens the hub', async ({ page }) => {
  await signInAdmin(page, await createAccount('navadmin', { role: 'programme_admin' }));
  // The seven views (the Gantt chart is decision 204), plus the executive report after Executive
  // for programme staff (decision 178).
  const views = page.getByTestId('nav-views');
  await expect(views.getByRole('link')).toHaveCount(8);
````

with:

````ts
test('the sidebar: work, the eight views and the executive report, admin; Admin opens the hub', async ({ page }) => {
  await signInAdmin(page, await createAccount('navadmin', { role: 'programme_admin' }));
  // The eight views (the Gantt chart is decision 204, Connections decision 212), plus the
  // executive report after Executive for programme staff (decision 178).
  const views = page.getByTestId('nav-views');
  await expect(views.getByRole('link')).toHaveCount(9);
  await expect(views.getByRole('link', { name: 'Connections', exact: true })).toHaveAttribute('href', '/connections');
````

In `tests/e2e/counterpart.spec.ts`, replace:

````ts
  await expect(views.getByRole('link')).toHaveCount(5);
  for (const name of ['Executive', 'Pathway', 'Gantt chart', 'Risks', 'Decisions and actions']) await expect(views.getByRole('link', { name })).toBeVisible();
````

with:

````ts
  await expect(views.getByRole('link')).toHaveCount(6);
  for (const name of ['Executive', 'Pathway', 'Gantt chart', 'Connections', 'Risks', 'Decisions and actions']) await expect(views.getByRole('link', { name })).toBeVisible();
````

- [ ] **Step 4: Run the menu's unit test and see it fail**

```bash
npx vitest run --project unit tests/unit/help.test.ts 2>&1 | tail -14
```

Expected: FAIL in the two menu tests (`/connections` is missing from the lists).

- [ ] **Step 5: Run one browser test and see it fail**

```bash
npm run test:e2e -- tests/e2e/connections.spec.ts -g "exploring" 2>&1 | tail -15
```

Expected: FAIL. There is no Connections link in the menu yet. (This builds the app first, so it
takes a minute or two.)

---

## Task 10: The page and its menu entry

**Files:**
- Create: `src/pages/connections.astro`
- Modify: `src/lib/shell.ts`
- Modify: `src/components/Icon.astro`
- Test: `tests/e2e/connections.spec.ts`, `tests/unit/help.test.ts`, `tests/e2e/views-four.spec.ts`,
  `tests/e2e/counterpart.spec.ts` (all from Task 9)

How the page thinks, in order. Keep this order: the bugs found while building all came from
getting it wrong.

1. Load the rows as the reader. Build the `full` graph. Work out gaps on `full` (programme staff
   only), before any filter.
2. Apply the reform and type filters (`filtered`), then "near this" if asked. Call the result
   `whole`: the summary line, the gap counts, the search hits and the table are about `whole`.
3. Thin for the drawing only: `foldLeaves(whole, MAX_DOTS, mustShow)`, then
   `capGraph(folded, MAX_DOTS, first, mustShow)` where `first` is, in the Gaps view, the records
   with gaps. The record that must show is passed on its own, not inside `first`: with more gaps
   than the drawing holds, it would lose its dot and the panel would open with nothing lit. A ring, a search hit or the open marker for a folded record falls
   on its stand-in, the deliverable it was folded into.
4. Place with `layoutGraph`, draw with `LinkGraph`.
5. Every link the page writes comes from one helper, `link()`, which keeps the other choices, drops
   empty values and the table's page, and writes the type choice in its compact form. A dot's
   address ends with `item=<key>`: the browser test finds dots that way.
6. A record named in `?item=` or `?near=` that the reader may not read gets the same short notice
   as one that does not exist. Never hint that it exists.

- [ ] **Step 1: Write the page**

Create `src/pages/connections.astro`:

<!-- file: src/pages/connections.astro -->
````astro
---
// Connections (decision 212): the programme's records as dots and the links between them as
// lines, in the manner of a knowledge graph. Two jobs: explore what a record is linked to, and
// spot what is not linked (the Gaps view, programme staff only).
//
// Server-rendered, hand-written SVG. Row-level security decides what each person's graph is
// built from, so a government counterpart sees their own reforms. Filters, search, the side
// panel and "near this" are all page addresses, so the page works with no script. The script
// (src/scripts/link-graph.ts) only adds the motion, the hover highlight and search as you type.
import Base from '../layouts/Base.astro';
import EmptyState from '../components/EmptyState.astro';
import LinkGraph from '../components/LinkGraph.astro';
import ReformChip from '../components/ReformChip.astro';
import SampleBadge from '../components/SampleBadge.astro';
import SidePanel from '../components/SidePanel.astro';
import { t } from '../i18n';
import { GAP_KINDS, gapCounts, gapRule, gapsFor, isGapKind, type GapKind } from '../lib/link-gaps';
import {
  DEFAULT_KINDS,
  MAX_DOTS,
  NODE_KINDS,
  OPTIONAL_KINDS,
  buildGraph,
  capGraph,
  filterGraph,
  foldLeaves,
  isNodeKind,
  layoutGraph,
  nearTo,
  neighbours,
  nodeKey,
  nodeTitle,
  recordHref,
  shorten,
  type GraphNode,
  type LinkKind,
  type NodeKind,
} from '../lib/link-graph';
import { loadGraph } from '../lib/link-graph-server';
import { SEARCH_MIN, searchHit } from '../lib/link-search';
import { accessFor } from '../lib/shell';
import { makeLabeller } from '../lib/views';

const PAGE_SIZE = 50;
// A name in the table is cut at this length; the side panel shows all of it.
const NAME_MAX = 80;
const { lang, user } = Astro.locals;
if (!user) return Astro.redirect('/sign-in?next=%2Fconnections', 303);
const access = accessFor(user.role);
const params = Astro.url.searchParams;

const rows = await loadGraph(user.claims, access.internal);
const label = makeLabeller(rows.lookups, lang);
const full = buildGraph(rows, lang);
const byKey = new Map(full.nodes.map((n) => [n.key, n]));

// What the address asks for. Anything it names that is not there is ignored.
// Record types arrive two ways: the form sends one "show" for each ticked box, and this page's own
// links say only what differs from the usual set ("hide" and "add"), which keeps them short: every
// dot is a link, so a long address would be paid for a hundred times over.
const ticked = params.getAll('show').filter(isNodeKind);
const named = (name: string) => (params.get(name) ?? '').split(' ').filter(isNodeKind);
const kinds = new Set<NodeKind>(ticked.length > 0 ? ticked : [...DEFAULT_KINDS.filter((k) => !named('hide').includes(k)), ...named('add')]);
// Only programme staff can read indicators, so only they are offered the tick box.
const kindChoices = OPTIONAL_KINDS.filter((k) => k !== 'indicator' || access.internal);
if (!access.internal) kinds.delete('indicator');
const reformAsked = params.get('reform');
const reform = reformAsked !== null && byKey.has(nodeKey('reform', reformAsked)) ? reformAsked : null;
const reforms = full.nodes.filter((n) => n.kind === 'reform');
// Gaps are for programme staff. A counterpart reads only part of the evidence, so "no evidence"
// would be wrong for them: they get the explore view.
const gapsView = access.internal && params.get('view') === 'gaps';
const gapAsked = params.get('gap');
const gapKind: GapKind | null = gapsView && isGapKind(gapAsked) ? gapAsked : null;
const q = (params.get('q') ?? '').trim();
const itemKey = params.get('item');
const nearKey = params.get('near');

// Gaps are worked out on everything the person may read, before any filter.
const gaps = access.internal ? gapsFor(full) : new Map<string, GapKind[]>();
const filtered = filterGraph(full, { reform, kinds });
const near = nearKey !== null ? nearTo(filtered, nearKey) : null;
const nearNode = near !== null && nearKey !== null ? (byKey.get(nearKey) ?? null) : null;
// The record whose side panel is open.
const open = itemKey !== null ? (byKey.get(itemKey) ?? null) : null;
// Asked for something that is not on this person's graph: say so, and never hint that it exists.
const notHere = (itemKey !== null && open === null) || (nearKey !== null && near === null);

// Every record the filters leave. The summary, the gap counts and the table are about all of them.
const whole = near ?? filtered;
const matchesGap = (key: string) => {
  const found = gaps.get(key);
  return found !== undefined && (gapKind === null || found.includes(gapKind));
};
const gapKeys = gapsView ? whole.nodes.filter((n) => matchesGap(n.key)).map((n) => n.key) : [];
const hitKeys = q.length >= SEARCH_MIN ? new Set(whole.nodes.filter((n) => searchHit(nodeTitle(n), q)).map((n) => n.key)) : null;

// The drawing. A crowded one is thinned, so the page stays light on a slow connection: first
// activities and milestones fold into their deliverable, then the least connected dots are left
// out. The record that must show (the open one, or the centre of "near this") always stays.
const mustShow = open?.key ?? nearNode?.key ?? null;
const folded = foldLeaves(whole, MAX_DOTS, mustShow);
/** The dot that stands for a record on a thinned drawing: itself, or the deliverable it is folded into. */
const standIn = (drawn: ReadonlySet<string>, key: string): string | null => {
  if (drawn.has(key)) return key;
  const parent = byKey.get(key)?.parent;
  return parent && drawn.has(parent) ? parent : null;
};
const standIns = (drawn: ReadonlySet<string>, keys: Iterable<string>) => new Set([...keys].flatMap((k) => standIn(drawn, k) ?? []));
const foldedKeys = new Set(folded.nodes.map((n) => n.key));
const shown = capGraph(folded, MAX_DOTS, standIns(foldedKeys, gapKeys), mustShow);
const placed = layoutGraph(shown);
const drawn = new Set(placed.nodes.map((n) => n.key));
const isFolded = folded !== whole;
const isCapped = shown !== folded;
const rings = gapsView ? standIns(drawn, gapKeys) : null;
const hits = hitKeys ? standIns(drawn, hitKeys) : null;
const wholeGaps = new Map(whole.nodes.flatMap((n): [string, GapKind[]][] => (gaps.has(n.key) ? [[n.key, gaps.get(n.key)!]] : [])));
const counts = gapCounts(wholeGaps);

// The same records as a table: the text alternative, and the view for a phone. 50 rows a page.
const linked = neighbours(whole);
const linksOf = (key: string) => linked.get(key)?.size ?? 0;
const listed = whole.nodes
  .filter((n) => (!gapsView || matchesGap(n.key)) && (hitKeys === null || hitKeys.has(n.key)))
  .sort((x, y) => linksOf(y.key) - linksOf(x.key) || (x.key < y.key ? -1 : 1));
const pages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
const page = Math.min(pages, Math.max(1, Math.trunc(Number(params.get('page')) || 1)));
const pageRows = listed.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

/** This page's address with some of its settings changed. A change of anything goes back to page 1. */
const hidden = DEFAULT_KINDS.filter((k) => k !== 'reform' && !kinds.has(k));
const added = OPTIONAL_KINDS.filter((k) => !DEFAULT_KINDS.includes(k) && kinds.has(k));
const link = (changes: Record<string, string | null>) => {
  const p = new URLSearchParams(params);
  for (const name of ['page', 'show', 'hide', 'add']) p.delete(name);
  // The form sends its empty boxes too ("q="): they say nothing, so they are left out.
  for (const [name, value] of [...p]) if (value === '') p.delete(name);
  if (hidden.length > 0) p.set('hide', hidden.join(' '));
  if (added.length > 0) p.set('add', added.join(' '));
  for (const [k, v] of Object.entries(changes)) {
    // Taken out and put back, so what changes comes last: a dot's address ends with its own item.
    p.delete(k);
    if (v !== null) p.set(k, v);
  }
  const query = p.toString();
  return query ? `/connections?${query}` : '/connections';
};
const samePage = page > 1 ? { page: String(page) } : {};

// The side panel: one record, its links grouped by what they mean, and its gaps.
type Relation = { rel: `${LinkKind}_${'out' | 'in'}`; other: GraphNode; stages: string[] };
const relations: Relation[] = [];
if (open) {
  for (const l of full.links) {
    const out = l.from === open.key;
    if (!out && l.to !== open.key) continue;
    const other = byKey.get(out ? l.to : l.from);
    if (other) relations.push({ rel: `${l.kind}_${out ? 'out' : 'in'}`, other, stages: l.stages });
  }
}
const groups = [...new Set(relations.map((r) => r.rel))].map((rel) => ({ rel, items: relations.filter((r) => r.rel === rel) }));
const openGaps = open ? (gaps.get(open.key) ?? []) : [];
const openHref = open ? recordHref(open) : null;

const STATUS_LISTS: Partial<Record<NodeKind, string>> = {
  workstream: 'delivery_status',
  deliverable: 'delivery_status',
  activity: 'delivery_status',
  milestone: 'delivery_status',
  evidence: 'validation_status',
  risk: 'risk_status',
  decision: 'decision_status',
};
const statusOf = (n: GraphNode) => {
  const list = STATUS_LISTS[n.kind];
  return list !== undefined && n.status !== null ? label(list, n.status) : null;
};
const openStatus = open ? statusOf(open) : null;
const isItem = (n: GraphNode) => n.kind === 'workstream' || n.kind === 'deliverable' || n.kind === 'activity' || n.kind === 'milestone';
/** What a record is called in a list: an institution by its name, anything else by its ID. */
const shortName = (n: GraphNode) => (n.kind === 'institution' ? n.name : n.id);
const legendKinds = NODE_KINDS.filter((k) => placed.nodes.some((n) => n.kind === k));
const hasWaits = placed.links.some((l) => l.kind === 'waits');
---

<Base title={t(lang, 'connections.title')}>
  <h1>{t(lang, 'connections.title')}</h1>
  <p class="question">{t(lang, 'connections.question')}</p>
  <p class="muted">{t(lang, 'connections.intro')}</p>
  {!access.internal && <p class="notice" data-testid="counterpart-note">{t(lang, 'views.counterpart_note')}</p>}

  {
    full.nodes.length === 0 ? (
      <EmptyState message={t(lang, 'connections.empty')} />
    ) : (
      <>
        <form method="get" class="filters" data-testid="link-filter">
          <div>
            <label for="reform">{t(lang, 'views.filter_reform')}</label>
            <select id="reform" name="reform">
              <option value="">{t(lang, 'connections.all_reforms')}</option>
              {reforms.map((r) => <option value={r.id} selected={r.id === reform}>{`${r.id}: ${r.name}`}</option>)}
            </select>
          </div>
          <fieldset class="lg-kinds">
            <legend>{t(lang, 'connections.show_label')}</legend>
            {
              kindChoices.map((k) => (
                <label>
                  <input type="checkbox" name="show" value={k} checked={kinds.has(k)} />
                  {t(lang, `connections.kind_${k}`)}
                </label>
              ))
            }
          </fieldset>
          <div>
            <label for="q">{t(lang, 'connections.search_label')}</label>
            <input id="q" type="search" name="q" value={q} data-link-search />
          </div>
          {gapsView && <input type="hidden" name="view" value="gaps" />}
          {gapKind && <input type="hidden" name="gap" value={gapKind} />}
          <button class="btn btn-secondary" type="submit">{t(lang, 'views.apply')}</button>
        </form>

        {
          access.internal && (
            <nav class="lg-view" aria-label={t(lang, 'connections.view_label')} data-testid="link-view">
              <a href={link({ view: null, gap: null })} aria-current={gapsView ? undefined : 'page'}>
                {t(lang, 'connections.view_all')}
              </a>
              <a href={link({ view: 'gaps' })} aria-current={gapsView ? 'page' : undefined}>
                {t(lang, 'connections.view_gaps')}
              </a>
            </nav>
          )
        }

        <p id="link-summary" data-testid="link-summary">
          {t(lang, 'connections.summary', { nodes: whole.nodes.length, links: whole.links.length })}
          {access.internal && ` ${t(lang, 'connections.summary_gaps', { n: wholeGaps.size })}`}
        </p>
        {
          gapsView && (
            <ul class="lg-gap-counts" data-testid="gap-counts">
              <li>
                <a href={link({ gap: null })} aria-current={gapKind === null ? 'true' : undefined}>
                  {t(lang, 'connections.gap_all', { n: wholeGaps.size })}
                </a>
              </li>
              {GAP_KINDS.filter((k) => counts[k] > 0).map((k) => (
                <li>
                  <a href={link({ gap: k })} aria-current={gapKind === k ? 'true' : undefined} data-gap={k}>
                    {t(lang, 'connections.gap_count', { label: t(lang, `connections.gap_${k}`), n: counts[k] })}
                  </a>
                </li>
              ))}
            </ul>
          )
        }
        {
          nearNode && (
            <p class="notice" data-testid="near-note">
              {t(lang, 'connections.near_note', { id: shortName(nearNode) })}{' '}
              <a href={link({ near: null })}>{t(lang, 'connections.near_clear')}</a>
            </p>
          )
        }
        {
          notHere && (
            <p class="notice" role="status" data-testid="link-not-here">
              {t(lang, 'connections.not_here')}
            </p>
          )
        }
        {isFolded && <p class="muted" data-testid="link-folded">{t(lang, 'connections.folded_note')}</p>}
        {isCapped && <p class="muted" data-testid="link-capped">{t(lang, 'connections.capped_note', { shown: placed.nodes.length, total: folded.nodes.length })}</p>}

        <a class="lg-skip" href="#link-table">{t(lang, 'connections.skip')}</a>
        <LinkGraph
          graph={placed}
          hrefFor={(key) => link({ item: key })}
          label={t(lang, 'connections.graph_label')}
          describedBy="link-summary"
          rings={rings}
          hits={hits}
          openKey={mustShow ? standIn(drawn, mustShow) : null}
          foldedText={(count) => t(lang, 'connections.folded', { n: count })}
        />

        <section class="lg-legend" aria-labelledby="link-legend-title">
          <h2 id="link-legend-title">{t(lang, 'connections.legend_title')}</h2>
          <ul>
            {legendKinds.map((k) => (
              <li>
                <span class={`lg-swatch k-${k}`} aria-hidden="true" />
                {t(lang, `connections.kind_${k}`)}
              </li>
            ))}
            {legendKinds.includes('evidence') && (
              <li>
                <span class="lg-swatch k-evidence pending" aria-hidden="true" />
                {t(lang, 'connections.legend_pending')}
              </li>
            )}
          </ul>
          <p class="muted">
            {t(lang, 'connections.legend_size')}
            {hasWaits && ` ${t(lang, 'connections.legend_waits')}`}
            {access.internal && ` ${t(lang, 'connections.legend_gap')}`}
          </p>
        </section>

        <section id="link-table" aria-labelledby="link-table-title" tabindex="-1">
          <h2 id="link-table-title">{t(lang, 'connections.table_title')}</h2>
          {
            pageRows.length === 0 ? (
              <p class="muted" data-testid="link-none">
                {t(lang, 'connections.none_match')}
              </p>
            ) : (
              <div class="table-wrap">
                <table class="data-table" data-testid="link-table">
                  <thead>
                    <tr>
                      <th scope="col">{t(lang, 'connections.col_record')}</th>
                      <th scope="col">{t(lang, 'connections.col_type')}</th>
                      <th scope="col">{t(lang, 'connections.col_links')}</th>
                      {access.internal && <th scope="col">{t(lang, 'connections.col_gaps')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((n) => (
                      <tr data-key={n.key}>
                        <th scope="row">
                          <a href={link({ item: n.key, ...samePage })}>{shortName(n)}</a>
                          {n.kind !== 'institution' && <span class="muted">{` ${shorten(n.name, NAME_MAX)}`}</span>}
                        </th>
                        <td>{t(lang, `connections.kind_${n.kind}`)}</td>
                        <td>{linksOf(n.key)}</td>
                        {access.internal && (
                          <td>
                            {(gaps.get(n.key) ?? []).length === 0 ? (
                              <span class="muted">{t(lang, 'connections.gap_none')}</span>
                            ) : (
                              (gaps.get(n.key) ?? []).map((g) => t(lang, `connections.gap_${g}`)).join(', ')
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
          {
            pages > 1 && (
              <nav class="pager">
                {page > 1 && <a href={link({ page: String(page - 1) })}>{t(lang, 'items.previous')}</a>}
                <span>{t(lang, 'items.page_of', { n: page, pages })}</span>
                {page < pages && <a href={link({ page: String(page + 1) })}>{t(lang, 'items.next')}</a>}
              </nav>
            )
          }
        </section>

        {
          open && (
            <SidePanel title={shortName(open)} closeHref={link({ item: null, ...samePage })}>
              {open.kind !== 'institution' && <p class="lg-lead">{open.name}</p>}
              <p class="lg-chips">
                <span class="badge">{t(lang, `connections.kind_${open.kind}`)}</span>
                {openStatus && <span class="badge">{openStatus}</span>}
                {open.reformId && open.kind !== 'reform' && <ReformChip reformId={open.reformId} label={open.reformId} />}
                {open.sample && <SampleBadge />}
              </p>
              {isItem(open) && (
                <dl class="lg-facts" data-testid="link-facts">
                  <dt>{t(lang, 'connections.panel_owner')}</dt>
                  <dd>{open.owner ?? <span class="muted">{t(lang, 'views.xp_not_recorded')}</span>}</dd>
                </dl>
              )}
              {openGaps.length > 0 && (
                <section data-testid="panel-gaps">
                  <h3>{t(lang, 'connections.gaps_title')}</h3>
                  <ul>
                    {openGaps.map((g) => {
                      const rule = gapRule(g, open.kind);
                      return (
                        <li>
                          {t(lang, `connections.gap_${g}`)}
                          {rule && ' '}
                          {rule && <a href={`/rules?open=${rule}`}>{t(lang, 'connections.see_rule', { rule })}</a>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
              <section data-testid="panel-links">
                <h3>{t(lang, 'connections.panel_links')}</h3>
                {groups.length === 0 && <p class="muted">{t(lang, 'connections.panel_no_links')}</p>}
                {groups.map((g) => (
                  <>
                    <h4>{t(lang, `connections.rel_${g.rel}`)}</h4>
                    <ul>
                      {g.items.map((r) => (
                        <li>
                          <a href={link({ item: r.other.key })}>{shortName(r.other)}</a>
                          {r.other.kind !== 'institution' && <span class="muted">{` ${r.other.name}`}</span>}
                          {r.stages.length > 0 && <span class="muted">{` ${t(lang, 'connections.panel_stage', { stages: r.stages.join(', ') })}`}</span>}
                        </li>
                      ))}
                    </ul>
                  </>
                ))}
              </section>
              <p class="lg-actions">
                {openHref && (
                  <a class="btn" href={openHref} data-testid="link-open-record">
                    {t(lang, 'connections.open_record')}
                  </a>
                )}
                <a class="btn btn-secondary" href={link({ near: open.key, item: null })} data-testid="link-near">
                  {t(lang, 'connections.near_this')}
                </a>
              </p>
            </SidePanel>
          )
        }
      </>
    )
  }
</Base>

<script>
  import '../scripts/link-graph';
</script>

<style is:global>
  /* Global, with every class starting "lg-", for the reason given in LinkGraph.astro. */
  .lg-kinds {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    margin: 0;
    padding: 0;
    border: 0;
  }
  .lg-kinds legend {
    padding: 0;
    font-weight: 600;
  }
  .lg-view,
  .lg-gap-counts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    margin: var(--space-3) 0;
    padding: 0;
    list-style: none;
  }
  .lg-view a[aria-current],
  .lg-gap-counts a[aria-current] {
    font-weight: 600;
    text-decoration: none;
    color: var(--color-text);
  }
  /* The link past the graph shows only when the keyboard reaches it. */
  .lg-skip:not(:focus) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .lg-legend ul {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .lg-swatch {
    display: inline-block;
    width: 0.7rem;
    height: 0.7rem;
    margin-inline-end: var(--space-2);
    border: 2px solid currentColor;
    border-radius: 50%;
    background: currentColor;
  }
  .lg-swatch.k-milestone {
    border-radius: 0;
    transform: rotate(45deg) scale(0.85);
  }
  .lg-swatch.k-indicator {
    border-radius: 0;
  }
  .lg-swatch.pending {
    background: var(--color-surface);
  }
  /* The side panel's own parts, as on the Risks page. */
  .lg-lead {
    margin: 0 0 var(--space-3);
    font-size: var(--text-lg);
    font-weight: var(--weight-bold);
    line-height: 1.4;
  }
  .lg-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin: 0 0 var(--space-4);
  }
  .lg-facts {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--space-3) var(--space-4);
    margin: 0 0 var(--space-4);
  }
  .lg-facts dt {
    color: var(--color-text-muted);
  }
  .lg-facts dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
  .lg-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin: var(--space-5) 0 0;
  }
</style>
````

- [ ] **Step 2: Add the menu entry**

In `src/lib/shell.ts`, in the `NavIcon` type, add `'connections'` after `'gantt'`. Replace:

````ts
type NavIcon = 'items' | 'approvals' | 'upload' | 'someone' | 'reviews' | 'executive' | 'portfolio' | 'pathway' | 'gantt' | 'risks' | 'merl' | 'governance' | 'data' | 'people' | 'jobs' | 'errors' | 'play' | 'book';
````

with:

````ts
type NavIcon = 'items' | 'approvals' | 'upload' | 'someone' | 'reviews' | 'executive' | 'portfolio' | 'pathway' | 'gantt' | 'connections' | 'risks' | 'merl' | 'governance' | 'data' | 'people' | 'jobs' | 'errors' | 'play' | 'book';
````

In the same file, in `navLinks`, replace:

````ts
      { href: '/gantt', key: 'nav.gantt', icon: 'gantt' },
````

with:

````ts
      { href: '/gantt', key: 'nav.gantt', icon: 'gantt' },
      { href: '/connections', key: 'nav.connections', icon: 'connections' },
````

It is not wrapped in `when(access.internal, ...)`: the page is for everyone.

- [ ] **Step 3: Add the icon**

In `src/components/Icon.astro`, in `PATHS`, after the line that starts `  gantt: 'M4 3v18M7 6h7M10 11h9M8 16h6',` add:

````ts
  connections: 'M6 8a2 2 0 100-4 2 2 0 000 4zm12 0a2 2 0 100-4 2 2 0 000 4zm-6 12a2 2 0 100-4 2 2 0 000 4zM8 6h8M7 7.7l4 8.6m6-8.6l-4 8.6',
````

- [ ] **Step 4: Types, lint and the menu's unit test**

```bash
npm run typecheck 2>&1 | tail -6 && npm run lint && npx vitest run --project unit tests/unit/help.test.ts 2>&1 | tail -5
```

Expected: `0 errors`, `0 warnings`, `0 hints`; lint prints nothing; every test in `help.test.ts`
passes.

- [ ] **Step 5: The page in a browser**

```bash
npm run test:e2e -- tests/e2e/connections.spec.ts 2>&1 | tail -20
```

Expected: `11 passed`. The last test ("on a phone over Slow 3G ...") is the weight budget: under
150 KB, within 8 seconds, at most 2 scripts and both embedded in the page. If it fails on weight,
read A5 before changing anything.

- [ ] **Step 6: The menu in a browser, and the bundle**

```bash
npm run test:e2e -- tests/e2e/views-four.spec.ts tests/e2e/counterpart.spec.ts 2>&1 | tail -12
```

```bash
npm run build 2>&1 | tail -3 && npm run check:bundle
```

Expected: every test passes; the bundle is about 117 KB of 300 KB.

- [ ] **Step 7: Commit**

```bash
git add src/pages/connections.astro src/lib/shell.ts src/components/Icon.astro tests/e2e/connections.spec.ts tests/unit/help.test.ts tests/e2e/views-four.spec.ts tests/e2e/counterpart.spec.ts && git commit -m "Add the Connections page: how the records link, and where a link is missing"
```

---

## Task 11: The decision, the design system and the manuals

**Files:**
- Modify: `docs/07_DECISIONS_AND_OPEN_QUESTIONS.md`
- Modify: `docs/08_DESIGN_SYSTEM.md`
- Modify: `docs/manuals/user-guide.md`
- Modify: `docs/manuals/quick-guide.md`
- Modify: `docs/manuals/admin-guide.md`

Each insertion is one line of a table or one block. Copy it whole. If you had to use other numbers
than 212 or v0.23 (Task 0), change them in the text too.

- [ ] **Step 1: Decision 212**

In `docs/07_DECISIONS_AND_OPEN_QUESTIONS.md`, in the decisions table, add this row after the row
that starts `| 211 | 4 Dec 2026 |` (it is one long line):

````markdown
| 212 | 8 Dec 2026 | **Connections: one page draws how the records link, and where a link is missing.** **Why:** each register shows one kind of record. Nothing showed how a reform's workstreams, deliverables, activities, milestones, evidence, risks, decisions and institutions hang together, or which records hang on nothing. **What it shows:** `/connections` (French: Liens), in the Views menu for everyone. Each record is a dot (a milestone is a diamond, an indicator a square, evidence not yet validated is hollow), larger the more links it has; each link is a line, dashed for a dependency. An institution is a dot too, named exactly as the records name it (`owner_institution`). Indicators are off until ticked. Programme-wide milestones join no reform. **How it is built:** one query (`src/lib/link-graph-sql.ts`) runs with the reader's rights, so row-level security decides what anyone sees: a counterpart gets the records of their own reforms, with no indicators and no dependencies. The server places the dots (the same records always land in the same place) and sends SVG in which every dot is a link. So the page works with no JavaScript: the filters, the search, a record's panel and **Show only what is near this** are ordinary links and one form, and a table under the drawing lists every record, 50 a page. A small script, embedded in the page (under 2 KB), adds three things: the whole drawing follows the pointer and eases to rest, a dot under the pointer or the keyboard lights its links, and the search box marks matches as you type. **Gaps (programme staff only):** the Gaps view rings a record with no evidence, a completed record with no evidence (rule B09), a record with no institutional owner, a record linked only to a reform, and a record linked to nothing (rule B16 for evidence). The panel names the gap and links to the rule on the Rules page; the page neither runs nor restates a rule. Cancelled and closed records have no gaps. A counterpart reads only part of the evidence, so a gap worked out for them would be wrong; they get none. **Weight:** the page stays under 150 KB on Slow 3G (decision 41). The shell costs about 99 KB before any record, and a dot with its lines about 0.4 KB, so a drawing never holds more than 80 dots (`MAX_DOTS`): first activities and milestones fold into their deliverable, then the least linked records are left out of the drawing. A notice says which happened, and the counts, the gaps and the table still cover every record. **Motion:** nothing loops. The drawing moves only while the pointer moves, and not at all with reduced motion or on a touch screen (decision 117 holds). No migration, no new dependency, nothing stored. **Four points Akwasi confirmed on 8 Dec:** the drawing does not drift when nobody touches it; gaps are for programme staff only; the page is Connections, Liens in French; institutions are dots that everyone sees. Code: `src/lib/link-graph.ts`, `src/lib/link-gaps.ts`, `src/lib/link-search.ts`, `src/lib/link-graph-sql.ts`, `src/lib/link-graph-server.ts`, `src/components/LinkGraph.astro`, `src/scripts/link-graph.ts`, `src/pages/connections.astro`. Tests: `tests/unit/link-graph.test.ts`, `tests/unit/link-gaps.test.ts`, `tests/unit/link-search.test.ts`, `tests/db/link-graph.test.ts`, `tests/e2e/connections.spec.ts`. | Akwasi | Akwasi, 8 Dec ("graph is for every one", "the entire artifact should follow the trajectory of the mouse when it hovers. Also the motion should be smoother", "Explore links", "and also spot gaps"; on the four points the builder recommended, "Yes, all four"); decisions 41 and 117; CLAUDE.md rules 1, 3, 8, 9 and 12 |
````

- [ ] **Step 2: Design system, update v0.23**

In `docs/08_DESIGN_SYSTEM.md`, put this block above the line `## Update v0.22: Before you send, in
the Gantt chart's review (4 Dec 2026, decision 209)`, with one blank line after it:

````markdown
## Update v0.23: Connections, a drawing of how the records link (8 Dec 2026, decision 212)

- **Frame:** the drawing is one SVG on `--color-surface` with a 1 px border and the medium radius,
  1200 by 720 units, scaled to the width of the page. Above it: one form (reform, search, record
  types as tick boxes, **Apply**) and the two views as links (**All links**, **Gaps**). Under it:
  the legend in muted text, then the table of every record.
- **Marks:** a record is a circle, a milestone a diamond, an indicator a square. The radius grows
  with the number of links. Evidence not yet validated is hollow. A link is a 1 px line in
  `--color-border-strong`; a dependency is dashed (5 4).
- **Colour:** the delivery chain (reform, workstream, deliverable, activity, milestone) is the
  accent green; size and shape tell its levels apart. Five new tokens colour the rest:
  `--color-node-evidence`, `--color-node-risk`, `--color-node-decision`,
  `--color-node-institution`, `--color-node-indicator`, each with a dark value, each checked
  against the surface in `tests/unit/contrast.test.ts`. Colour never stands alone: the legend, the
  dot's title and the table say the type in words.
- **Labels:** a reform's ID always shows (13 px, semibold). Any other dot shows its ID (11 px, with
  a halo in the surface colour) when it is pointed at, focused, lit as a neighbour, matched by the
  search or open in the panel. The dot's title has the ID and the name, cut at 72 characters; the
  panel and the table have the name in full.
- **Focus and the open record:** a 3 px outline in `--color-text` on the mark itself, not a box
  around it.
- **Stepping back:** what is not the point drops to 18% opacity: everything but a dot and its
  neighbours while one is lit, everything without a gap in the Gaps view, everything a search did
  not match.
- **Gaps:** a 2 px ring in `--color-rag-amber`, 4 units outside the mark. The panel lists the gaps
  in words with a link to the rule.
- **Panel:** selecting a dot opens the record beside the drawing (under it on a phone): type, ID,
  name, institution, its links grouped by what they mean ("Part of", "Contains",
  "Supported by", "Risks"), then **Open the record** and **Show only what is near this**.
- **Crowded drawings:** never more than 80 dots. A notice in the usual notice style says when
  activities and milestones were folded into their deliverable (the dot then reads "DL-RA2-840 +12")
  or when the least linked records were left out. The table always lists everything.
- **Classes:** everything starts with `lg` or `k-`; the style is global, not scoped, so no
  attribute is stamped on each dot (decision 41). A dot carries `data-rest` (what its title's cut
  took off) or `data-own` (how much of its title is its own ID and name, when a note about folded
  records follows) only when its title is not its whole ID and name. The page script uses them so
  that typing in the search box finds what the server finds, without the name being sent twice.
````

- [ ] **Step 3: Design system, the chart and the motion**

In section 4 ("Charts"), add this row to the table after the row that starts `| Gantt | `:

````markdown
| LinkGraph | How the records link: a dot for each record (diamond for a milestone, square for an indicator, hollow for evidence not yet validated), a line for each link, dashed for a dependency. Every dot is a link that opens the record's panel; the Gaps view rings records with something missing. At most 80 dots; the table under it lists every record | Connections (decision 212) |
````

In section 5, under "Motion (decision 117)", add this row to the table after the row that starts
`| Side menu (decision 122) | `:

````markdown
| Connections drawing (decision 212) | The whole drawing follows the pointer, up to the width of its own margin, easing 8% of the way each frame and stopping when it arrives; it holds still while a dot is lit. A dot and its links light under the pointer or the keyboard while the rest fades to 18% (150 ms). Dots fade in on arrival, then the lines 200 ms later | Pointer over the drawing with a mouse; hover and focus; arriving from another page |
````

In the rules under that table, replace the bullet that starts ``- Add new motion here and in
`motion.css`, not in components.`` with these two bullets:

````markdown
- Add new motion here and in `motion.css`, not in components. Two scripts are kept apart so the shared script stays inline: the sign-in chips' (decision 167) and the Connections drawing's (decision 212, `src/scripts/link-graph.ts`). The Connections script is small enough to be embedded too, so that page has two inline scripts and still downloads none; its test allows two and holds the page script under 2 KB.
- The Connections drawing moves by one transform on one group. It moves only while the pointer moves, so it does not loop; it does nothing with reduced motion or without a mouse.
````

- [ ] **Step 4: The user guide**

In `docs/manuals/user-guide.md`, put this block above the paragraph that starts `**Gantt chart**
answers "when is each piece of work planned, and is it on time?".`, with one blank line after it:

````markdown
**Connections** answers "how do the records link, and where is a link missing?". Select **Connections** in the left menu.
- The drawing shows each record as a dot and each link as a line. A milestone is a diamond. Evidence that is not validated yet is hollow. A dot is larger the more links it has. A dashed line means one item waits for another.
- Point at a dot, or Tab to it, to light the records it links to. Select it to read the record beside the drawing: its type, its institution and everything it links to. From there, **Open the record** goes to its page and **Show only what is near this** redraws the page around it.
- Choose a reform, tick the types of record you want, or type in the search box, then select **Apply**. The search looks at IDs and names. As you type, the dots on the drawing whose ID or name matches light up. **Apply** (or Enter) searches every record: it also finds a record folded into a deliverable or left out of a crowded drawing, lights the deliverable it is folded into, and filters the table.
- A drawing holds at most 80 dots. When there are more records than that, activities and milestones are folded into their deliverable first (the dot then shows a number, such as "+12"), then the least linked records are left out. A line above the drawing says so. The table under the drawing always lists every record, 50 a page.
- **Gaps** (programme staff only) rings the records with something missing: no evidence, complete with no evidence, no institutional owner, linked only to a reform, or linked to nothing. Select a ringed dot to read what is missing and which rule covers it. Nothing is changed from this page: to fix a gap, send an update for the record in the usual way.
- With a mouse, the drawing follows the pointer a little. It stays still if your device asks for reduced motion.
````

In the same file, in the list under "If you are a government counterpart", add this line after the
line that starts `- **Gantt chart** shows your reforms' activities and milestones month by month.`:

````markdown
- **Connections** shows how your reforms' records link: workstreams, deliverables, activities, milestones, the evidence shared with you, risks, decisions and institutions. You do not see indicators, dependencies or the Gaps view.
````

- [ ] **Step 5: The quick guide**

In `docs/manuals/quick-guide.md`, replace:

````markdown
- **Left menu, Views:** Executive, Portfolio, Pathway, Gantt chart, Risks, Monitoring & Evaluation, Decisions and actions.
````

with:

````markdown
- **Left menu, Views:** Executive, Portfolio, Pathway, Gantt chart, Connections, Risks, Monitoring & Evaluation, Decisions and actions.
````

and add this row to the table "What do you want to do?" after the row that starts `| See when each
activity and milestone is planned, month by month |`:

````markdown
| See how the records link, and where a link is missing | **Connections** | Everyone. Gaps are for programme staff |
````

- [ ] **Step 6: The admin guide**

In `docs/manuals/admin-guide.md`, section 11, replace the start of the first bullet:

````markdown
- All seven views (Executive, Portfolio, Pathway, Gantt chart, Risks, Monitoring & Evaluation, Governance) read
````

with:

````markdown
- All eight views (Executive, Portfolio, Pathway, Gantt chart, Connections, Risks, Monitoring & Evaluation, Governance) read
````

and add this bullet after the bullet that starts `- **Changing dates on the Gantt chart (decision
206).**`:

````markdown
- **Connections (decision 212).** `/connections` runs one query (`src/lib/link-graph-sql.ts`) with the reader's rights and builds the drawing with `src/lib/link-graph.ts` (pure functions, tested in `tests/unit/link-graph.test.ts`). It stores nothing and needs no migration. A counterpart gets their own reforms' records, without indicators, dependencies or gaps (`tests/db/link-graph.test.ts` checks every role). Gaps come from `src/lib/link-gaps.ts`; they point at rules B09 and B16 but do not run them, so a change to a rule's wording needs no change here. A drawing holds at most 80 dots (`MAX_DOTS`), because each dot costs about 0.4 KB and the page must stay under 150 KB on Slow 3G: do not raise the number without measuring (`tests/e2e/connections.spec.ts` measures the worst case). To change what links are drawn, change the query and its test together.
````

- [ ] **Step 7: Check and commit**

Some unit tests read the documents, so run them all.

```bash
npm run test 2>&1 | tail -5; grep -c $'\u2014' docs/manuals/user-guide.md docs/manuals/quick-guide.md
```

Expected: every test passes (1,500 in 76 files on `15c1a49`), and `0` beside each manual: the
second command counts em dashes, which the house style does not allow.

```bash
git add docs/07_DECISIONS_AND_OPEN_QUESTIONS.md docs/08_DESIGN_SYSTEM.md docs/manuals/user-guide.md docs/manuals/quick-guide.md docs/manuals/admin-guide.md && git commit -m "Record decision 212 and document Connections"
```

---

## Task 12: Everything together, then stop

**Files:** none.

- [ ] **Step 1: The fast checks**

```bash
npm run typecheck 2>&1 | tail -6 && npm run lint && npm run test 2>&1 | tail -5
```

Expected: `0 errors`, `0 warnings`, `0 hints`; lint prints nothing; your baseline from Task 0 plus
65 tests, all passing.

- [ ] **Step 2: The database test**

```bash
npm run test:db -- tests/db/link-graph.test.ts 2>&1 | tail -5
```

Expected: `Tests  10 passed (10)`.

- [ ] **Step 3: The build and the bundle**

```bash
npm run build 2>&1 | tail -3 && npm run check:bundle
```

Expected: the build completes; about 117 KB of 300 KB.

- [ ] **Step 4: The whole browser suite**

```bash
npm run test:e2e 2>&1 | tail -30
```

Expected: every test passes. This was **not** run when the plan was written (A7). If a test this
plan does not touch fails, run it again on its own once (another agent may have rebuilt the shared
database in the middle of the run). If it still fails, write down its name and error for Akwasi.
Do not change code this plan does not name to make it pass.

- [ ] **Step 5: See what you made**

```bash
git status --short && git log --oneline origin/main..HEAD
```

Expected: nothing uncommitted except `.env` being ignored (and no file named ` 2.`); ten commits,
one each from Tasks 1 to 8, 10 and 11.

- [ ] **Step 6: Look at it yourself**

Start the app (`npm run build && npm start`, or `npm run dev`), sign in as programme staff and open
`/connections`. Check by eye: the drawing follows the mouse and comes to rest; a dot lights its
links; a dot opens its panel; **Gaps** rings records; EN | FR switches every label; the dark theme
reads well; with the browser set to reduced motion nothing moves.

- [ ] **Step 7: Report to Akwasi, and stop**

Tell him: what passed, with the numbers; anything that failed and why; that the branch
`feat/connections-graph` is committed locally and **not pushed**; and what the plan left out on
purpose (the end of section B). Push and open a pull request only when he says so. Never merge
to `main`: it deploys itself.

---

## C. Checked against the spec

| Spec section | Where it is built |
|---|---|
| 1. Explore links; spot gaps; for everyone, each sees only what they may read | Tasks 2, 3, 4, 10 |
| 4. Dots and lines; one record one dot; stage links go to the reform; programme-wide milestones join no reform; two spellings stay two dots | Task 2 (`buildGraph` and its tests), Task 4 (the query) |
| 5. The page: summary, filters, search, the two views, the drawing, the table at 50 a page | Task 10 |
| 5. Exploring: highlight, the panel, "near this" | Tasks 8 and 10 |
| 5. Gaps: five kinds, counts that filter, a link to the rule, programme staff only | Tasks 3 and 10 |
| 6. Motion: follow the pointer, fades, arrival, no idle drift, reduced motion, touch | Tasks 7 and 8; the two motion tests in Task 9 |
| 7. Built as: server reads, pure functions, SVG component, page, small script | Tasks 1 to 10 |
| 7. Size: crowded drawings; under 150 KB on Slow 3G | Task 2 (`foldLeaves`, `capGraph`), the Slow 3G test in Task 9 |
| 7. Language; errors (empty, a record the reader may not read) | Tasks 5 and 10 |
| 8. Tests: unit, every role, end to end, contrast, Slow 3G, bundle | Tasks 1 to 4, 6, 9, 10, 12 |
| 9. Documents | Task 11 (the tour and the PDF guides are left for their next edition) |
| 10. The four points, now confirmed | A1; decision 212 in Task 11 |

Where the build differs from the first draft of the spec (the spec has been corrected to match):
the crowded-drawing limit is 80 dots, folded and then capped, not 250; a counterpart does read
their own reforms' risks and decisions; the panel names the gap and links to the rule instead of
quoting the rule's message; "linked to nothing" also covers a risk or decision with no link at
all; the page may embed two scripts.
