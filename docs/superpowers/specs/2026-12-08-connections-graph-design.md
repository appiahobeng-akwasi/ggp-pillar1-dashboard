# Connections: a graph of how the records link (design)

Date: 8 Dec 2026. Status: corrected the same day to match what was built and tested. The
implementation plan is `docs/superpowers/plans/2026-12-08-connections-graph.md` (decision 212).
Nothing is committed or merged. Akwasi confirmed the four points of section 10 on 8 Dec 2026.

## 1. What it is for

One page that draws the programme's records as dots and the links between them as lines, in the
manner of Obsidian's graph view. It has two jobs, both asked for by Akwasi on 8 Dec:

1. **Explore links.** See what a record is connected to, and go to any of them in one click.
2. **Spot gaps.** See what is not connected: an item with no evidence, an item with no owner, a
   risk tied only to a reform, evidence tied to nothing.

It is for everyone who signs in. Each person sees a graph built only from the records they may read.

## 2. What the seed data showed

A mock built from `seed/revised_2026_11` (69 records, 105 links) showed:

- Evidence is what joins the three reforms. EV-001 and EV-002 each support all three.
- Risks and decisions link only to reforms, never to a deliverable or milestone.
- No activity has evidence.
- Cassava, rice and coffee have no owner institution.
- The owner "BCC" is written two ways.
- 15 of the 55 evidence links point to pathway stage records.

These are the kind of findings the page should make obvious.

## 3. Approaches considered

| | Approach | For | Against |
|---|---|---|---|
| A | **The server lays the graph out and draws it as SVG. A small page script adds the motion.** | Works without JavaScript. Every dot is a real link. Keyboard and screen readers work. Fits the design system (charts are server-rendered SVG; only opacity and transform move). | The dots do not float on their own. |
| B | Canvas with live physics in the browser (the mock) | The smoothest floating motion. | Nothing without JavaScript. Dots are not links. Poor for screen readers. A loop that never stops breaks the motion rules (decision 117). |
| C | A graph library (d3-force) | Less code to write. | A new dependency for something about 150 lines long. Same drawbacks as A or B depending on how it draws. |

**Chosen: A.** It keeps the look and the follow-the-cursor motion, and it obeys the non-negotiables
(low bandwidth, accessibility, the database as gatekeeper).

## 4. What is on the graph

**Dots (records)**

| Record | Drawn as | On at first |
|---|---|---|
| Reform | Large dot with its code | Yes |
| Workstream, deliverable, activity | Dots, smaller down the chain | Yes |
| Milestone | Diamond | Yes |
| Evidence | Dot in its own colour; a hollow ring while the file is still pending | Yes |
| Risk, decision | Dots in their own colours | Yes, for people who may read them |
| Institution (the owner) | Grey dot | Yes |
| Indicator | Dot in its own colour | No (a tick box turns it on) |

A dot's size grows with its number of links. Shape and a text legend carry the meaning as well as
colour. Programme-wide milestones (`scope = 'programme'`) sit in their own cluster, joined to no
reform.

**Lines (links)**

| Line | Comes from |
|---|---|
| The chain | `workstreams.reform_id`, `deliverables.workstream_id`, `activities.deliverable_id`, `milestones.deliverable_id` or `reform_id` |
| Supports | `evidence_links` |
| Threatens | `risk_links` |
| Decided | `decision_links` |
| Owns | `owner_institution` on the item, exactly as written. Two spellings stay two dots: the page never merges names by guessing. |
| Measures | `indicator_reform_links` |
| Waits for | `dependencies`, drawn dashed |

A link to a pathway stage is drawn as a link to that stage's reform, and the side panel says which
stage. Stages are not dots, which keeps the picture readable.

One decision or one evidence item is one dot, however many links it has.

**Left for later:** actions, adaptations, people, and colouring dots by their rating.

## 5. The page

Address `/connections`, under Views in the menu, for everyone. English name "Connections", French
"Liens".

- **Top:** the summary line (how many records, links and gaps are shown), the reform filter, tick boxes for
  record types, a search box, and the switch between **All links** and **Gaps**.
- **Middle:** the graph, the full width of the page.
- **Below:** the same content as a table (record, type, number of links, gaps), 50 rows a page.
  This is the text alternative and the view for a phone.

**Exploring**

- Point at a dot: it and its neighbours stay lit, the rest fade, and the neighbours' IDs show.
- Click a dot (or press Enter on it): the side panel opens from the right, as on other pages
  (`?item=deliverable:DL-RA1-001`). It shows the record's name, status, owner, its links grouped
  by type (each one a link), its gaps, and **Open the record**.
- **Show only what is near this** in the panel redraws the graph with that record and everything
  within two links of it (`?near=`). This is Obsidian's local graph.

**Spotting gaps**

The **Gaps** switch (`?view=gaps`) fades every record with no gap and rings the ones that have one.
The summary line counts gaps by kind, and each count is a filter.

| Gap | Applies to |
|---|---|
| No evidence | Deliverable, milestone, activity |
| Complete, no evidence | The same, when marked complete (gate rule B09) |
| No owner institution | Workstream, deliverable, activity, milestone |
| Linked only to a reform | Risk, decision |
| Linked to nothing | Evidence (gate rule B16); a risk or decision with no link at all |

Cancelled and closed records have no gaps. Gaps are worked out on the whole graph, before any
filter.

Gaps are facts about links, worked out in one place (`src/lib/link-gaps.ts`). Where the gate
already has a rule for the same fact (B09, B16), the panel names the gap in the page's own words
and links to that rule on the Rules page (`/rules?open=B09`). It does not quote or run the rule.
The graph never passes or fails anything: the gate still decides.

**Gaps are shown to programme staff only.** A counterpart reads only the evidence shared with
them, so "no evidence" would be wrong for them. They get the explore view of their own reforms,
with those reforms' risks and decisions, and with no indicators and no dependencies.

## 6. Motion

- **The whole graph follows the cursor.** While the pointer is over the graph, the drawing glides
  towards it with a soft lag and eases back to the centre when the pointer leaves. It is one
  `transform` on one SVG group, eased each frame, so it is smooth and cheap. It stops at the frame
  edge so nothing is cut off.
- **Highlights fade** in and out (opacity only, 150 ms).
- **Arriving on the page:** dots fade in, lines after them, once.
- **No idle drift.** The mock's dots floated all the time. The design system says nothing loops
  for ever (decision 117), so the graph is still when the pointer is still. This is the one
  visible change from the mock.
- **Reduced motion:** no follow and no fades. On a touch screen there is no hover, so no follow;
  a tap opens the panel.

Add the new motion to `docs/08_DESIGN_SYSTEM.md` section 5 and `src/styles/motion.css`.

## 7. How it is built

| Piece | File | Job |
|---|---|---|
| Reading the records | `src/lib/link-graph-server.ts` | Queries through `asUser()`, so row-level security decides what comes back. A link whose other end the person may not read is dropped. No new table, no migration. |
| Building the graph | `src/lib/link-graph.ts` | Pure functions: rows in, dots and lines out; the filters; "near this"; the layout. |
| Gaps | `src/lib/link-gaps.ts` | The list in section 5, as pure functions. |
| Layout | in `link-graph.ts` | A small force layout run on the server for a fixed number of steps, seeded from the record IDs, so the same records always land in the same places. Reforms are pinned apart first, so each reform keeps its own region. |
| Drawing | `src/components/LinkGraph.astro` | SVG: each dot an `<a>` with its name as its label; colours from the tokens, both themes. |
| Page | `src/pages/connections.astro` | Filters as plain links and one form, the graph, the table, the side panel. |
| Search matching | `src/lib/link-search.ts` | One rule shared by the page and the script, so both match the same way, on the same text: a dot's title is cut short, so the file also makes the title and gets the whole ID and name back from it for the script. |
| The query | `src/lib/link-graph-sql.ts` | The query as text, so the database test runs the very text the page runs. |
| Motion and hover | `src/scripts/link-graph.ts` | Follow, highlight, search-as-you-type. On this page only, embedded in the page, under 2 KB. |

Without JavaScript the page still works: the graph is drawn, every dot is a link, filters and the
panel are page addresses.

**Size.** The view must stay under 150 KB on Slow 3G. Measured: the page costs about 99 KB before
any record is drawn, and a dot with its lines about 0.4 KB. So a drawing never holds more than 80
dots. Above that, activities and milestones fold into their deliverable (a count on the dot); if
that is not enough, the least linked records are left out of the drawing. A notice says which
happened. The summary line, the gap counts and the table always cover every record, and the reform
filter, fewer record types or "near this" bring the rest back into the drawing.

**Language.** Every label, legend entry, gap name and message goes in `src/i18n/en.json` and
`fr.json`. Record names are shown as stored.

**Errors.** No records to show: the usual empty state. A query that fails: the usual error page.
A record named in `?item=` or `?near=` that the person may not read: the graph without a panel and
a short notice, never a hint that it exists.

## 8. Tests

- **Unit:** building dots and lines from rows; one decision with three links is one dot; a
  programme-wide milestone joins no reform; each gap, one fixture that has it and one that does
  not; the layout gives the same places for the same records; "near this" at two links.
- **Row-level security:** one test per role on what the graph query returns. A counterpart gets
  their own reforms' records and the shared ones only, no indicators and no dependencies. The page
  works out no gaps for them.
- **End to end:** the page loads; a dot opens the panel; the reform filter and the Gaps switch
  work; a crowded drawing; it works with JavaScript off; reduced motion; motion on; French.
- **Checks:** contrast for any new colour pair in both themes; the Slow 3G budget; bundle size.

## 9. Docs to update when built

Decision 212 in `docs/07`, update v0.23 in `docs/08`, and the user guide, the
quick guide and the admin guide in `docs/manuals`. Left for later: the narrated tour and the PDF
guides (they are regenerated as an edition) and a link on the home page.

## 10. Four points, confirmed by Akwasi on 8 Dec 2026

The plan was built on these recommended defaults, and Akwasi confirmed all four ("Yes, all four").
Decision 212 records them.

1. **No idle drift** (section 6). The graph is still when the pointer is still, because decision
   117 says nothing loops forever.
2. **Gaps for programme staff only** (section 5).
3. **The name.** "Connections" / "Liens".
4. **Institutions as dots.** They come from the owner text as written, so spelling differences
   show as separate dots. Everyone sees them, counterparts included.
