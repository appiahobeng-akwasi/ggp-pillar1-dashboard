# Architecture and hosting

## 1. Principle

Design the database first, in plain PostgreSQL, so the choice of back-end tool and host can be made later without redoing work. Agreed approach (3 Nov): build the tool now, and finalise hosting with the team over time. The 6 Nov meeting starts that conversation; it is not a decision point for the build. The kickoff deck says the same: stay technology-agnostic at PoC stage and confirm platform, hosting, licensing, security and ownership during production design.

Six layers (from the kickoff deck) and what fills each:

| Layer | Prototype (by 13 Nov) | Production options |
|---|---|---|
| 1 Data capture | Web form, bulk upload, on-behalf entry | Same; WhatsApp/email intake in Phase 2 |
| 2 System of record | PostgreSQL (schema in this kit) | Same schema on managed or self-hosted Postgres |
| 3 Workflow | Submissions, gate, approvals, reminders, escalations | Same; or Directus Flows / NocoDB automations if Route 1 is chosen |
| 4 Evidence | S3-compatible object storage | Same (Supabase Storage, MinIO, or any S3) |
| 5 Analytics | Six views in the custom front end | Same; optionally Metabase for ad hoc analysis |
| 6 Users | Google or magic-link sign-in, allowlist, roles, RLS | Same |

## 2. Stack for the prototype

| Concern | Choice | Why |
|---|---|---|
| Database, auth, storage | Supabase (Postgres 15+, Auth, Storage) | Akwasi knows it from MOCTI; open source (Apache 2.0) and self-hostable later; Google sign-in works with personal Gmail |
| Front end | Astro with server rendering + small React islands, TypeScript | Same pattern as MOCTI; ships little JavaScript; good on weak connections |
| Styling | Plain CSS with design tokens | No runtime CSS framework weight |
| Charts | Hand-written SVG components (heatmap, stage track, bars, sparklines) | No heavy charting bundle |
| Excel parsing | SheetJS (xlsx) on the server; never trust client-side parsing for the gate | Template is .xlsx |
| Validation | One shared rule engine in TypeScript that reads `dq_rules.v1.json`, used by the form (client hints) and the server (authoritative) | Same rules on every route |
| i18n | Message catalogue (fr.json, en.json); EN | FR switch per user, saved to profile | Required from day one |
| Email | Transactional provider (Resend, or SMTP relay) | Reminders, digests, approvals |
| Scheduled jobs | Cron (platform cron in prototype; system cron or pg_cron in production) | Reminders 07:00 daily, digest Monday 07:00 Kinshasa (06:00 UTC), snapshots month end |
| Tests | Vitest (unit, rules), Playwright (journeys), pgTAP or SQL tests for RLS | MOCTI had no tests; this one must |
| CI | GitHub Actions: typecheck, lint, tests, migration dry run on a fresh Postgres | |

Local development uses Colima (free, open source) to run Docker containers on the Mac, not Docker Desktop. Docker Desktop needs a paid licence for an organisation of TBI's size. The Supabase CLI runs the local database stack inside Colima. Start command: `colima start --cpu 2 --memory 4 --vm-type vz --mount-type virtiofs`. CI does not use Colima or Supabase; it runs the migrations on plain Postgres.

Hosting for the build and prototype: a Supabase project plus a Node host (Vercel or similar) behind sign-in, treated as temporary. Production hosting is finalised with the team later; the app must move without code changes. Use realistic sample data unless Mike confirms real RA1 data may sit on a cloud host for the demo (source data is marked Restricted).

## 3. Production routes to discuss with the team

| Route | What it is | For | Against |
|---|---|---|---|
| 1. Ready-made back end | Directus or NocoDB on this Postgres schema (+ Metabase) | Forms, roles, Google sign-in, revision history, file storage out of the box; low code to hand over | Views less tailored; the gate and scoring still need custom code (Directus Flows or an extension) |
| 2. Custom app | This kit's app as the production system | Best fit to the operating model, lightest on bandwidth | Akwasi becomes the only maintainer; handover risk after March |
| 3. Mix (recommended) | Custom front end for the six views, inbox, form and gate; standard Postgres + Storage; Directus or Supabase Studio as the admin console for the Secretariat | Tailored where it matters, standard tools for administration | Two tools to document |

Directus and NocoDB can read an existing Postgres schema, so Route 1 or 3 can be adopted later without migrating data.

## 4. Hosting questions to settle with the team (start 6 Nov, finalise before production go-live)

1. Who maintains the system after March 2027: a named person or team, with what skills?
2. Who pays for hosting, domain and email, and on whose account (TBI, ASI or the programme)?
3. Does FCDO or ASI set data handling rules for this data (classification, location, retention)?
4. Does the DRC Digital Code (Ordonnance-loi 23/010, March 2023) data-localisation duty apply to this data? Its implementing rules have not been issued. Legal view needed before choosing an in-country host.
5. How many users, on what devices and connections? How many government users?
6. Will FCDO accept a non-Microsoft stack as the TOR's "or equivalent"? Get it in writing.
7. Is a custom domain needed (for example dashboard.ggp-drc.org) and who controls DNS?

## 5. Hosting options

| Option | Notes |
|---|---|
| Managed (Supabase cloud + app host) | Fastest; region choice (EU or South Africa); monthly cost; data outside DRC |
| Self-hosted on a cloud VM (Docker: Postgres, Supabase or Directus, MinIO, app) | Full control; needs an admin; backups are our job |
| In-country data centre | Satisfies a localisation duty if it applies; check power, connectivity, support contracts and backup arrangements |
| Hybrid | Database and files in country, app served from a CDN | Only if localisation applies to data but not to the application layer |

Whichever is chosen: daily database backups kept 30 days, weekly export of database and evidence to a second location under programme control, restore tested before go-live, documented in D6 and D9.

## 6. Security checklist (lessons from MOCTI built in)

- PKCE auth flow, not implicit (MOCTI put session tokens in the URL fragment).
- All schema in versioned migrations; nothing created by hand in a hosted console (MOCTI had schema that lived only in the hosted database).
- Automated tests from day one (MOCTI had none).
- Strict Content Security Policy: no inline scripts; images only from own origin and storage.
- MFA for admins; allowlist sign-in for everyone.
- Service-role key only in server code; never in the browser bundle.
- Rate limits on auth, upload and submit endpoints.
- Uploads: check magic bytes, not just extension; reject macro-enabled files; size caps; strip formulas; store originals privately.
- Evidence served by signed URLs with short expiry.
- Central error logging and an alert on failed cron jobs.
- DMARC at quarantine or reject for the sending domain.

## 6a. What the chosen host must provide

Built into the app (build step 14): security headers and content policy, rate limits, error logging with alerts, backup and restore scripts, a health check (`/healthz`) and a load test. The host must still provide:

- **HTTPS** with a valid certificate, redirecting plain HTTP. HSTS is sent once the app is served over HTTPS.
- **Daily database backups kept 30 days**, plus a weekly `npm run backup` copied to a second place under programme control (spec 01 section 11), and a restore tested before go-live (SOP: backup and restore).
- **A scheduler** for the four jobs (admin guide section 12).
- **An email provider** with SPF, DKIM and DMARC at quarantine or reject for the sending domain (open question 28).
- **Log collection** of the app's output (one JSON line per error), and an uptime check on `/healthz`.
- Behind a proxy or load balancer: `TRUST_PROXY=true`. Size `DATABASE_POOL_SIZE` (default 10 per copy) to the database's connection limit.
- The PostgreSQL client tools (`pg_dump`, `pg_restore`) at the database's version, for backups.

## 7. Low-bandwidth design rules

- Server-render every view; hydrate only interactive islands.
- First load ≤ 300 KB JS compressed; each view ≤ 150 KB data on first paint; paginate at 50 rows.
- Compress images in the browser before upload; resumable uploads above 2 MB.
- Cache lookups and labels in the browser; send only changed fields on update.
- Test every release on a throttled "Slow 3G" profile and on a low-end Android phone.
