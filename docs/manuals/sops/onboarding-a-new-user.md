# SOP: Onboarding a new user

Who does it: a programme administrator or the super_admin. Takes 5 minutes.

## Before you start

- Get the person's name and the email address they want to sign in with. Personal Gmail, Yahoo or Outlook addresses are fine.
- Agree their role with the Project Lead (see the role table in the admin guide or docs/01_SPEC.md section 3). Give the lowest role that lets them do their job.
- For reform leads and contributors, agree which reforms they work on, and whether a reform lead may approve for each one.

## Steps

1. Open a terminal in the project folder, with `DATABASE_URL` pointing at the right database.
2. Run, with their details:

   ```bash
   npm run users:add -- --email name@gmail.com --name "Full Name" --role contributor --scope RA1
   ```

   For a reform lead who approves for RA1: `--role reform_lead --scope RA1:approve`. Add `--language fr` for a French speaker.
3. Check the message says "Added ... They can now sign in with a magic link."
4. Tell the person, in their language:
   - go to the dashboard address and select "Sign in";
   - enter their email address and press the button;
   - open the email, select "Sign in", then "Sign in" again on the page that opens;
   - the link works once and expires after one hour;
   - administrators: have an authenticator app on their phone ready (Google Authenticator or Microsoft Authenticator).

## Someone who owns items but will not sign in

Add them as a person only, so they can be chosen as an owner:

```bash
npm run people:add -- --name "Full Name" --institution MINAGRI --role-title "Their job title"
```

Give them an email address (`--email`) if they will be named as owner or reporter in bulk uploads. Their updates are entered by the Secretariat through **For someone else**.

## If it goes wrong

| Problem | What to do |
|---|---|
| "already has an account" | The person is already listed. Nothing to do, or change their role in the database until the users page exists (build step 11). |
| They get no email | Check the address for typing errors. Ask them to look in spam, wait one minute and ask again. |
| "This email address is not registered" | They used a different address from the one you added. Add that address, or ask them to use the listed one. |
| An administrator lost their phone | Not yet possible in the app. Ask the super_admin to remove their authenticator in Supabase (Authentication, Users), then they set it up again at next sign-in. |
