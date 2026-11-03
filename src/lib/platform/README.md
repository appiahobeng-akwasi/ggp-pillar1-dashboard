# Platform adapters

Host-specific code lives here and nowhere else (CLAUDE.md rule 7). The rest of the app imports these adapters, never a vendor client directly, so the host can change by swapping an adapter and the environment variables.

| Adapter | Today | Interface |
|---|---|---|
| `supabase-auth.ts` | Sign-in through Supabase Auth: magic link with a one-time token, TOTP MFA, sessions in httpOnly cookies. Server-side only | `Auth` in `src/lib/auth/types.ts`, exported from `src/lib/auth/index.ts` |
| File storage | Supabase Storage (from build step 6) | To come |

Database access is not an adapter: the app uses plain Postgres through `src/lib/server-db.ts`, which works on any host.
