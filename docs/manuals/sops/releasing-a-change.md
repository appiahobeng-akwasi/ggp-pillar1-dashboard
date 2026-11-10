# SOP: Releasing a change

Who does it: the technical lead. A release is a change to the code, sometimes with a database migration. The order matters: the database first, then the code.

## Before

1. All checks pass on your machine and on GitHub (**Actions**, workflow **CI**): type check, lint, unit and database tests, the build, the browser tests, and the rebuild on plain Postgres.
2. If the release has a migration (a new file in `db/migrations`):
   - It must work with the code that is live now, not only with the new code. Add columns and functions; do not rename or drop what the live code still uses. If something must go, remove it in a later release.
   - Never edit a migration that has already run. Add a new one.
3. Tell anyone else who deploys that you are releasing, so two releases do not cross.
4. Merging a pull request into `main` is a release too (Dependabot's included): it goes live the same way. Check its **CI** and its Vercel preview first.

## Release

1. **Back up the live database** and check the last line says where it was written:

   ```bash
   ENV_FILE=.env.hosted npm run backup -- --out ~/ggp-backups/hosted
   ```

2. **Apply the migration**, from a clean copy of the commit you are releasing (not a folder with unfinished work in it: the runner applies every file it finds):

   ```bash
   ENV_FILE=.env.hosted npm run db:migrate
   ```

   Check it lists only the files you expect. It also applies the platform grants, even if a migration fails. Only one run can go at a time; a second waits.
3. **Push** the code to `main`. On the hosted trial, Vercel is connected to the repository and deploys every push to `main` to the live site by itself, within a couple of minutes; there is no separate deploy step. That is why the migration comes first, and why nothing unfinished is ever pushed to `main`. Wait for the deploy to finish (Vercel, **Deployments**).
4. **Check the live site:**
   - `/healthz` says `ok` for the database and the file store.
   - **About** shows the commit you released.
   - Sign in, open a page with data, sign out.
   - **Errors** in the menu shows nothing new.
5. Check **CI** is green for the released commit.

## If something is wrong

- **The code is wrong, the database is fine:** in Vercel, open the previous deployment and choose **Promote to production**. The site is back on the old code in under a minute. Because migrations work with the old code too (step 2 above), nothing else is needed.
- **A migration failed half-way:** files before the failed one are applied and recorded; the failed one is rolled back. Fix it and run `db:migrate` again. Do not deploy the code until it has passed.
- **Data is wrong:** restore from the backup you took in step 1 (SOP: Backup and restore). This loses everything entered since, so use it only when the data cannot be put right by hand.

## After

Write the release in the decision log if it changed how anything works (`docs/07`), and update the manuals in the same change.
