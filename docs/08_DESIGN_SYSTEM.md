# Design system: "Growth"

## Update v0.26: Activity 30-day review, log retention and self-service sign-in history (10 Dec 2026, decisions 219 and 220)

- **Last 30 days review box:** Above the tabs on `/admin/activity`, a bordered `.review-box` holds five responsive linked stat cards (`.review-grid`, `repeat(auto-fit, minmax(9.5rem, 1fr))`) with tabular numerals and optional amber warning tint (`--color-rag-amber-bg` / `--color-rag-amber-line`) when refused sign-ins or failed authenticator checks are non-zero. Below the cards sits either a calm muted line when no review flags are raised, or a tinted amber flag list linking directly to the filtered Activity view.
- **Log retention card:** Below the table on `/admin/activity` (`#retention`), a standard `.card.stack` shows the current retention status and, for `super_admin` only, a single numeric month input (`1` to `120`, blank = keep everything). Programme administrators see the same read-only `admin.super_only_note` used on `/admin/rules`.
- **Self-service sign-in history:** Inside the Sign-in and security card on `/account`, a `.sign-in-history` subsection lists the signed-in person's last 10 sign-in, MFA and sign-out events in a `.table-wrap` > `.data-table` with `.pill-*` event badges. Zero new client JavaScript and 0 px sideways scroll at 320 px on `/admin/activity`, `/account` and `/help`.

## Update v0.25: Files inventory page (10 Dec 2026, decision 218)

- **Reuses existing patterns:** `/admin/files` uses `.page-head.with-action` (heading, intro, secondary **Export CSV** button), `.figures` cards for totals by kind (counts and formatted byte sizes, no chart library), a GET `.filters` bar capped at 15 rem per field on desktop and full width on phones, a labelled summary line, `.table-wrap` > `.data-table`, tinted `.pill-*` kind and validation badges, monospace 12-character SHA-256 cells with the full fingerprint in `title`, `EmptyState.astro`, and a keyset `.pager`.
- **Zero new client JS or colour tokens:** Everything renders on the server using existing tokens, with 0 px sideways page scroll at 320 px.

## Update v0.24: Activity log page (10 Dec 2026, decision 217)

- **Reuses existing patterns:** `/admin/activity` uses `.page-head.with-action` (heading, one-line intro, secondary **Export CSV** button), `LinkTabs` with quiet counts (`Changes`, `Sign-ins`, `Files and exports`), a GET `.filters` bar, a labelled summary line showing matching count and date range, `.table-wrap` > `.data-table`, tinted `.pill-*` labels, `EmptyState.astro` when zero rows match, and a keyset `.pager` (**Newest** and **Older**).
- **Zero-script disclosure:** Before-and-after field changes over 120 characters, and rows with more than four changed fields, fold inside plain `<details><summary>` elements styled with existing border and link tokens. No new client JavaScript and no new colour tokens.
- **Phones (320 px):** Filter fields flex-wrap with `min-width: 0; max-width: 100%`, tabs scroll inside their row, and the data table scrolls inside `.table-wrap` so the page never scrolls sideways.

## Update v0.23: Connections, a drawing of how the records link (8 Dec 2026, decision 213)

- **Frame:** the drawing is one SVG on `--color-surface` with a 1 px border and the medium radius,
  1200 by 720 units, scaled to the width of the page. Above it: one form (reform, search, record
  types as tick boxes, **Apply**) and the two views as links (**All links**, **Gaps**). Under it:
  the legend in muted text, then the table of every record.
- **Marks:** a record is a circle, a milestone a diamond, an indicator a square. The radius grows
  with the number of links. Evidence that is not validated (waiting or rejected) is hollow. A link is a 1 px line in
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

## Update v0.22: Before you send, in the Gantt chart's review (4 Dec 2026, decision 209)

- **Section:** **Before you send** sits between what the change affects and the reason, with the
  same heading size as the review's other sections and one muted sentence under it.
- **Points:** each point is a line of the review list with a solid 3 px `--color-rag-red` left
  border, holding only the field's label in bold and its box at full width (a two-line text area
  for sentences, a text box, a date box or a select). No line of the check's words above the box:
  the label says what to write. When the change moves several items, the label starts with the
  item's ID ("MS-893: What is blocking or delaying it").
- **Links:** a point with no box links the item's ID to its page in a new tab (`target=_blank`,
  `rel=noopener`, a title saying so), so the review stays open.
- **After a refusal:** the message stays in the existing red-bordered box at the foot of the
  dialog; the points move up into **Before you send** and the first box takes the focus. No new
  colour, size or animation.

## Update v0.21: changes waiting for approval on the Gantt chart (4 Dec 2026, decision 208)

- **Waiting outline:** where a change waiting for approval puts an item, the chart draws its shape
  (bar or diamond) as an outline only: `fill: none`, 1.5 px `--color-rag-amber`, dashed `3 2`. It
  sits under the item's own shape, so the approved dates stay on top and readable. The legend shows
  the outline beside the **Change awaiting approval** chip.
- **Who and when:** the chip's title and the row's accessible label say whose change it is and the
  dates it gives ("Your change (15 Apr 2027) is waiting for approval."). No new colour or text size.
- **Review line:** in the review dialog, a send that replaces a waiting change gets a line with a
  dashed amber left border (`tone-waiting`), next to the solid borders the other effects use.
- **Update card:** a change still waiting adds one sentence to the existing notice; no new style.

## Update v0.20: an update card that shows its gaps (4 Dec 2026, decision 207)

- **Width:** the update card uses the page's width (`--content-max`), not the 720 px reading
  column. The item's facts above it keep the reading width.
- **Field tiles:** each section's fields sit in a grid (`repeat(auto-fill, minmax(15rem, 1fr))`),
  one tile per field with its label, box and the checks' points. Sentence fields (description,
  next action, blocker, comment, reason and impact of a date change, acceptance criteria) span two
  columns from 48rem. On a phone, one tile to a row.
- **States:** filled is a gradient from 30% to 80% of `--color-rag-green-bg` mixed with
  `--color-canvas`, with a border of 35% `--color-rag-green`; needed and empty, or questioned by the
  checks, is the same from `--color-rag-red-bg` with a 35% `--color-rag-red` border and a small red
  tag (**Needed** or **Check this**); optional and empty stays on the canvas. The mixes live in the
  card's own styles (`color-mix`), so the dark theme follows and no other page loads them. The box inside a tinted tile is transparent so the tint shows through.
  Which state a field is in comes from the gate's findings only.
- **Section headings:** the title, then a count on the right ("3 of 4 filled · 1 needed"), red when
  something is needed.
- **Warning dialog:** a modal with a red warning heading, the needed fields as links, a note that
  the check may refuse it, then **Fill them in** (the main button) and **Send anyway**.
- **Pulse:** after **Fill them in**, each needed tile still empty glows faintly red and its ring
  swells a little, five beats of 1.1 s, then the ring stays until the tile is filled. This is the
  one animation that repeats, because the person asked to send and something stops them; it moves
  only opacity and transform, and under reduced motion there is no animation, only the ring.

## Update v0.19: an interactive Gantt chart (4 Dec 2026, decision 206)

The Gantt chart keeps its marks (bars, diamonds, ratings in words) and gets a fresher frame:

- **Header:** the year over the months, shaded bands on alternate months, a firmer line every
  quarter, and a pill naming today on the today line. **Weeks** numbers each week's first day;
  **Quarters** names Q1 to Q4.
- **Zoom:** **Weeks**, **Months** and **Quarters** as link buttons (`?zoom=`), the current one marked.
  For someone who may edit, the chart runs six months further either side, within 2026 to 2031.
- **Bars:** rounded, with the item's ID beside the bar (inside the chart when it would run off).
- **Editing (editors only):** **Edit dates** is a pressed or unpressed button. A movable item shows a
  grab or resize cursor and a focus ring; an item that cannot move is faded, and a done one says why
  on hover. A changed
  item's new dates are a dashed accent outline with small handles at a bar's ends, over its old
  shape faded, with the dates beside it. The changes bar sticks to the bottom of the screen with
  the count, **Undo**, **Discard changes** and **Review and send**. A row with a change has an accent
  bar on the left of its name.
- **Review dialog:** a modal with the headline ("You changed N items. It affects M other items or
  stages."), **What you changed**, **What this affects** (each effect with its tick box when it
  can move with the change), the reason, **Send to** and **Send for approval**. Problems show in an
  alert box, each linked to its item.
- **Waiting for approval:** a small pill beside the item's ID.

Section 4's "no script" still holds for everyone who only reads the chart. The editing script is
sent only to people who may edit, so a reader's page stays within the Slow 3G budget.

## Update v0.18: a richer email layout (3 Dec 2026, decision 201)

Every email keeps the green page of v0.9 and changes its parts, top to bottom:

- **Letterhead:** white, rounded at the top, with the programme's logo centred at 56 px
  (`emailLogo()`) and the GGP Component 1 pill under it.
- **A leaf-green line** (`BRAND.leaf`, `#8fb15a`), 5 px.
- **Title band:** deep green (`#1f3d32`), the kicker in pale lime capitals (`BRAND.lime`,
  `#c5dc9a`), the title in 26 px bold white.
- **Message card:** the lighter green (`#345647`), rounded at the bottom. Section titles are
  18 px bold over a thin rule. The key line sits in a deep green card with a leaf-green left edge
  (`callout`). Buttons are white pills with deep green text, on a white table cell as well, so
  Outlook on Windows still shows them. `tag()` makes a small lime-on-deep label; `divider()` a rule
  across the card.
- **Footer:** centred under the card, in small muted type.

The two accents come from the logo's greens. Emails link the logo from `/brand/`, which is served
with `Cross-Origin-Resource-Policy: cross-origin` so an email can show it.

## Update v0.17: Executive is the landing page again (2 Dec 2026, decision 200)

Signing in and the bare address (`/`) land on Executive. The home page is unchanged but moves to
`/home`: the house in the top bar and the dashboard's name at the top of the menu open it. Nothing
else changes.

## Update v0.16: the home page takes GOV.UK's icons (2 Dec 2026, decisions 193 and 196)

The home page now uses the icons the GOV.UK home page uses, in the dashboard's colours:

- **The band** opens with the programme's logo on its white card (`ProgrammeLogo card`), in either
  theme: the logo's dark greens would vanish on the band's green (decisions 186 and 197).

- **Popular** sits under the band, as on GOV.UK: an arrow (`arrow_right`) in a 2.5 rem pale green
  circle (`--color-tint-green`) beside each link, bold and underlined, as many to a row as fit at
  15 rem.
- **Services and information** and **Recent activity** are ruled rows, as GOV.UK's Services and
  information and Government activity: the name as a bold link, one line under it, and a chevron at
  the end of the row, drawn as two borders of a small square turned 45 degrees in the link colour.
  A service's other pages follow in a small line, so nothing on the page became harder to reach.
- **Featured** is a side column, as on GOV.UK: a 3.5 rem coloured square with its icon beside each
  item (What needs you: red tint, checklist; the report: blue tint, file; the tour: green tint,
  play), then the title as a link and one line.
- **More on the dashboard** is a side column of bold links beside Recent activity.
- The two pairs of columns (two thirds and one third) start under a 2 px accent rule.

## Update v0.15: the home page (2 Dec 2026, decision 193)

The home page (`/`) takes the order of the GOV.UK home page and the dashboard's own look. It is the
one view with a dark band; nothing else changes.

- **Green band.** `--color-band` (#1f7d5e, lighter than the forest, asked for on 2 Dec 2026) with
  `--radius-md` corners, white type (`--color-primary-contrast`, 5:1) and `--color-band-text` (4.7:1)
  for the lines under the title: the title, one line on what the dashboard is for and the search
  box (v0.16 moved **Popular** under the band).
- **Search box.** A label above, a 3 rem field with a 2 px `--color-band-text` border, and a white
  button with the band's green type (`btn-band`), not the amber call to action. A hint under it.
  Focus rings on the band are white, so they show on the green.
- **Suggestions (combobox).** `src/scripts/suggest.ts` turns the field into an ARIA combobox: a list box
  under the field on the surface colour with `--shadow-float`, each option the name over a muted line
  (kind, ID, reform, Sample). The option chosen with the arrows has the hover tint and a 3 px accent
  bar on its left. A hidden status line says how many there are. Every word comes from the page or
  the server; without the script the field is a plain search box.
- **Weight.** Server-rendered; two scripts, both small enough to sit inside the page, so nothing is
  downloaded. Under the Slow 3G budget of decision 41 (tested in `tests/e2e/home.spec.ts`).

## Update v0.14: the stage path, and a little celebration (2 Dec 2026, decisions 191 and 192)

A reform's stages on Pathway are a **stage path**, as in a sales tool: arrow-shaped segments side by
side, separated by a thin chevron of page colour. Done is the button green with a tick, under way the
forest green, blocked the red tint with a red top edge, a stage not marked done the amber tint, and a
stage not started the grey tint, as on a sales path; one that cannot start yet (a stage before it
is open, rule B18) says so to screen readers, and its panel opens with a padlock and the reason. The
stage panel gains **Move this stage on**, in the gate's own style: what is still missing, as a plain
list, then **Mark stage as complete**. When the gate refuses, the list shows as a **snag**: the
site's error box with a red left edge and a warning icon, the one place on the page where red frames a
whole block. After an approval that moves a reform on or completes a milestone, the toast becomes a
**Celebration**: the same forest toast with a tick, and two seconds of confetti in the house greens
and the warm yellow, drawn on a canvas and skipped under reduced motion.

## Update v0.13: Needs attention as a lead figure and a list (1 Dec 2026)

Replaces the to-do card rule of v0.7 (decision 163) on Data quality, at Akwasi's request: the tinted
cards with a 4 px left border looked generic.

- **Lead figure.** When the average score is under the pass mark, it leads: the score as a large
  figure in red over "/ 80", a thin bar with a tick at the pass mark, the sentence saying what is
  wrong and why, then the one primary button and a text link. Bars use the `w-*` width steps,
  never an inline style (content policy).
- **Then a list.** Everything else follows under a small "Then": ruled rows, the bold sentence and a
  muted line on the left, its links on the right (below the text on a phone). No cards, no tints,
  no side strips, no icons or numbers per row; the order says what comes first.
- **One primary action** in the whole section. A training notice is still a form, drawn as a link.

## Update v0.12: the programme's logo, and the green stays (1 Dec 2026, decision 186)

The government blue of decision 183 is withdrawn: the programme green of v0.9 and earlier is the
main colour again, on screen and in everything the dashboard sends. The government's logo of v0.11
is replaced by the programme's logo, **Croissance Verte | RDC**, as the Project Lead's team asked.
Use `ProgrammeLogo` on a page and `logoCardHtml()` in anything built as a string; never draw it by hand.

- **Never recoloured.** The logo's greens and the UK flag in its mark stay as designed. On a light
  page it stands on its own; on the green report, review pack, slides, emails, guides and video,
  and in the dark theme, it sits on a white card with rounded corners.
- **Size:** `size="lg"` (68 px tall) on the sign-in pages, `md` (52 px) above a page heading, 48 px
  on the report cover. The source is small (504 by 142 px), so do not show it larger than about
  140 px tall; ask for the original artwork before any large use (a poster, a banner).
- **The round mark alone** (`LOGO_MARK_WEBP`) is for small places such as the guide's running header,
  on a white disc.
- **In the left menu** the logo loads lazily, and the round mark (shown when the menu is narrowed
  to icons) is the file `LOGO_MARK_SRC`, never data inside the page: the menu is on every page,
  and on a phone, where it is closed, the logo must cost nothing (decision 41).
- **No tricolour strip:** it belonged to the government's identity and is removed.
- **Weight:** under 5 KB (16 colours) as WebP for pages and as PNG for emails, so Executive stays
  under its 150 KB Slow 3G budget.

## Update v0.11: the government's logo (29 Nov 2026, decision 182; replaced by v0.12)

The logo of the government's charte graphique (Feb 2022), sent by the Project Lead as the approved
design. Use `GovLockup` on a page and `govLockupHtml()` in anything built as a string; never draw it
by hand.

- **Parts, never changed or reordered:** the emblem on the left; the State line, blue, yellow and
  red in equal thirds from the top, the emblem's height and 1/30 of it wide (the unit X), with 4X
  either side; the name in capitals, at most five lines and three emblems wide. Clear space of 4X
  all round.
- **Name:** the programme's, in the reader's language (`gov.title_1`, `gov.title_2`).
- **Size:** the emblem is never under 53 px tall on screen. `size="lg"` (80 px) on the sign-in
  pages, `md` (64 px) in a page heading, 56 px on the report cover.
- **Colour:** in colour on a light page; in white on a dark or coloured background (the dark
  theme, the green report and slides). Never the coloured emblem on dark. The name is black or
  white, never in a colour.
- **The tricolour strip** (`GOV_STRIP_HTML`) runs along the foot of printed pages and slides,
  nowhere on screen pages. Keep the flag colours away from status colours: they are not a rating.
- **Weight:** the emblem files are 128 px WebP of about 6 to 7 KB, and the logo's styles live in
  the component, so pages without the logo load nothing extra.
- **Not on:** emails (no images, v0.9), Excel files, uploaded evidence.

## Update v0.10: a call-to-action button (24 Nov 2026, decision 172)

`btn-cta` is for the one action a page most wants taken (Download the template, Print or save as
PDF, Download the file). Solid amber (`--color-cta`, `--gradient-cta`) with white bold text, the
same in both themes. Its ring (`--color-cta-ring`) pulses three times as the page opens, then
rests, and pulses once more on hover or keyboard focus. Under five seconds in all (WCAG 2.2.2);
none with reduced motion. Use it on one or two buttons a page at most, or it stops meaning
anything.

## Update v0.9: what leaves the dashboard looks like the user guides (24 Nov 2026, decision 171)

Everything the dashboard sends or hands out wears the house style of the user guides
(`deliverables/user`): every email (sign-in link, invitation, daily reminders, the Monday summary,
the email when someone is named, administrators' alerts), the review pack on screen, in print
and as a downloaded file, and the Reviews page that lists the packs and prepares them.

- **Palette** (`BRAND` in `src/lib/email/brand.ts`, the same values in `src/styles/pack.css`):
  page `#28483c`, deep `#1f3d32` (table header rows), card `#345647`, rule `#6f8f80`, text
  `#e6eee9`, muted `#b9cbc1`, pale sage rows `#e4ece7` and `#d8e4dc` with ink `#1f3d32`.
- **Parts**, in this order: a running header (a pale dot, the dashboard's name, the "GGP Pillar 1"
  pill on the right) over a thin rule; a small capitalised kicker; the title in large regular
  white type; the body; a footer over a thin rule. Section titles are numbered where the guide's
  are, in regular white type over a thin rule. Lists are rows on alternating pale sage. The line
  that matters most sits in a rounded card. Buttons are pale pills with deep green text.
- **Type:** Arial, Helvetica, sans-serif, so nothing is downloaded.
- **Emails** are tables with inline styles only, no images, web fonts or scripts. Build each one
  with `brandedEmail()` and its helpers (`para`, `heading2`, `rows`, `callout`, `button`, `link`),
  which escape everything they are given.
- **Review pack:** the downloaded file's security policy allows its one style sheet and nothing
  else, so the pack uses classes only, never style attributes. It prints green to the edge of an
  A4 page.
- **Reviews page:** the same parts as the pack (`src/styles/pack.css`): running header, kicker,
  title, the form to prepare a pack in a rounded card with pale fields and a pale pill button,
  and the list of packs as a sage table.
- None of these follows the light or dark switch: the colours are fixed, so they read the same
  in both themes.

## Update v0.8: French as written in the DRC (19 Nov 2026, decision 165)

The French catalogue (`src/i18n/fr.json`) follows the French of Congolese public administration
and development programmes, not the French of France. Dates and numbers use the `fr-CD` locale
(`intlLocale()` in `src/i18n/index.ts`); they read as in Kinshasa. Use these words in new strings:

| English | French (DRC) | Not |
|---|---|---|
| Contributor (the role) | Point focal, points focaux | Contributeur |
| MERL, MERL officer | Suivi-évaluation, chargé(e) de suivi-évaluation | MERL, SEAL |
| Bulk upload, upload | Importation groupée, importer | Téléversement, téléverser |
| Stale | Non actualisé | Périmé |
| Quality score | Note de qualité (la note) | Score |
| Risk score (likelihood × impact) | Cotation | Score |
| Bottlenecks | Goulots d'étranglement (a single blocker stays *blocage*) | Blocages |
| Notices | Notifications | Avis |
| Within 30 days, within 48 hours | Endéans 30 jours, endéans 48 heures | Sous, dans les |
| Reporting, reporting period | Rapportage, période de rapportage | Rapport |
| Executive (the view) | Synthèse, vue de synthèse (*Direction* is a ministry department) | Direction |
| Email | E-mail | Courriel |

Keep the register formal and plain: *vous*, short sentences, the imperative for instructions.
A Congolese reader should still review new wording before it goes live.

## Update v0.7: tinted tiles, full screen, a clear pathway, a to-do list (19 Nov 2026, decisions 160 to 164)

- **Heading band (decision 164).** A page's heading (`.page-head`, and the Executive masthead)
  sits on `--color-tint-green` with a `--color-accent-line` border and `--radius-md` corners. A
  date beside a heading always shows its label: a bare date reads as today's.

- **Tinted tiles (decision 160).** Executive tiles sit on a soft tint of their colour
  (`--color-tint-green`, `-red`, `-blue`, `-amber`), with a border of the same colour and the icon in
  a white circle. The tints are lighter than the `--color-rag-*-bg` colours, so a pill or icon on a
  tinted card still stands out. Use them for a whole card, never behind body text longer than a
  sentence or two.
- **Full screen (decision 161).** The menu is hidden at every sign-in. While it is hidden, the
  button that shows it glows in slow pulses (`menu-glow` in `TopBar.astro`); with reduced motion it
  has a steady green ring. With the sign-in chips below, these are the only looping motions: do not
  add another.
- **Jostling reform areas (decision 167).** On the sign-in brand panel the three reform areas trade
  places every 3 s (`src/scripts/jostle.ts`, loaded by `AuthBrand.astro` only). Only the CSS
  `order` changes, and the list holds its height (a swap that would add a row is skipped), so the
  form below never moves. It pauses under the pointer, stops once the person starts on the form,
  and never runs with reduced motion.
- **Stages not marked done (decision 162).** On the stage path, a stage on the way still recorded
  as not started is an amber segment with a dashed ring and the words **Not marked done**; on the
  Executive track, an amber striped segment. Never draw it as done.
- **To-do lists (decision 163).** Where a page asks someone to act, as **Needs attention** on Data
  quality does, list numbered items, most pressing first. Each item has a bold sentence saying what
  is wrong, a muted line saying why and what to do, then one primary button and at most two text
  links. Tint the item by how pressing it is (red, amber, blue) with a 4 px left border. (Replaced by v0.13 on Data quality.)

## Update v0.6: Executive as the main management view (18 Nov 2026, decisions 145 and 146)

The tiles and panels of v0.4 stay. What was added follows these rules.

- **Order of the page.** Title, filters, tiles, Reform progress, Milestone delivery beside Requires
  management attention, Milestones overdue and next due, Key management actions beside the update
  quality score, the Programme Director's list. It answers, in that order: where are we, what is
  off track, what needs a decision.
- **Filters first.** The filter bar sits directly under the title, because it changes everything
  below it. It is a plain form. On a phone the boxes go two to a row, the name over the box. A
  box never grows with a long choice: it has a largest width, and the list still opens in full.
  When a filter is on, one muted line under the bar says what is not filtered.
- **A tile is a link.** The figure is the link and covers the whole tile (a stretched link), so
  the tile is still read as one labelled figure: the link is named by the tile's label and its
  figure. The tile's border turns to the soft accent line under the pointer; the focus ring goes
  round the whole tile. Tiles link to places on the same page, so the filters are kept. Keep to
  seven tiles or fewer. A tile may carry up to three short muted lines under its figure (the
  reform counts); no more.
- **Workstream rows.** Under a reform row, behind a hairline: 13 px muted text, the name in the
  heading colour, a bar 8 px high on the track colour, the percentage in the text colour and the
  count. They line up with the reform row's columns. No bar, and no 0%, where there is nothing to
  count: say so in words.
- **Short lists.** Every list on this page shows five rows and then one link to where the rest
  are. Use the small table (`.xp-mini`). A table with groups (milestones overdue, then next due)
  names each group with a tinted band across the table, in the group's own colour (red for
  overdue, blue for due), as the attention lists do. A group with nothing in it says so in a
  sentence.
- **Figure columns keep their width.** In the delivery table the four figure columns are 5 rem
  wide, their heads may wrap and carry the icon above the word, and the reform's name wraps in
  what is left. A long name must never push a figure out of its panel. On a phone the wide tables
  keep their shape and scroll sideways inside their own panel; the page itself never scrolls
  sideways.
- **Shown only while there is something to show.** The programme-wide panel and row appear only
  while a programme-wide milestone exists (as the Programme Director's list appears only while an
  item is open). Do not print a row of zeros for something that is not there.
- **Reform icons** (decision 146). A coin for RA1 Agricultural Finance, an umbrella for RA2
  Agricultural Insurance, a sprout for RA3 Agricultural Value Chain Professionalisation; the globe
  for programme-wide. Each keeps its reform's hue (decision 115). Icons are drawn by hand as one
  path on a 24 px grid with a 1.75 px rounded stroke (`src/components/Icon.astro`).
- **Owner filters go by institution** (decision 146). A filter a reader sees offers institutions
  and **Not set**, never a list of people.

## Update v0.5: reform instruments and institutional owners (18 Nov 2026, decisions 142 to 144)

- **The owner is the institution.** Wherever an item's owner is shown to readers, the institution
  comes first. On an item's page it is the first fact, in the heading colour at 20 px, under the
  label "Institutional owner"; an inherited one says where it comes from ("From its workstream")
  in small muted text. The named person follows as "Person who updates this". In tables the
  institution is the cell's main text and the person sits under it in 12 px muted text. Never
  show a person's name where an institution is recorded and room allows only one.
- **Nothing recorded is said plainly.** "Type not set", "Institution not set", "None planned",
  "No instrument is recorded for this workstream yet." in muted text. Never a dash, a guess or
  an empty cell.
- **Reform instruments section** (`InstrumentTable`). On Pathway, under each reform's stages: one
  table, a body per workstream. The workstream is a tinted band (`--color-surface-hover`) with its
  name as a link and its institution beside it. Under it, one row per instrument: the name (a
  link to the instrument's page) with its kind under it; the institution; the stage track with
  the stage reached in words; milestones complete ("1 of 3"); the next milestone (a link) with
  its date. A key under the table names the four marks. On a phone each row stacks, and each
  value carries its column's name, because the header row is not shown.
- **Instrument stage track** (`InstrumentTrack`). Seven marks in seven equal slots, so the tracks
  of one row line up under the next. The four states differ in shape, not only colour: a filled
  disc (done), a ring with a dot, slightly larger (under way), a hollow ring (planned), a short
  dash (no milestone at that stage). Done and under way use `--color-accent`; planned and the dash
  use `--color-text-muted`. The marks are one image with a text alternative that names every
  stage with a milestone ("Reform agreed: Done. Technical design: Under way. Other stages: no
  milestone"), and the headline stage is always written beside them ("Technical design, under way
  (3 of 7)", "Reform agreed, complete (2 of 7)" or "Not started"). On the instrument's own page the
  track is a numbered list of the seven stages, four to a line (one to a line on a phone), each
  with its mark and its state in words. The track is drawn from the database's result; a
  component never works a stage out.
- **Drill down, do not crowd** (decision 144). With all reforms on one page, each reform shows a
  short table (the first five rows, what is open and most overdue first, no row menu) and a link
  "See all n items" to the reform's own view. Rows that are not shown are not sent. Use the same
  pattern before any view lists every record of every reform.
- **Rows that repeat carry no per-component attributes.** `InstrumentTable`, `InstrumentTrack` and
  `PathwayStepper` use global styles under their own class (`.ins`, `.it-marks`, `.it-list`,
  `.stepper`), as `MyItemRow` does, so a page of rows stays inside the 150 KB budget.

## Update v0.4: white page, dark theme, Executive panels (17 Nov 2026, decisions 129 and 130)

- **Page colour.** Pure white (`--color-canvas` #ffffff). It replaces the warm off-white below.
- **Two themes.** The site follows the device's own setting until someone chooses (decision 134).
  A sun or moon button beside EN and FR switches to dark and back; the choice is kept on the
  device and wins over the device's setting. `src/styles/tokens-dark.css` gives the same tokens
  dark values, on screens only, for a saved choice of dark (`<html data-theme="dark">`) and for a
  dark device with no saved choice (no `data-theme`). Printing is always light.
- **Rules for both themes.**
  - Never name a colour in a page or component. Use a token. A test fails if a page sets a white
    or off-white background itself.
  - Titles and item names use `--color-heading`. `--color-forest` is a surface for white text
    (the avatar, the sign-in panel, toasts); do not use it for text.
  - Text on `--color-primary`, `--color-danger`, `--color-warning` and `--color-forest` is white
    in both themes. Links, icons and focus rings use `--color-accent` or `--color-link`, which
    turn light in dark.
  - Empty parts of bars and rings use `--color-track`; hover tints `--color-tint`; the page you
    are on `--color-tint-strong`; bars that content scrolls under `--color-glass`; soft coloured
    outlines `--color-accent-line` and `--color-rag-*-line`.
  - An SVG attribute cannot read a token. Give the shape a class and set `stroke` or `fill` in CSS
    (as `Ring` does with `track="theme"`).
  - Every pair of text and background is tested at 4.5:1 in both themes
    (`tests/unit/contrast.test.ts`). Add new pairs there.
  - Emails and review packs do not follow the switch: they use the green of the user guides
    (decision 171, below). The public export stays light.
- **Executive view.** Tiles and panels, as an exception to "no cards on views" for this page only
  (decision 130): white tiles with a tinted icon disc and a light figure; panels with a soft green
  head that folds them; tinted column heads in the delivery table; tinted bands naming each
  attention list. Other views keep the ruled sections of v0.3.
- **Programme Director's list** (decision 136). A panel like the others, shown only while an item
  is open: one line saying what the list is, then a table of ID, item, reform, owner and days
  late (in the red rating colour). Five rows, then "Show more". On a phone each row stacks: the
  item on top, the other facts on one small line.
  The owner is the institution (decision 143); where there is none, the named person; where there
  is neither, the recorded owner sits under "No owner" in small muted text (decision 137).

## Direction v0.3: Nordic (6 Nov 2026, decision 115)

The agreed reference is Akwasi's Executive mock-up of 6 Nov 2026 (reform columns, milestone
timeline, quality chart). It supersedes the card, gradient and ring choices below where they
conflict, and replaces the "action-first" update of 5 Nov.

- **Surface.** One warm off-white page (`--color-canvas` #f8f7f3). No cards and no shadows on
  views: sections are separated by hairline rules (`--color-border-strong` #d4d4ce), vertical
  between columns, horizontal between bands.
- **Type.** Regular weight throughout; hierarchy from size and space. Page title about 36 px in
  forest green, section titles about 26 px, figures about 30 px in a light weight, labels 13 px
  muted. Links are green and underlined; item names in lists are green and underline on hover.
- **Space.** Generous: 32 px between bands and inside columns (`--space-8`), 20 px within a
  column (`--space-5`).
- **Colour.** Green for brand and links, red only for what is late (the overdue line and the
  rating pill). Each reform keeps its own icon hue on a soft disc: orange RA1, teal RA2, green
  RA3 (`--color-ra*-icon`, 3:1 on the disc, tested).
- **Stage track.** Seven rounded segments (one per stage, decision 184): done teal, under way light green, to come warm grey,
  with the stages under way named underneath.
- **Charts.** Hand-drawn SVG, dashed hairline gridlines, large axis labels, the numbers in a
  hidden table for screen readers.
- **Show only what needs attention.** A rating pill appears on a milestone only when it is not
  green; the Programme Director's list appears only while an item is on it.

Applied to every page on 6 Nov 2026 (decision 116):

- **Cards are ruled sections.** `.card`, stat figures (`StatCard`, `.figures`), `.table-wrap`,
  the data quality tiles and the update card sit on the page with a hairline above (and below,
  for tables); no white box, no shadow. `--shadow-card` is now `none`; only floating things
  (menus, the side panel, the phone tab bar, toasts) keep `--shadow-float`.
- **Flat colour.** Buttons, pills and forest surfaces are flat. The `--gradient-primary`,
  `--gradient-forest`, `--gradient-danger` and `--gradient-*-soft` tokens keep their names with
  both stops the same, so the contrast tests still read them. Chart gradients are unchanged.
- **Type.** Page titles (h1) regular weight in forest green, about 36 px; section titles (h2)
  22 px forest; figures 30 px in a light weight.
- **Shell, restyled quietly.** Sidebar and top bar keep their layout. Hairline edges, a faint
  green tint (not a white raised box) for the page you are on, outlined icon buttons and search.
- **Tabs and controls.** Underlined tabs everywhere (MERL's folder tabs included); segmented
  controls are outlined; the selected option is forest.

Version 0.2, 4 Nov 2026. Supersedes v0.1 (3 Nov 2026, Ramp-inspired).

Direction from Akwasi: keep the Ramp-style workflow (sidebar, search, summary numbers, a table, a side panel), but give it the feel of a health app's summary screens (soft canvas, big rounded cards, bold numbers in rings) with an underlying theme of green growth (deep forest green, emerald, leaf shapes). Show information as charts and visuals wherever that reads better than a list. Use gradients, not flat colours.

The concept that was approved is `docs/design/concept-v0.2.html`, with screenshots beside it. It uses sample figures for illustration only.

## 0. What we take, and what we do not

Take the references' **principles**, not their **brands**.

Do:
- A soft canvas with large white rounded cards and a light shadow.
- One forest-green hero card at the top of a page, with the page's main number in a ring and a short sentence that says what to do next.
- Big bold numbers, then a breakdown with a coloured dot and a count for each part ("4/6").
- A coloured chip for each reform area, the same everywhere.
- Charts instead of lists where a picture answers the question faster: rings, bars on a timeline, split bars, stage tracks, area charts.
- Every colour as a two-stop gradient, light to deep.
- The Ramp-style workflow from v0.1: sidebar, search, primary action, a table you can filter, a side panel that keeps your place.

Do not:
- Use any product's name, logo, icons, illustrations or screens.
- Put text in a gradient, or put text on the bright chart gradients.
- Show a chart without its numbers next to it.

Reason: this is an FCDO-funded government programme tool. It must look like GGP's own product.

## 1. Tokens (src/styles/tokens.css)

Existing variable names are kept; their values changed in v0.2.

Neutrals:

| Token | Value | Use |
|---|---|---|
| --color-bg | #ffffff | Inputs, plain surfaces |
| --color-canvas | #f2f4f0 | App background |
| --color-surface | #ffffff | Cards, tables, side panel |
| --color-surface-hover | #f1f4ef | Row hover |
| --color-border | #e4e8e2 | Lines inside cards and tables |
| --color-border-strong | #cfd6cf | Inputs |
| --color-text | #121815 | Main text |
| --color-text-muted | #5e6862 | Labels, secondary text |
| --color-text-faint | #8a938d | Placeholders only (below 4.5:1) |

Brand and action:

| Token | Value | Use |
|---|---|---|
| --color-forest | #0e3b30 | Hero cards, sign-in |
| --color-forest-text | #bfe8d6 | Secondary text on forest |
| --color-primary | #006b4d | Primary buttons (solid fallback of the gradient) |
| --color-accent | #006b4d | Selected nav icon, links, focus |
| --color-accent-soft | #e3f5ee | Selected row, active filter |

RAG and status colours keep their meaning and their text label (pills: tinted background, darker text).

Gradients (each runs light to deep at 135 degrees):

| Token | Light → deep | Use |
|---|---|---|
| --gradient-forest | #17604d → #082a22 | Hero cards, sign-in |
| --gradient-primary | #067f5c → #00553d | Primary buttons |
| --gradient-danger | #d03c29 → #a8281a | Count badges, danger buttons |
| --gradient-emerald | #4fe0ad → #008a63 | Brand, passed, done stages |
| --gradient-leaf | #c2ec74 → #4fb548 | On track, green |
| --gradient-sun | #ffd66e → #f0971c | Stale, amber |
| --gradient-coral | #ff9b7a → #e0453a | Overdue, red |
| --gradient-sky | #8db8ff → #3a68dc | Waiting, blue |
| --gradient-elapsed | #e1e7e2 → #c9d3cc | The used part of a timeline |
| --gradient-*-soft | pale tints | Pills, reform chips, selected rows |

Chart strokes use the same pairs (src/lib/charts.ts `PALETTE`), drawn by the server as SVG gradients.

Reform areas (fixed, everywhere):

| Reform | Colour | Soft chip | Icon |
|---|---|---|---|
| RA1 Land governance | #a84d1b | #fdf3ec → #f8dcc9 | land |
| RA2 Agricultural finance | #3a68d0 | #f1f6fe → #d8e5fb | coin |
| RA3 Value chains | #1f7d52 | #eefaf3 → #d2efdf | sprout |
| Programme-wide | #5b636e | #f3f4f5 → #e4e7ea | globe |

Type:
- System fonts, nothing to download: `-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`.
- Scale: 12 / 13 / 14 / 16 / 20 / 28 / 40 px. Weights 400, 500, 600, and 800 for hero numbers only.
- `font-variant-numeric: tabular-nums` wherever digits line up.

Shape and space:
- Radius: 10 px (inputs, buttons), 20 px (cards, hero, side panel), round (pills, chips, rings).
- Shadow: one soft card shadow (`--shadow-card`); a stronger one for floating layers (`--shadow-float`).
- Spacing scale unchanged: 4, 8, 12, 16, 24, 32, 48 px. Table rows at least 40 px (44 px on touch screens).

Dark theme: added on 17 Nov 2026 (decision 129); see the v0.4 update at the top. Light stays the default and prints cleanly.

## 2. Layout

- **Left sidebar** (232 px, on the canvas): sprout mark and GGP Pillar 1, then Work, Views and Admin (as v0.1). The current page sits on a white rounded card with an emerald icon. Icons only on medium screens.
- **Top bar** (decision 78): search (Ctrl/Cmd + K) on a white rounded field; EN | FR; Notices as a bell with a count; "+" New, listing what your role can start, each with an icon and one line; "?" Help, with how an update is approved and the shortcuts; your initials, for My account, My data quality and Sign out; then the page's primary action as a green gradient button. Menus are `<details>`: they work without JavaScript, and the shared script closes them on Esc or a click elsewhere.
- A compact sidebar icon sits at the top left of every signed-in page. On desktop it toggles the left navigation and remembers the last choice in that browser; on phones it opens the navigation drawer.
- **Counts** show as pills: red beside Approvals in the sidebar, grey beside tab names ("Owned by me 5").
- **Getting started** (decision 80): a small card at the top of the sidebar for people who send updates, until their first update, first evidence and (approvers) first review.
- **Icons**: one per kind of thing, everywhere, on a soft round chip: milestone flag, deliverable box, activity checklist, workstream layers, risk triangle, decision scales, evidence paperclip, indicator chart, review calendar, confirmation tick, returned arrow.
- **Phones**: a floating tab bar at the bottom with My items, Approvals (people who approve, with the count), Views and Menu. Menu opens the full sidebar. It needs no JavaScript.
- **Content width**: the page fills the screen beside the menu, or the whole screen when the menu is hidden; there is no overall cap. Tables and panels use the full width. Reading pages cap their text at 720 px and centre that column on a wide screen.

## 3. Page pattern

1. **Title row**: page name, one line on what it is for, "Data as of …" in muted text.
2. **Hero card** (forest gradient): the page's main number in a ring, a sentence saying what to do next, and the ring's breakdown with dots and counts.
3. **Stat row**: small white cards that filter the table below.
4. **Table** in one white rounded card: each row starts with the reform chip, then the name; dates are shown with a due bar; status and rating as pills.
5. **Side panel** (480 px, from the right, Esc closes), as v0.1.

**Focus pattern** (decision 84): one task on its own page with a close button (and Esc) back to where you came from; the form folds into sections; a chip per field shows what the checks say as you type.

**Panel pattern**: title with an Actions menu beside the close button; a coloured warning line when the item needs something; the key number large (the due date with its bar); facts; the main actions as buttons; Overview and Activity tabs where Activity is allowed.

**Inbox pattern** (Approvals, decision 79): a list on the left grouped by person; the open item in the middle with its title, a meta line, a box saying what the checks found (green passed, amber points to look at, red problems; never a recommendation, decision 83), and the changes as rows (old value struck through, new value bold); files on the right, previewed on request; and a fixed bar at the bottom: Previous (K) and Next (J) on the left, Return for changes (opens the required note) and Approve (Ctrl + Enter) on the right. On phones the list and the detail stack and the bar sits above the tab bar.

## 4. Charts

All charts are server-rendered SVG with gradient strokes, no chart library and no script. Each chart has a text alternative (`role="img"` with a label, or the numbers beside it) and never relies on colour alone.

| Component | Shows | Where |
|---|---|---|
| Ring | Parts of a whole (items by state) with the main number in the middle | My items hero; later Executive, data quality |
| DueBar | Days overdue (coral) or days left (emerald) on a 90-day scale, with the exact text below | My items rows, update card |
| ReformChip | The reform's icon on its soft gradient, with its code and name | Rows, cards, update card |
| Gauge (Ring with one score) | One score out of 100 filling clockwise, round ends inside its share, a full ring at 100 | Executive trend, Portfolio readiness, data quality |
| SplitBar | Parts of a whole in one rounded bar, widths in 5% steps adding to 100, a part that is not zero always visible; legend with counts | Executive ratings, Governance actions |
| AuthBrand | The sign-in pages' brand panel: forest gradient, Green Growth Programme and the DRC, Pillar 1, a two-line headline, the three reform areas as chips, faint contour lines drawn inline. Left 55% of the screen; a band above the form on a phone | Sign-in, Check your email, Finish signing in, authenticator (decision 90) |
| LinkTabs | Tabs that are links (`?tab=`): one section of a page at a time, a count pill on each, the row scrolls inside itself on a phone | Risks, Governance, MERL, data quality (decision 90) |
| StatCard (dot) | A stat tile with a small level dot before its label (red, amber, green) | Risks (decision 90) |
| EmptyState (title, icon) | An icon, a short title and one sentence instead of a bare "None" | Risks and the redesigned views (decision 90) |
| StageTrack | The 8 pathway stages: done (emerald), current (leaf, ringed), to come | Executive, Portfolio, Pathway on a phone |
| Link tile (Executive) | One headline figure that is a link to its records on the page; up to three short lines under it | Executive (decision 145) |
| Workstream row (Executive) | A workstream's share of milestones completed: name, institution, thin bar, percentage, count | Executive, under a reform with more than one workstream |
| PathwayBoard | Every reform against the 7 stages: one dot per stage on a thin line, green as far as reached; filled done, ringed in progress (red ring blocked), hollow to come, amber sign for escalation. A real table; each dot is a link to the stage panel named in words | Pathway (decision 89) |
| PathwayStepper | One reform's stages as a stage path: arrow-shaped segments side by side, green with a tick when complete, dark green under way, red when blocked, grey when not started (decision 191; one that cannot start yet says so to screen readers). Focus shows as a bar inside the segment, because the shape clips an outline. Each segment links to the stage panel. Stacks into a list on a phone | Pathway (decisions 89 and 191) |
| Celebration | A toast with a short burst of confetti on a canvas, after an approval that completes a milestone or moves a reform on (decision 192). The message is server-rendered; no confetti when the device asks for reduced motion | Approvals |
| DeliveryTable | Activities and milestones: ID, item, owner (the institution, with the named person under it), due with days late in red text, rating pill. Overdue first, first five then "Show more" (details). Two-line rows on a phone. No due bars. `actions={false}` leaves the row menu out, for the short table under each reform when all reforms are shown | Pathway (decisions 89, 143 and 144) |
| InstrumentTable | A reform's instruments by workstream: name and kind, institution, stage track, milestones complete, next milestone. Stacks on a phone | Pathway (decisions 142 and 143) |
| InstrumentTrack | One instrument's seven stages: done, under way, planned or no milestone, by shape and in words; compact (seven marks and the stage reached) or detailed (a numbered list) | Pathway, the instrument's page (decision 142) |
| AreaChart (QualityTrend, Sparkline) | A trend: gradient line, fading fill, pass mark, latest value named; a hidden table for screen readers | Executive, MERL, data quality |
| BarList | Ranked bars against the largest, name and number in text | Portfolio distribution, Risks bottlenecks, failing rules |
| Show the numbers | The exact table under a chart, folded, opened on request | Risks bottlenecks, MERL breakdowns, admin data quality |
| Gantt | One reform's workstreams, deliverables, activities and milestones over time: rounded bars, diamonds, today's line and pill, weeks, months or quarters. Editors drag or type new dates, shown as a dashed outline, and review what the change affects before sending it for approval (decision 206) | Gantt chart (decisions 204 and 206) |
| LinkGraph | How the records link: a dot for each record (diamond for a milestone, square for an indicator, hollow for evidence that is not validated, waiting or rejected), a line for each link, dashed for a dependency. Every dot is a link that opens the record's panel; the Gaps view rings records with something missing. At most 80 dots; the table under it lists every record | Connections (decision 213) |

Ring drawing: each part is one closed outline (its arc and round ends), shaded from light to deep along its whole length. Round ends stay inside the part's own share, so every gap between parts is the same and nothing overlaps. A part too small to see is shown as a round dot one ring-width long, taking the space from the larger parts; the exact numbers are printed beside the ring.

DueBar scale: a full bar is 90 days or more. Overdue items fill coral by days overdue; upcoming items fill emerald by days left. Items with no due date have no bar.

## 5. Behaviour

As v0.1: instant feedback, Ctrl/Cmd + K and / for search, Esc closes, numbers and dates in the reader's language, 150 ms ease-out motion for the panel and menus only, and `prefers-reduced-motion` respected.

### Tabs (decision 118)

Page tab rows (`.tabs`, and `LinkTabs`) look like tabs: soft green tabs with rounded tops; the open one is white, outlined in green on its top and sides and joined to the content below; counts sit in a pill. Tabs inside a side panel (`.panel-tabs`) keep the quiet underline.

### Folding sections (decision 120)

`Fold` (src/components/Fold.astro) is a section the viewer can fold away: a heading bar with a chevron and, optionally, a short line that stays visible when closed ("18 open", "2 outcomes · 1 risk"). Everything starts open; each viewer's choice is remembered per page. Put `FoldAll` (Expand all / Collapse all) above a page's folding sections. Keep anything that must always be seen, such as a Sample label or a headline figure, in the bar, not the body.


**Attention badge (decision 170).** A folded section, or a closed folder on Pathway, that holds things the reader should act on shows a red pill with their number by its chevron, as on a phone's app icon: white figures on `--color-danger`, at least 1.375rem round, "99+" above 99, with a 2px ring in the surface colour. It shows only while folded; open, what it counts is in view. Screen readers hear "3 need your attention". With motion on, it pops in with a slight overshoot. Use `attention={n}` on `Fold`, or `AttentionBadge` in any other `<summary>`. What each section counts:

| Section | Counts |
|---|---|
| Executive: Reform progress, Milestone delivery | Overdue milestones |
| Executive: Requires management attention | Open high risks and pending decisions |
| Executive: Milestones overdue and next due | Overdue milestones |
| Executive: Key management actions | Open actions |
| Executive: Programme-wide milestones | Overdue ones |
| Executive: Programme Director's list | Items on it |
| Governance: Decisions, Follow-up actions | Follow-ups and actions past their due date |
| Governance: Adaptations | Adaptations waiting for a decision |
| Risks: Register | Risks past their review date |
| Risks: Bottlenecks | Blocked and overdue items |
| Pathway: Reform stages | Blocked stages |
| Pathway: Workstreams, deliverables, activities and milestones, and each workstream and instrument folder | Overdue items |
### Record forms (decision 123)

The forms for a risk and a decision (`src/pages/records/[entity]/[id].astro`) follow the update card: a focused page without the menu, sections as fieldsets with their legend as the heading, a red star on required fields, hints under each field from the same checks, and **Send for approval** with **Cancel**. The page's main button sits at the top right of the page head (`.page-head.with-action` with `.btn.head-action`). Pairs of scores sit two to a row: before mitigation, then after.

### Motion (decision 117)

Subtle motion makes the dashboard feel responsive. It lives in `src/styles/motion.css` and `src/scripts/motion.ts`.

| What moves | How | When |
|---|---|---|
| Page changes | The main area cross-fades in 180 ms; sidebar and top bar stay still (cross-document view transitions; other browsers just load) | Every page change |
| Content | Top-level blocks, Executive cards, summary figures and the first 12 table rows fade in and rise 6 px, one after another (320 ms) | Arriving from another page |
| Headline numbers | Count up from 0 to the real value in 600 ms (Executive overdue and counts, summary figures) | Arriving from another page |
| Bars | Stage segments, bar lists, due bars, MERL progress and graduated bands grow from the left (600 ms) | Arriving from another page |
| Current stage | The current Pathway step pulses twice, then stops | Arriving from another page |
| Menu button (decision 161) | Glows in slow pulses (2.4 s) while the menu is hidden; a steady ring with reduced motion | While the menu is hidden on a computer screen |
| Sign-in reform areas (decision 167) | Two chips nudge each other, then trade places, lifting as they pass (950 ms); a chip pushed along slides to its new place | Every 3 s on the sign-in pages, until the person starts on the form; paused under the pointer |
| Hover and press | Rows tint; arrow icons in links nudge 3 px; buttons press in to 98% | Always |
| The word "pathway" (decision 131) | It takes the accent colour and a soft green glow that flares once (700 ms) and settles; "parcours" in French. The shared script marks each word; form controls and drawings are left alone | Hover; keyboard focus on a link or button |
| Numbers (decision 135) | A figure glows under the pointer, in its own colour if it has one (a red overdue count glows red), otherwise in the brand green; it flares once (700 ms) and settles. Summary figures on every page and every figure on Executive; pointing at a tile lights its figure. CSS only | Hover |
| Graduated bars (MERL sliders) | Band, dots and gap sweep out from the 0 mark to their value, row by row (700 ms) | Arriving on a page or tab |
| Page tabs (decision 118) | A closed tab lifts 2 px on hover; the open tab slides to the new one on a tab change; its green outline settles around it on arrival | Hover; tab change; arrival |
| Side menu (decision 122) | As the pointer or keyboard moves through the options, each one's tint pops in with a slight overshoot (320 ms), its icon lifts 2 px and grows to 112%, and its name nudges 2 px along; a press dips the tint to 96%. The page you arrive on pops its tint in. CSS only | Hover and focus; press; arrival |
| Connections drawing (decision 213) | The whole drawing follows the pointer, up to the width of its own margin, easing 8% of the way each frame and stopping when it arrives; it holds still while a dot is lit. A dot and its links light under the pointer or the keyboard while the rest fades to 18% (150 ms). Dots fade in on arrival, then the lines 200 ms later | Pointer over the drawing with a mouse; hover and focus; arriving from another page |

Rules:

- Only opacity and transform move, so the layout never shifts. Nothing loops forever, except the menu button's glow while the menu is hidden (decision 161), which uses a box shadow, and the sign-in reform areas (decision 167), which stop once the person starts on the form. Both stop with reduced motion.
- The real value is always in the page. The count-up only animates the text (whole numbers 1 to 9999), does nothing if the script runs late, and holds each number's width while it counts. It shares the one small script, which must stay under the size at which it is embedded in the page (about 4 KB), so the Slow 3G test sees no script download.
- Entrance animations play only when a person arrives from another page or another tab (`?tab=`). The server sets `<html data-motion="enter">` by comparing the referring path and tab. A filter, a side panel or a form result reloads the same page, and nothing replays.
- `prefers-reduced-motion: reduce` turns all of it off, including page transitions. The browser tests run with reduced motion; `tests/e2e/motion.spec.ts` runs with motion on.
- Add new motion here and in `motion.css`, not in components. Two scripts are kept apart so the shared script stays inline: the sign-in chips' (decision 167) and the Connections drawing's (decision 213, `src/scripts/link-graph.ts`). The Connections script is small enough to be embedded too, so that page has two inline scripts and still downloads none; its test allows two and holds the page script under 2 KB.
- The Connections drawing moves by one transform on one group. It moves only while the pointer moves, so it does not loop; it does nothing with reduced motion or without a mouse.

## 6. Constraints that stay in force

- Low bandwidth (CLAUDE.md): server-rendered pages; hand-written SVG; no images, fonts or scripts from other sites; each view under 150 KB on Slow 3G.
- Accessibility: text at least 4.5:1 against **both ends** of any gradient behind it; icons and chart parts that carry meaning have their text beside them; visible focus ring; full keyboard use. `tests/unit/contrast.test.ts` checks every pair.
- English and French on every page; French is often 20 to 30% longer, so nothing has a fixed width.

## 7. Rollout

1. First group: tokens, the shell and phone tab bar, Ring, DueBar and ReformChip, then My items, sign-in, the update card and bulk upload. All other pages take the new tokens straight away but keep their layout.
2. Second group, after review: Executive, Portfolio, Pathway, Risks, MERL, Governance and the data quality pages, with Gauge, SplitBar, StageTrack and AreaChart.

## 8. Acceptance check

Show Mike My items and the Executive view on a laptop and on a phone over throttled 3G. Both should feel calm, load fast and make the next action obvious.
