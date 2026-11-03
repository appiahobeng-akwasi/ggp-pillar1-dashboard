# Design system: Ramp-inspired, GGP-owned

Version 0.1, 3 Nov 2026. Direction from Akwasi: the interface should feel like Ramp (the finance and expense dashboard): calm, fast, dense where it matters, and easy to scan.

## 0. What "like Ramp" means here, and what it does not

Take Ramp's **principles**, not its **brand**.

Do:
- Quiet neutral surfaces, black or near-black primary actions, one accent colour used sparingly.
- Dense, readable tables as the main working surface.
- A short row of summary numbers at the top of each view, then the detail.
- Click a row, a side panel opens; you never lose your place.
- Fast search (Cmd/Ctrl + K) and keyboard shortcuts.
- Thin 1 px borders instead of shadows; small corner radius; generous white space around groups, tight spacing inside tables.

Do not:
- Use Ramp's name, logo, wordmark, mascot, custom fonts, illustrations or its signature yellow-green accent.
- Copy Ramp screens pixel for pixel.

Reason: this is an FCDO-funded government programme tool. It must look like GGP's own product, and it must not look like a fintech brand.

## 1. Tokens (replace the values in src/styles/tokens.css; keep the variable names that already exist and add the new ones)

Light theme (default):

| Token | Value | Use |
|---|---|---|
| --color-bg | #ffffff | Page |
| --color-canvas | #f7f7f6 | App background behind cards and the sidebar |
| --color-surface | #ffffff | Cards, tables, side panel |
| --color-surface-hover | #f3f4f2 | Table row hover |
| --color-border | #e5e6e3 | 1 px borders, table lines |
| --color-border-strong | #cfd1cc | Inputs, focused card |
| --color-text | #141614 | Main text |
| --color-text-muted | #5f645f | Labels, secondary text |
| --color-text-faint | #8a8f89 | Placeholders, table headers |
| --color-primary | #141614 | Primary buttons (black, white text) |
| --color-primary-contrast | #ffffff | |
| --color-accent | #0f5c4a | GGP green: selected nav item, links, focus, small highlights only |
| --color-accent-soft | #e7f1ed | Selected row, active filter chip |
| --color-link | #0f5c4a | |
| --color-focus | #0f5c4a | 2 px focus ring |

RAG and status colours stay as they are (semantic, separate from the accent), but pills become softer: tinted background, darker text, no border, always with a text label.

Type:
- Keep system fonts (zero download, which matters on Kinshasa mobile data): `-apple-system, system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`. On Mac and iPhone this renders as San Francisco, which already gives the clean Ramp feel.
- Optional later: self-host Inter (variable, Latin + Latin Extended subset for French accents, woff2, about 100 KB, font-display: swap). Only if Mike's team wants a more uniform look across Android and Windows. Never load from Google Fonts or another CDN.
- Scale: 12 / 13 / 14 (base for tables and forms) / 16 / 20 / 28 px. Weights 400, 500, 600 only.
- Numbers: `font-variant-numeric: tabular-nums` everywhere digits line up (tables, stat cards, dates).
- Table headers: 12 px, weight 500, --color-text-faint, sentence case (not uppercase).

Shape and space:
- Radius: 6 px (inputs, buttons, pills), 10 px (cards, side panel). No pill-shaped buttons.
- Shadow: none on cards. One soft shadow only for floating layers (menus, side panel, command palette).
- Spacing scale: 4, 8, 12, 16, 24, 32, 48 px. Table rows 40 px high (44 px on touch screens).

Dark theme: not in Phase 1. Note it in the Phase 2 roadmap.

## 2. Layout

- **Left sidebar** (232 px, --color-canvas background, no border-heavy chrome): GGP Pillar 1 name at top in plain text, then navigation grouped as:
  - Work: My items, Approvals (with count), Uploads
  - Views: Executive, Portfolio, Pathway, Risks, MERL, Governance
  - Admin (admins only): Data quality, People and access, Settings
  - Bottom: language switch (EN | FR), account.
  Collapsible to icons on medium screens. On phones it becomes a top bar with a menu button; My items and Approvals stay one tap away.
- **Top bar** in the main area: page title on the left; search (Cmd/Ctrl + K) and the primary action on the right ("New update", "Upload", "Approve" depending on the page).
- **Content width**: tables use the full width; reading pages (docs, item detail) cap at 720 px.

## 3. Page pattern (every view)

1. **Title row**: page name, one-line description, "Data as of 3 Nov 2026, 14:05 · 6 items stale" in muted text.
2. **Stat row**: 3 to 5 small cards. Each: label (13 px muted), big number (28 px, tabular), one line of context ("4 more than last month", "2 over 14 days"). Click a card to filter the table below.
3. **Filter bar**: chips for Reform, Owner, Status, RAG, Due date; a text filter; "Clear". Active chips use --color-accent-soft.
4. **Table**: sticky header, 40 px rows, hover tint, right-aligned numbers, status and RAG as pills, owner as initials avatar + name, due date with "3 days overdue" in red text where relevant. Columns can be hidden. Pagination at 50 rows (server-side). Empty state with one sentence and the next action.
5. **Side panel** (480 px, slides in from the right, Esc closes): item detail, the update card, evidence, history (audit trail as a simple timeline), linked risks and decisions. Deep-linkable URL so people can share it.

## 4. Components to build or restyle

Button (primary black, secondary white with border, ghost, danger), Input, Select, Date input, Textarea, Checkbox, Pill (status, RAG, validation), Stat card, Filter chip, Table (with sticky header, sort, row select), Side panel, Command palette (search items by ID or name, jump to views), Toast ("Update submitted. Waiting for approval."), Empty state, Skeleton rows (loading), Avatar (initials), Tabs, Progress bar (thin, 4 px), Stage track (8 pathway stages as connected steps), Risk heatmap (5 x 5 SVG grid), Quality score badge (score out of 100 with pass/fail text).

## 5. Behaviour that makes it feel like Ramp

- Instant feedback: optimistic UI for "Nothing changed" confirmations; skeleton rows instead of spinners.
- Keyboard: Cmd/Ctrl + K search; J / K move through table rows; Enter opens the side panel; Esc closes; "/" focuses the filter.
- Inline editing only inside the update card in the side panel (every change still goes through the gate and approval).
- Numbers are formatted for the reader: 1 234 (FR) / 1,234 (EN); dates 14 nov. 2026 / 14 Nov 2026; relative times ("2 days ago") with the exact time on hover.
- Motion: 150 ms ease-out for the side panel and menus; nothing else animates; respect prefers-reduced-motion.

## 6. Constraints that stay in force

- Low bandwidth budget from CLAUDE.md (first load under 300 KB of JS compressed; server-rendered pages; SVG charts written by hand).
- Accessibility: contrast at least 4.5:1 for text; RAG never shown by colour alone; visible focus ring; full keyboard use.
- EN | FR switch on every page; French strings are often 20 to 30% longer, so no fixed-width buttons or truncated labels without a tooltip.
- No external images, fonts or scripts from third-party CDNs.

## 7. Acceptance check

Show Mike two screens side by side on 13 Nov: My items and the Executive view, on a laptop and on a phone over a throttled 3G connection. Both should feel calm, load fast and make the next action obvious.
