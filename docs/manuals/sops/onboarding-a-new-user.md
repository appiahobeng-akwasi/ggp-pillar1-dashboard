# SOP: Onboarding a new user

Who does it: a programme administrator or the super_admin. Takes 5 minutes.

## Before you start

- Get the person's name and the email address they want to sign in with. Personal Gmail, Yahoo or Outlook addresses are fine.
- Agree with the Project Lead what the person should be able to do, and on which reforms. Give the least that lets them do their job.
- Know which institution they belong to (for example BCC, ARCA or MINAGRI). It is shown beside their name in the list of users. It is a label: it does not change what they can see.

## Steps

1. Sign in and open **Admin**, then **Users and access**, then **Add a user**. A panel opens on the right, over the list.
2. Enter their email and full name, and choose their institution and language. If the institution is not in the list, leave it at *None* and ask a super administrator to add it.
3. Choose the **Kind of user**:

   | Kind | Who it is for |
   |---|---|
   | Programme staff | The delivery team. They read every reform; you choose where they edit or approve |
   | Institution (government counterpart) | Someone from BCC, ARCA, a ministry. They see only the reforms you choose, and change nothing |
   | MERL officer | Enters indicator values and evidence, and approves indicator values |
   | Programme administrator | Sends and approves for every reform, and manages users |

4. Under **What they can do, by reform**, choose one option for each reform:

   | Option | Programme staff | Institution |
   |---|---|---|
   | No access | Not offered: staff read every reform | Cannot see the reform |
   | View only | Reads it | Sees it, without people's names |
   | Edit | Sends changes for approval | Not offered |
   | Edit and approve | Sends changes, and approves other people's | Not offered |

   For one reform only, choose **Edit** on that reform and leave the others. The line under the grid says what the choices are saved as, for example "Saved as Contributor: edits RA1. Reads every reform."
5. Select **Add a user**. Check the page says "Account added".
6. Open **Users and access** and check the row: institution, role and reforms should read as agreed.
7. Tell the person, in their language:
   - go to the dashboard address and select "Sign in";
   - enter their email address and press the button;
   - open the email, select "Sign in", then "Sign in" again on the page that opens;
   - the link works once and expires after one hour;
   - administrators: have an authenticator app on their phone ready (Google Authenticator or Microsoft Authenticator).

**How the choices are saved.** The database stores a role and a list of reforms. Programme staff who edit nowhere are saved as Viewer (internal); who edit somewhere, as Contributor; who approve somewhere, as Reform lead. An institution is saved as Viewer (government counterpart).

No access to the app yet (a new database)? Use the command line instead:

```bash
npm run users:add -- --email name@gmail.com --name "Full Name" --role contributor --scope RA1
```

For a reform lead who approves for RA1: `--role reform_lead --scope RA1:approve`. Add `--language fr` for a French speaker.

On the hosted trial, add `ENV_FILE=.env.hosted` in front of each command so it reaches the hosted database (docs/04 section 6b).

## The sign-in email does not arrive

Ask them to check spam first, then to request a new link (one per minute at most). If the link says it has expired straight away, something opened it before them: check that the email came from the dashboard's sender, not from Supabase, and that link tracking is off in Resend. If email is still not working, make a one-time link yourself:

```bash
ENV_FILE=.env.hosted npm run users:link -- --email name@gmail.com
```

It refuses anyone not added yet. Send the link to that person only, by a private channel such as a direct message, never a group. It works once and expires after one hour.

## Someone who owns items but will not sign in

Open **Users**, then **People without accounts**, then **Add a person**. Give them an email address if they will be named as owner or reporter in bulk uploads. Their updates are entered by the Secretariat through **For someone else**. If they later need to sign in, open them and select **Give access**.

## When someone leaves

Open them under **Users** and select **Turn off account**. Nothing they did is deleted. Reassign their open items to a new owner.

## If it goes wrong

| Problem | What to do |
|---|---|
| "already in use" | The person is already listed. Search for them under **Users** or **People without accounts** and edit them there. |
| They get no email | Check the address for typing errors. Ask them to look in spam, wait one minute and ask again. |
| "This email address is not registered" | They used a different address from the one you added. Add that address, or ask them to use the listed one. |
| An administrator lost their phone | A super administrator opens them under **Users** and selects **Reset authenticator app**. They set up a new one at their next sign-in. |
| "You cannot change your own role" | Ask another administrator to make the change. |
