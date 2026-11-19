-- 0040: an invitation lapses if it is not used (decision 157).
--
-- When an administrator adds someone on the Users page, the app now emails them an invitation
-- and gives them a limited time to sign in for the first time (48 hours; the app passes the
-- date). After that the address is treated as not registered until an administrator sends the
-- invitation again. This keeps a forgotten or mistyped invitation from staying open for ever.
--
-- The invitation email holds no link that signs anyone in. It asks the person to open the
-- dashboard and enter their email address, which sends the usual one-time link (one hour).
-- So the lapse is a rule here, in the two places that decide whether an email may sign in:
--   is_allowed_email()  asked before a sign-in link is sent, and by the Supabase sign-up hook;
--   link_auth_user()    asked after a verified sign-in, before the account is linked.
--
-- Accounts with no date (everyone added before this migration, and accounts added from the
-- command line) never lapse. An account that has signed in once never lapses.
-- Plain Postgres.

alter table app_users add column invite_expires_at timestamptz;
comment on column app_users.invite_expires_at is
  'Until when a new account may sign in for the first time (decision 157). Null: no limit. Ignored once last_sign_in_at is set.';

create or replace function is_allowed_email(p_email text) returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from app_users
                  where lower(email) = lower(p_email) and is_active
                    and (last_sign_in_at is not null or invite_expires_at is null or invite_expires_at > now()))
$$;
revoke execute on function is_allowed_email(text) from public;
comment on function is_allowed_email(text) is 'internal: sign-in allowlist check, called by the server after the identity provider returns';

-- Returns the account's user_id, or null when the email is not on the list, the account is
-- inactive, its invitation has lapsed, or the email is already linked to a different sign-in
-- identity.
create or replace function link_auth_user(p_email text, p_auth_user_id uuid) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid;
begin
  update app_users
     set auth_user_id = p_auth_user_id, last_sign_in_at = now()
   where lower(email) = lower(p_email) and is_active
     and (auth_user_id is null or auth_user_id = p_auth_user_id)
     and (last_sign_in_at is not null or invite_expires_at is null or invite_expires_at > now())
  returning user_id into v_user;
  return v_user;
end $$;
revoke execute on function link_auth_user(text, uuid) from public;
comment on function link_auth_user(text, uuid) is 'internal: called by the server after a verified sign-in';
