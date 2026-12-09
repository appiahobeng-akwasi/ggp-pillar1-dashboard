# Walkthrough guide (with annotated screenshots)

The user guide people can follow screen by screen: 55 A4 pages, every task with the real screen, numbered callouts and steps. It comes in two editions: English, and French as written in the DRC (decision 165), with the dashboard shown in French. It uses the dashboard's house style in the programme green (decisions 171 and 186): green pages, pale green tables.

| What | Where |
|---|---|
| The guide as a page | `guide.html`, and `guide-fr.html` for the French edition (open either in a browser; they read the pictures in `shots/` and `shots-fr/`) |
| The guide as a PDF | `GGP_Dashboard_User_Guide.pdf` and `GGP_Tableau_de_bord_Guide_utilisateur_FR.pdf`, made by the build below. They are not kept in git: build them, or take the copies sent to the programme |
| The words | `tools/content.ts` (English) and `tools/content-fr.ts` (French), one entry per page, page for page |
| The look | `tools/layout.ts` |
| The screenshots | `shots/` and `shots-fr/`, taken by `tools/capture.ts` and its stages |

The words follow `docs/manuals/user-guide.md`, `quick-guide.md` and `admin-guide.md`. When those change, change `tools/content.ts` too. Both editions include the floating bento layout and top navigation bar, the current Home page, institution suggestions, queued evidence with in-page file preview, on-screen Pathway stage evidence upload, Gantt review workflow and the interactive Connections knowledge graph and Gaps view. The dashboard's French follows the usage of the DRC (decision 165); a Congolese reader has not yet reviewed it.

## The guide in the dashboard, the tour and its video

The dashboard offers both PDFs under **Help**, **User guide**, and at the end of the getting-started tour (decision 174). After building both editions, put them in the app and record the edition date and sizes:

```bash
npx tsx docs/manuals/walkthrough/tools/publish.ts
```

The current edition is dated 9 December 2026 (version 1.6, 55 pages). Its sixteen narrated chapters use the existing HeyGen stock voices at speed 0.85, with fresh native screenshots reflecting the floating bento UI, top horizontal navigation bar, stage evidence upload and interactive Connections knowledge graph. See [Narration](narration.md). The saved local delivery project (`deliverables/tour-and-guide/2026-12-09-refresh/`) includes the exact scripts, original WAV files, returned character alignment, native PNG captures and an offline Python/FFmpeg renderer. Rebuilding this project makes no voice-generation requests.

Do not run `tools/tour.ts` for a release: it is the legacy Mac `say` generator and replaces the accepted narration and captions. For changes to spoken content, update both `tour.*` catalogues and save a new narration and its exact alignment before rendering.

The tour's *Install it* step has no dashboard screen, because installing happens in the browser's own menus. Its picture is made from the guide's install page; make it again whenever that page changes:

```bash
npx tsx docs/manuals/walkthrough/tools/install-picture.ts
```

```bash
GUIDE_LANG=fr npx tsx docs/manuals/walkthrough/tools/install-picture.ts
```

## Change the words only

Edit `tools/content.ts` or `tools/content-fr.ts`, then build. `GUIDE_LANG=fr` before a command works on the French edition:

```bash
npx tsx docs/manuals/walkthrough/tools/build.ts
```

```bash
GUIDE_LANG=fr npx tsx docs/manuals/walkthrough/tools/build.ts
```

When you change one edition, change the other: the two files have the same pages in the same order. In the French text, use the dashboard's own words from `src/i18n/fr.json` and the DRC glossary in docs/08 v0.8.

The build writes `guide.html` and the PDF, prints how much room each page has left, and stops with an error if a page's content does not fit or a picture is missing. If a page is over, shorten the text or make a picture narrower (`w`, a percentage of the page width).

## Take the screenshots again

Do this when screens change. The capture signs in as example accounts, sends real updates and approves them, so it must never run against the shared local database or a hosted one. It needs four things, all on this machine and all thrown away afterwards.

1. **A database of its own.** Create one beside the local one and point `.env` at it. `tools/setup.sh` reads the address from `.env`, refuses anything but `ggp_guide_shots` on this machine, and uses that address only: a `DATABASE_URL` already set in your shell, or an `ENV_FILE`, is ignored.

   ```bash
   docker exec supabase_db_ggp-pillar1-dashboard createdb -U postgres ggp_guide_shots
   ```

   In `.env`: `DATABASE_URL=...:54322/ggp_guide_shots`, `APP_BASE_URL=http://localhost:4391`, `S3_ENDPOINT` and `S3_PUBLIC_ENDPOINT` both `http://127.0.0.1:4392`, `S3_BUCKET=guide-shots`.

2. **A throwaway file store**, supporting S3 multipart uploads and streamed checksums, so evidence and bulk upload has somewhere to keep the file without touching the shared store. It keeps files in memory only.

   ```bash
   node docs/manuals/walkthrough/tools/file-store.mjs
   ```

3. **A pretend sign-in.** The example accounts have no real sign-in, so the app is told who is signed in by a cookie. Apply the patch, build, and start the app with the setting that turns it on. The patch only works when `GUIDE_PRETEND_SIGN_IN=1` is set and the database is on this machine and named exactly `ggp_guide_shots`. **Never commit it and never deploy a build that has it.**

   ```bash
   git apply docs/manuals/walkthrough/tools/pretend-sign-in.patch
   ```

   ```bash
   npm run build
   ```

   ```bash
   GUIDE_PRETEND_SIGN_IN=1 PORT=4391 HOST=127.0.0.1 node --env-file=.env dist/server/entry.mjs
   ```

4. **The capture itself**, from a clean database each time (later stages build on earlier ones). For the French edition put `GUIDE_LANG=fr` before each of the three commands: the example people get French names and French as their language, the dashboard is shown in French, and the screenshots go to `shots-fr/`. The capture finds buttons and fields by their English names and looks up the French text of the same key in the catalogues (`L()` and `K()` in `tools/lib.ts`); it stops if a name is missing or means two things in French.

   ```bash
   sh docs/manuals/walkthrough/tools/setup.sh
   ```

   ```bash
   npx tsx docs/manuals/walkthrough/tools/capture.ts
   ```

   ```bash
   # Archive native PNGs first for the 1080p video project.
   python3 docs/manuals/walkthrough/tools/optimise.py
   ```

   Then build the guide as above.

Afterwards: stop the app and the file store, undo the patch (`git checkout -- src/middleware.ts`), remove `.env`, and drop the database (`docker exec supabase_db_ggp-pillar1-dashboard dropdb -U postgres ggp_guide_shots`).

## What the screens show

- The programme's records as revised on 18 November 2026 (`db/seed/0120`). Their IDs and dates are provisional.
- Example accounts made by `tools/setup.sh`: Demo Administrator, Demo Secretariat, Demo Reform Lead, Demo Contributor, Demo MERL Officer, Demo Viewer, Demo Counterpart, and Demo Focal Point (a person who does not sign in). The setup gives the contributor three RA1 items and one RA2 activity that is not yet due (for the confirmation), and the focal point one, so My items has something to show.
- The updates, the approver's note and the uploaded workbook are typed by the capture for the guide. They are examples, not programme facts, and the guide says so.

## Adding or changing a callout

A callout is a `Mark` in a stage file under `tools/stages/`: a number, the element it sits on, and the corner for the number. The capture draws the marks in the page just for the picture. The legend under the picture is in `tools/content.ts`: its items must be in the same order as the numbers.
