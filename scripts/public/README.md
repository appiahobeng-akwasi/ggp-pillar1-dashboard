# Publishing the open-source copy (decision 95)

This folder stays in the private repository. It builds the public copy of the dashboard; it is never published itself.

## Never

- Never make this private repository public, or push it to the public one. Its history holds data from the Restricted source workbook (`seed/`, `db/seed/0100_seed_from_source_workbooks.sql`, screenshots, internal docs).
- Never publish before the owner of the code has confirmed in writing that it may be released under the MIT licence, and who the copyright holder is.

## What the export does

`npx tsx scripts/public/export.ts --out ~/ggp-public-export --copyright "<holder>"`

1. Builds the fictional demo seed from the real one (`demo-seed.ts`): IDs, codes, dates, statuses and scores are kept so the tests still check real behaviour; every name and sentence is replaced.
2. Copies the tracked files except programme-only ones (`rules.ts`, `EXCLUDED`): the real seed and CSVs, `source/`, docs 01, 05, 06, 07, 09, the prototype note, screenshots and design images, this folder, and the private CLAUDE.md and README.
3. Replaces people's names, partner names and hosting IDs everywhere (`IDENTITY`), and seed wording quoted in tests and docs.
4. Adds `overlay/`: the bilingual README, CONTRIBUTING, SECURITY, the public CLAUDE.md and `docs/ADOPTING.md`; writes the MIT LICENSE; turns on `DEMO_DATA=true` in `.env.example`.
5. Scans every file, the Excel template included, for the original seed wording (and acronyms inside it), names, hosting IDs, personal email addresses and anything that looks like a secret. Any finding stops it.

Build outside the iCloud-synced Desktop (the default `~/ggp-public-export`): iCloud keeps conflict copies such as `env.d 2.ts` when a folder is deleted and rebuilt quickly.

## Release, step by step

1. Get the written confirmation (owner, licence, copyright holder). Record it in docs/07. Done for the first release: decision 96 (holder "Green Growth Programme").
2. Run the export with `--copyright`. It must end with "Scan: no source-data wording, names, hosting IDs or secrets found."
3. Test the copy (it uses the local Supabase stack, so reset the private database afterwards):

   ```bash
   cd ~/ggp-public-export
   ln -s "<private repo>/node_modules" node_modules && cp "<private repo>/.env" .env && echo DEMO_DATA=true >> .env
   npm run typecheck && npm run lint && npm run db:reset && npx vitest run && npm run db:reset && npx playwright test
   rm node_modules .env
   ```

4. Read it yourself: the README, `docs/ADOPTING.md`, the demo seed, and a few pages in the browser with the demo notice showing.
5. First release only: create the repository and push one commit with a fresh history.

   ```bash
   cd ~/ggp-public-export
   git init -b main && git config user.email "237648874+appiahobeng-akwasi@users.noreply.github.com" && git add -A && git commit -m "Policy Reform Dashboard: first public release"
   gh repo create appiahobeng-akwasi/policy-reform-dashboard --public --source . --push --description "Reform delivery dashboard: data quality gate, approvals, bilingual EN/FR, low bandwidth"
   ```

   Then in the repository settings: turn on private vulnerability reporting (Security), secret scanning and Dependabot alerts.
6. Later releases: export into a fresh folder, copy its files over a clone of the public repository (keeping its `.git`), review the diff, commit and push. Never copy the private repository's `.git`.
7. After a test run, reset the private database: `npm run db:reset`, then add the super admin again with `npm run users:add`.
