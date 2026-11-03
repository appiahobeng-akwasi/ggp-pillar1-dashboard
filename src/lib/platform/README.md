# Platform adapters

Host-specific code lives here and nowhere else (CLAUDE.md rule 7). From step 3 this folder holds small adapters for:

- sign-in (Supabase Auth today; PKCE flow only)
- file storage (Supabase Storage today; any S3-compatible store later)

The rest of the app imports these adapters, never a vendor client directly, so the host can change by swapping an adapter and the environment variables.
