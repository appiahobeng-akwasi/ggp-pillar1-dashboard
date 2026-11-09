# Security and reliability review, 9 November 2026

A deep review of the whole application after the penetration test of 8 November (decisions 124 to 126). Five parallel reviews (sign-in and sessions; the database; the update, approval and upload chain; pages, jobs and email; operations), Supabase's own advisors on the hosted project, and `npm audit`. Each finding was confirmed in the code, and most against the local database, before it was fixed. Fixes are in decision 127 and migration 0033; each has a test.

**Result:** no critical finding. One high (a password could be set on a listed email through the sign-in provider's own API). 55 findings in all: 47 fixed, 5 fixed in part with the rest as open questions, 3 left as open questions with the reason.

Severity is the reviewer's, for this system: **High** = account or data taken over; **Medium** = a control can be bypassed, or data is lost or wrong; **Low** = hardening, or needs unusual access.

## Sign-in and sessions

| ID | Severity | Finding | Status |
|---|---|---|---|
| A1 | High | Supabase's public API lets anyone set a password on a listed email before its owner first signs in; the app and the database then accepted that password session as the person | **Fixed.** Only a session started by an emailed link counts, in the app (`startedByEmailLink`) and in the database (`me()` asks `auth_method_allowed()`) |
| A2 | Medium | Resetting an administrator's authenticator app left their open sessions working, still marked as second-step done | **Fixed.** A second-step session needs a verified authenticator to stay open |
| A3 | Medium | Crafted requests (JSON to a form address, odd characters in a return path or a cookie path) produced logged server errors at will, alerting administrators | **Fixed.** Refused up front (415), return paths are plain ASCII, the language switch is rate limited |
| A4 | Low | Sessions never expired | **Fixed.** Closed after 14 days unused; 24 hours for administrators (settings `SESSION_IDLE_DAYS`, `ADMIN_SESSION_IDLE_HOURS`) |
| A5 | Low | Authenticator code attempts were limited per network address only | **Fixed.** Limited per account (10 per 15 minutes) |
| A6 | Low | One address could use up the hourly sign-in email allowance | **Fixed.** Five links per address per hour |
| A7 | Low | Self-hosted behind a TLS proxy, the app would not know its own address (HSTS, secure cookies) | Open question 42 (not reachable on Vercel) |

## Database

| ID | Severity | Finding | Status |
|---|---|---|---|
| D1 | Medium | A reform team could claim a programme-wide item by naming their reform in the update | **Fixed.** A programme-wide item stays so for the scope checks |
| D2 | Medium | On the hosted project, new tables and functions were granted to signed-out and signed-in roles by default until the grants file ran; a half-finished migration would leave them open | **Fixed.** Defaults revoked; the runner applies grants even when a migration fails, under a lock |
| D3 | Medium | A RAG override with no reason could pass the gate (rule Q06 only scores) | **Fixed.** Database check on reforms, workstreams, deliverables |
| D4 | Medium | An indicator value could be moved out of a closed reporting period | **Fixed.** Trigger, and the gate's B12 unchanged for the destination |
| D5 | Medium | ID numbers wrapped at 1000 (`MS-1000` became `MS-100`) | **Fixed** to stop with a clear message; wider ranges are open question 37 |
| D6 | Medium | 13 tables that can be written directly had no audit trigger | **Fixed** |
| D7 | Low | Reform leads and MERL officers could read other people's drafts and rejected attempts | **Fixed.** Visible once sent for approval |
| D8 | Low | Two programme-wide values for the same indicator and month could both be stored | **Fixed.** Unique index |
| D9 | Low | A draft could be back-dated, or name a person it was "entered for", through the Data API | **Fixed** |
| D10 | Low | A submission with no rows could be returned by any account | **Fixed** |
| D11 | Low | Evidence kept its validation when its file was replaced | **Fixed.** Back to pending |
| D12 | Low | A counterpart recorded as an item's owner could read staff names in its activity | **Fixed.** Two helper functions that reveal little remain callable (accepted) |
| D13 | Low | 24 functions without a fixed search path (Supabase advisor); definer functions did not put temporary objects last | **Fixed** for every function that names a table or function |

## Updates, approvals and uploads

| ID | Severity | Finding | Status |
|---|---|---|---|
| I1 | Medium | An approval was not tied to what the approver read: an update re-sent under the same ID could be approved from a stale page | **Fixed.** The decision carries the gate run shown; a newer one refuses (W02) |
| I2 | Medium | A retry or double click created duplicate submissions | **Fixed.** One token per form; a second post finds the first |
| I3 | Medium | Each send of a decision with actions used up a decision number, with no rate limit | **Fixed.** Rate limited with other sends; numbers no longer wrap (D5) |
| I4 | Medium | An approval failing for a taken ID (W08) crashed the approvals page | **Fixed.** Messages for W07, W08, B01, B15; unknown codes get the general one |
| I5 | Low | The same file attached twice passed the gate, then could never be approved | **Fixed.** B15 fails the second copy |
| I6 | Low | "Waiting N days" always showed today | **Fixed** |
| I8 | Low | A date change repeating the previous reason was logged with none | **Fixed** |
| I9 | Low | A bulk upload's rows could be rewritten after the file was checked | **Fixed.** Only the server changes them |
| I10 | Low | "50.0" passed the gate as a whole number, then failed at approval; a blank version switched off the stale check | **Fixed** |
| I11 | Low | Malformed IDs in forms and addresses gave server errors | **Fixed.** One strict check |
| I12 | Low | Read-only accounts could upload files | **Fixed** |

## Pages, jobs and email

| ID | Severity | Finding | Status |
|---|---|---|---|
| P1 | Medium | A scheduled job that failed was not tried again, and the scheduler's run still showed green | **Fixed.** Only a run that worked counts as done |
| P2 | Medium | The Executive quality chart showed the latest month and five future ones, never a trend | **Fixed** |
| P3 | Medium | Email send errors were thrown away: no reason anywhere | **Fixed.** First error of each run goes to Errors |
| P4 | Low | A send cut off mid-way was never retried; Friday's failures missed Monday's retry | **Fixed.** Stale claims count as failed; four-day window |
| P5 | Low | The "job stopped" alert email carried the typed reason as HTML | **Fixed.** Escaped |
| P6 | Low | Counterparts were told items had no owner (they cannot read names) | **Fixed.** "Has an owner (name not shown)" |
| P7 | Low | Governance, Reviews crashed for four review types | **Fixed.** Names added |
| P8 | Low | Unchecked query values gave server errors | **Fixed** with I11 |
| P9 | Low | Running the nightly job for a past date closed live escalations | **Fixed.** Nightly runs for today only |
| P10 | Low | "Data as of" used the UTC day | **Fixed** on the page; the database views still use the UTC day (open question 41) |
| P11 | Low | Governance, MERL and Pathway lists are not paginated | Open question 40 |
| P12 | Low | Number cells in a saved review pack were not escaped | **Fixed** |

## Operations

| ID | Severity | Finding | Status |
|---|---|---|---|
| O1 | High | Backups ran weekly, the only scheduled run had failed, one copy, and the restore steps did not fit the hosted trial | **Partly fixed.** Daily, retried, fails loudly; a manual run succeeded on 9 Nov. Second copy and a tested restore are open question 38 |
| O2 | High | The database pool had no error handler (a dropped connection could stop the server) and no time limits | **Fixed.** Also mail and file-store timeouts |
| O3 | Medium | A job cut off mid-run stayed "running" for ever | **Fixed.** Closed as failed after an hour, with an alert |
| O4 | Medium | No release procedure; deploys and migrations were not tied together | **Fixed** as SOP "Releasing a change"; the runner now locks |
| O5 | Medium | The app, the backup job and the laptop all use the database owner's password | Open question 39 |
| O6 | Medium | The backup workflow gave its secrets to every step; actions were pinned by movable tags | **Fixed** |
| O7 | Medium | Production ran Node 24; CI tested Node 26 | **Fixed.** CI on 24 |
| O8 | Medium | A missing secret made scheduled runs succeed while doing nothing | **Fixed** for backups; for the scheduler set repository variable `SCHEDULER_REQUIRED=true` |
| O9 | Low | Sample data, restore with replace and the load test would run on whatever database the environment named | **Fixed.** `--yes-hosted` needed off this machine |
| O10 | Low | Four passages in the manuals contradicted the code | **Fixed.** Uploads never attached are not cleaned up yet (open question 36) |
| O11 | Low | The health check used a database connection on every call | **Fixed.** Answer kept 10 seconds |
| O12 | Low | Dependency checks ran only when someone pushed | **Fixed.** Weekly Dependabot |

## Checked and found sound

Every table has row-level security and every view runs as the reader. Signed-out callers can run no function and read no table. The submit, gate, approve, apply chain holds against direct writes: a user can only insert a draft and withdraw it; approval needs a passing gate run on the current rule set, refuses the sender and anyone it was entered for, and re-runs B03 and B11. Counterparts cannot read risks, decisions, people, reviews or submissions. No SQL is built from request data. Uploads are bound to their uploader, stored under server-made keys and served by 60-second links. No secret is in the repository or its history. Error logs hold no bodies, cookies or emails. Emails escape their data. Production dependencies have no known advisory.

## Hosted settings to change by hand

These are settings in the Supabase project, not code:

1. **Token lifetime:** 3600 seconds today. With sessions now checked on every request this matters less; 900 seconds is still a sensible setting.
2. **Leaked password protection** (Supabase advisor): not relevant, since nobody signs in with a password and password sessions are refused (A1).
