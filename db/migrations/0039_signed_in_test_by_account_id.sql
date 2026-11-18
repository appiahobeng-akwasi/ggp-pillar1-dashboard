-- 0039: four read rules ask "is this person signed in with an account?" by the account's ID
-- (open question 55, decision 156). Forward-only; separate from 0038 so that either can stand
-- without the other.
--
-- The rules were written "me() is not null". For a whole row Postgres counts that as true only
-- when EVERY column of the account is filled, and two columns are optional: invited_at and
-- last_sign_in_at. Accounts made on the Users page or by `npm run users:add` have both by the
-- time the person is signed in, so it held. An account made any other way (a restore, a script,
-- a future optional column) would silently lose:
--   * lookup_values and pathway_stages for government counterparts (staff have a second rule),
--     so every list label and stage name on their pages;
--   * dq_rulesets and submission_entities for everyone but super administrators.
-- Counterparts are about to be given accounts, so the rule now tests the account's ID, which is
-- never empty. Who may read these four tables does not change: anyone signed in with an active
-- account, and nobody else.

alter policy lk_read_all on lookup_values using (((select me())).user_id is not null);
alter policy ps_read_all on pathway_stages using (((select me())).user_id is not null);
alter policy rules_read on dq_rulesets using (((select me())).user_id is not null);
alter policy se_read on submission_entities using (((select me())).user_id is not null);
