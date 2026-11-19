# Walkthrough guide (with annotated screenshots)

The user guide people can follow screen by screen: 46 A4 pages, every task with the real screen, numbered callouts and steps. It uses the look of the programme's other handbooks (muted green pages, pale sage tables).

| What | Where |
|---|---|
| The guide as a page | `guide.html` (open it in a browser; it reads the pictures in `shots/`) |
| The guide as a PDF | `GGP_Dashboard_User_Guide.pdf`, made by the build below. It is not kept in git: build it, or take the copy sent to the programme |
| The words | `tools/content.ts`, one entry per page |
| The look | `tools/layout.ts` |
| The screenshots | `shots/`, taken by `tools/capture.ts` and its stages |

The words follow `docs/manuals/user-guide.md`, `quick-guide.md` and `admin-guide.md`. When those change, change `tools/content.ts` too. The guide is in English only. The dashboard's French follows the usage of the DRC (decision 165); a Congolese reader has not yet reviewed it.

## Change the words only

Edit `tools/content.ts`, then:

```bash
npx tsx docs/manuals/walkthrough/tools/build.ts
```

The build writes `guide.html` and the PDF, prints how much room each page has left, and stops with an error if a page's content does not fit or a picture is missing. If a page is over, shorten the text or make a picture narrower (`w`, a percentage of the page width).

## Take the screenshots again

Do this when screens change. The capture signs in as example accounts, sends real updates and approves them, so it must never run against the shared local database or a hosted one. It needs four things, all on this machine and all thrown away afterwards.

1. **A database of its own.** Create one beside the local one and point `.env` at it. `tools/setup.sh` reads the address from `.env`, refuses anything but `ggp_guide_shots` on this machine, and uses that address only: a `DATABASE_URL` already set in your shell, or an `ENV_FILE`, is ignored.

   ```bash
   docker exec supabase_db_ggp-pillar1-dashboard createdb -U postgres ggp_guide_shots
   ```

   In `.env`: `DATABASE_URL=...:54322/ggp_guide_shots`, `APP_BASE_URL=http://localhost:4391`, `S3_ENDPOINT` and `S3_PUBLIC_ENDPOINT` both `http://127.0.0.1:4392`, `S3_BUCKET=guide-shots`.

2. **A throwaway file store**, so bulk upload has somewhere to keep the file without touching the shared store. It keeps files in memory only.

   ```bash
   node docs/manuals/walkthrough/tools/file-store.mjs
   ```

3. **A pretend sign-in.** The example accounts have no real sign-in, so the app is told who is signed in by a cookie. Apply the patch, build, and start the app with the setting that turns it on. The patch only works when `GUIDE_PRETEND_SIGN_IN=1` is set and the database is on this machine. **Never commit it and never deploy a build that has it.**

   ```bash
   git apply docs/manuals/walkthrough/tools/pretend-sign-in.patch
   ```

   ```bash
   npm run build
   ```

   ```bash
   GUIDE_PRETEND_SIGN_IN=1 PORT=4391 HOST=127.0.0.1 node --env-file=.env dist/server/entry.mjs
   ```

4. **The capture itself**, from a clean database each time (later stages build on earlier ones).

   ```bash
   sh docs/manuals/walkthrough/tools/setup.sh
   ```

   ```bash
   npx tsx docs/manuals/walkthrough/tools/capture.ts
   ```

   ```bash
   python3 docs/manuals/walkthrough/tools/optimise.py
   ```

   Then build the guide as above.

Afterwards: stop the app and the file store, undo the patch (`git checkout -- src/middleware.ts`), remove `.env`, and drop the database (`docker exec supabase_db_ggp-pillar1-dashboard dropdb -U postgres ggp_guide_shots`).

## What the screens show

- The programme's records as revised on 18 November 2026 (`db/seed/0120`). Their IDs and dates are provisional.
- Example accounts made by `tools/setup.sh`: Demo Administrator, Demo Secretariat, Demo Reform Lead, Demo Contributor, Demo MERL Officer, Demo Viewer, Demo Counterpart, and Demo Focal Point (a person who does not sign in). The setup gives the contributor three RA1 items and the focal point one, so My items has something to show.
- The updates, the approver's note and the uploaded workbook are typed by the capture for the guide. They are examples, not programme facts, and the guide says so.

## Adding or changing a callout

A callout is a `Mark` in a stage file under `tools/stages/`: a number, the element it sits on, and the corner for the number. The capture draws the marks in the page just for the picture. The legend under the picture is in `tools/content.ts`: its items must be in the same order as the numbers.
