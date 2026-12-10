# SOP: Monthly log review

Who does it: the super administrator. Takes 15 to 20 minutes.

When: the first working day of each month, covering the previous 30 days.

## 1. Open the Last 30 days summary

1. Sign in with your authenticator app and open **Admin**, then **Activity** (`/admin/activity`).
2. Read the **Last 30 days** panel at the top of the page. Note the headline counts:
   - **Sign-ins** and distinct people.
   - **Refused sign-ins** (attempts from addresses not on the active allowlist).
   - **Failed authenticator checks**.
   - **Files opened** (downloads and previews) and **Exports**.
3. Check the flag box underneath the counts. It flags three patterns automatically:
   - more than 50 file opens or previews by one person in one hour;
   - more than 10 refused sign-ins for the same unlisted email hash in one Kinshasa day;
   - any CSV export of more than 1,000 rows.

## 2. Inspect every flag and unusual pattern

Select **Inspect** beside each flag (or select any count tile) to open the filtered Activity list.

### More than 50 file opens by one person in one hour

1. Check who opened the files and which reforms or evidence records were accessed.
2. Confirm whether the person was doing expected work (for example validating a batch of evidence or preparing a monthly review pack).
3. If the activity does not match their work, contact them through a separate channel (phone or in person) to confirm whether they made the requests.
4. If the account may have been used by someone else, open **Users and access**, select the account, and select **Turn off**. Inform the Project Lead the same day.

### More than 10 refused sign-ins for the same unlisted email in one day

1. The log shows only a short reference hash, never the email address itself.
2. Check whether a newly onboarded colleague was trying to sign in with an unregistered address, or whether an invitation lapsed after 48 hours (open **Users and access** and check for lapsed invitations).
3. If attempts come from many days or appear automated, note the network prefix (`ip_prefix`) and check **Errors** and rate-limit logs. Escalate to the technical lead if the pattern continues.

### Any export of more than 1,000 rows

1. Check who ran the export, which tab or list was exported (`activity_export` or `files_export`), and whether it matches an agreed audit, reporting or handover request.
2. Remind the exporter that exported CSV files contain programme data and must be stored privately and deleted once no longer needed.
3. If the export was not expected, confirm with the person and notify the Project Lead.

## 3. Spot-check high-risk changes

Even when there are no flags, switch to the **Changes** tab and filter for the last 30 days on:

1. **User account** and **User reform access**: confirm every new account, role change or reform scope change matches an approved onboarding request.
2. **Authenticator app**: confirm every authenticator reset had a matching request from that administrator.
3. **Log retention setting**: confirm `access_events_keep_months` still matches the agreed retention policy (24 months by default under UK GDPR storage limitation and two FCDO Annual Review cycles; `audit_log` is kept permanently while live and archived for 7 years post-programme).
4. **Submission**: spot-check any break-glass approval by a super administrator and confirm its reason was noted at the weekly review.

## 4. Check backups and log retention

1. Confirm the **Daily backup** workflow ran cleanly during the month (see [Backup and restore](backup-and-restore.md)): the daily encrypted backup is the independent second copy of `audit_log` and `access_events`.
2. Check the **Log retention** card at the bottom of `/admin/activity` and confirm the nightly task in **Tasks** (`/admin/jobs`) is active.

## 5. Record that the review was completed

Note the completed review in the monthly Secretariat governance log (and include any follow-up actions in the next monthly Pillar 1 review minutes):

- date of the review and the super administrator's name;
- the 30-day summary counts (sign-ins, refused sign-ins, failed authenticator checks, files opened, exports);
- each flag or spot-check finding, who confirmed it, and any action taken (for example account turned off, invitation resent, or escalated to the Project Lead);
- confirmation that `log_retention` and daily backups were checked.
