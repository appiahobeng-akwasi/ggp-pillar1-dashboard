-- 0037: the shared lists are open to anyone with an account, whatever the account leaves blank
-- (decision 156).
--
-- lookup_values, pathway_stages, dq_rulesets and submission_entities let a reader in when
-- `(select me()) is not null`. me() returns a whole app_users row, and for a row Postgres says
-- "is not null" only when every column has a value. app_users has columns that can be empty
-- (invited_at, last_sign_in_at), so a person with an account but no invited date, or before
-- their first sign-in was recorded, saw no lists, no stage names, no rule sets and no item
-- types. Ask about the account's key instead: it is set whenever there is an account, and me()
-- still returns nothing for a stranger, an inactive account or a session without the right
-- sign-in. Same rule as intended in 0003 and 0005; written in the once-per-query form of 0019.
-- Plain Postgres.

alter policy lk_read_all on lookup_values using ((select me()).user_id is not null);
alter policy ps_read_all on pathway_stages using ((select me()).user_id is not null);
alter policy rules_read on dq_rulesets using ((select me()).user_id is not null);
alter policy se_read on submission_entities using ((select me()).user_id is not null);
