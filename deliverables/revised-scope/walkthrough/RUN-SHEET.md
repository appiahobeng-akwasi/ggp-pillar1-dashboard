# Walkthrough run sheet: revised scope, local copy

Prepared 19 Nov 2026. The walkthrough runs on this laptop, not on the hosted site. The hosted site still shows the earlier reforms and stays that way until the reset is agreed.

## 1. Before the meeting (10 minutes)

1. Open http://localhost:4321. It starts by itself: each time you sign in to the Mac, a login item starts Docker, the local database and the app, which takes about two minutes after a restart. It no longer depends on the Claude app. If the app stops, it comes back by itself within a minute. The app runs from its own copy in your home folder, `~/ggp-walkthrough`, not from the project folder on the Desktop.

   If the page still does not load, run this and wait two minutes:

   ```bash
   launchctl kickstart -k gui/$(id -u)/org.ggp.walkthrough
   ```

   What happened is written to `~/.ggp-walkthrough/start.log`. To move the walkthrough copy to the newest code on the live site, keeping the local data:

   ```bash
   ~/.ggp-walkthrough/update.sh
   ```

   To stop it starting at login: `launchctl bootout gui/$(id -u)/org.ggp.walkthrough`, then delete `~/Library/LaunchAgents/org.ggp.walkthrough.plist`.

2. Sign in as yourself with your Gmail address. The sign-in email does not leave the laptop: open http://localhost:54324 and click the link there.
3. You are a super administrator, so the first sign-in asks you to set up the authenticator app. Do this before the meeting. It adds a second entry in your app, for the local copy only.
4. Open a private window and sign in as the sample reform lead (below). Keep it for the approval step.

Each account can ask for five sign-in links an hour.

## 2. Accounts on the local copy

| Sign in as | Email | What it shows |
|---|---|---|
| You | your Gmail address | Everything, including Admin |
| Sample reform lead | sample.lead@example.com | Approves changes in RA1, RA2 and RA3 |
| Sample contributor (RA1) | sample.contributor@example.com | Sends changes in RA1 for approval. Cannot approve |
| Sample counterpart (RA1) | sample.bcc@example.com | What an institution sees: RA1 only, no names of people |
| Sample counterpart (RA3) | sample.minagri@example.com | The same for RA3, with the four value chains |

The four sample accounts exist only on this laptop. Their sign-in emails also arrive at http://localhost:54324.

## 3. The story, in order

| Step | Page | Show | Say |
|---|---|---|---|
| 1 | Executive | Tiles and the reform progress panel | Three reforms as the revised scope names them. 3 of 14 milestones complete, 21%. Two milestones due in 30 days, none overdue |
| 2 | Executive | Workstream rows under RA3 | Fisheries and Aquaculture is at 33%. Cassava, Rice and Coffee show "Institution not set": the workbook leaves them open |
| 3 | Executive | Filters at the top | Filter by institutional owner (BCC, ARCA) or by stage. Tiles link to the records behind them |
| 4 | Executive | Milestones next due, Key management actions | Owners are institutions. Seven open actions, each traced to its review or decision |
| 5 | Pathway | Reform instruments under each reform | 11 instruments. Each one's stage comes from its own milestones: done, under way, planned. All three reforms are at stage 3 of 8, Technical design |
| 6 | Pathway, then click MS-002 (Draft guarantee/risk-sharing parameters completed). Use MS-002, not another milestone: see the note below | Under "Update this item", open "Next action and blockers", type a comment, then Send for approval. The page says "Sent for approval" | Mike's point: one record changed on screen, no workbook. Nothing changes until someone else approves |
| 7 | Private window, Approvals | Click the update. It shows "The checks passed", quality score 100 and a table of what would change. Click Approve. The page says "Approved and applied" | The person who sent it cannot approve it. The quality gate ran first |
| 7a (optional) | Pathway, then click MS-003 | Type a comment, then Send for approval. The page says "Not sent yet" with quality score 71.4 (80 needed) and marks Acceptance criteria | The gate stops an incomplete record and says what to fix. Nothing was changed |
| 8 | New (+) at the top, Add a record to a reform | Add a milestone | A new record goes through the same gate and approval. The system gives the ID |
| 9 | Pathway, choose RA1, Edit reform details | Name in French is empty | Reform names, lead institutions and scope note are edited here, with approval. French names can be added this way |
| 9a | Admin, Users and access, Add a user (you only: needs your sign-in) | The panel opens from the right. Enter an email and name, choose Programme staff, set Edit on RA1 only. The line under the grid reads "Saved as Contributor: edits RA1." Then Send invitation | One reform only, and what they may do there, chosen on one screen. The person gets an email and has 48 hours to sign in. The invitation email is at http://localhost:54324 |
| 9b | The same list | The Status column: Invited until a date, Active, Turned off | Who has been invited, who has signed in, and whose invitation has lapsed. "Send the invitation again" is on the person's page |
| 9c | **?** at the top, then "How to use the dashboard" | The Help page: where to click for each task, and what each role sees and does. As an administrator it also shows "Adding a user" | The how-to is inside the dashboard, in English and French, and shows each person only what their role can do |
| 10 | Sign in as Sample counterpart (RA1) | Executive, Pathway, Risks, Governance | Read only, their reform only, institutions and no person's name. This access is a proposal and needs a yes or no |
| 11 | FR switch at the top | Any page | Every label switches. Record text stays as the workbook wrote it, in English |

**Which milestones accept a one-field change.** MS-002 does: walked by hand. MS-006 and MS-010 should too, because like MS-002 they are not decision gates, but they were not walked. MS-003 is refused: walked by hand. It is a decision gate with no acceptance criteria in the workbook, and the gate asks for them. The same data gap is in MS-004, MS-007 to MS-009 and MS-011 to MS-014, so expect the same refusal there until the criteria are added. That is the rule working, not a fault.

**Walked by hand on 19 Nov.** Steps 6, 7 and 7a were done in a browser on this laptop: the sample contributor sent a comment on MS-002, the sample reform lead approved it, and a second change took the comment off again. MS-002 reads as the workbook wrote it. Its history shows the two approved changes, and its "Last confirmed" date is 19 Nov 2026. Sending as a super administrator was not walked, because that needs your sign-in.

## 4. What people will notice, and the honest answer

- **RA1 and RA3 show Red.** The workbook has activities marked "not started" whose start date has passed. The rating is worked out, not typed.
- **"Institution not set" and "No owner".** 12 records under Cassava, Rice and Coffee have no institution, and the five risks and seven actions have no named person. Nothing was invented to fill them.
- **"Type not set" on every instrument.** The workbook has no instrument type column yet. The upload template version 1.2.0 adds one.
- **MERL and Portfolio.** The 21 indicators are from the earlier framework and are not yet linked to the three revised reforms. No readiness assessment is recorded.
- **Stage status and dates.** There is no on-screen way to move a reform or instrument to its next stage yet. Stages come from the workbook and from milestones.
- **Users and access shows the sample accounts as "Not signed in yet" or "Active".** They were added before invitations, so they have no 48-hour limit. Only accounts you add in the panel show "Invited, until".
- **Governance shows 0 open decisions.** The three decisions in the workbook are already taken. Choose "Show all decisions".
- **Executive shows "Latest confirmed update: 19 Nov 2026".** That is the rehearsal change on MS-002. Every other record is confirmed 18 Nov 2026.
- **My items shows "Waiting for approval 0" after you send.** That tile counts only items you own, and the workbook names no person as owner. The update is waiting: the record page says "Sent for approval" and it is in the reform lead's Approvals.
- **A notice stays marked New after its update is approved.** The reform lead's "An update is waiting for your approval" notice does not clear by itself.

## 5. Decisions to ask for in the room

1. Is the revised structure confirmed (three reforms, four value chains under RA3)?
2. Mike: approve rule set 1.4.0, which accepts an institution as owner in place of a named person?
3. Mike: offer upload template 1.2.0 (adds institutional owner and instrument type)?
4. Counterpart read access to their own reform's risks, decisions, actions and evidence entries: yes or no?
5. Who may change a reform's own details?
6. When to reset the hosted site, and who fills the 27 gaps in the workbook first?

## 6. If something goes wrong

To put the local copy back exactly as prepared (this removes anything added during the meeting):

```bash
npm run db:reset && npm run users:add -- --email YOUR_GMAIL --name "Akwasi Appiah Obeng" --role super_admin
```

Then add the sample accounts again:

```bash
npm run users:add -- --email sample.lead@example.com --name "Sample reform lead" --role reform_lead --scope RA1:approve --scope RA2:approve --scope RA3:approve
```

```bash
npm run users:add -- --email sample.contributor@example.com --name "Sample contributor (RA1)" --role contributor --scope RA1
```

```bash
npm run users:add -- --email sample.bcc@example.com --name "Sample counterpart (RA1)" --role viewer_counterpart --scope RA1
```

```bash
npm run users:add -- --email sample.minagri@example.com --name "Sample counterpart (RA3)" --role viewer_counterpart --scope RA3
```

A reset removes your authenticator set-up too, so you would set it up again at the next sign-in.

Screenshots of every main page as rehearsed are in this folder.
