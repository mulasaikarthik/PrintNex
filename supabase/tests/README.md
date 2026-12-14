# Database and auth tests (local, no Docker)

These ran during Stage 2 on PostgreSQL 16 with Supabase Auth (GoTrue, built
from source) because Docker images could not be pulled in the build
environment. They do not need a Supabase project.

## RLS and functions (`rls_test.sql`)

```bash
createdb printnex_test
psql -d printnex_test -f supabase/tests/local_bootstrap.sql   # Supabase roles, auth/storage schemas
# Start Supabase Auth (GoTrue) once against this database so it creates auth.*
#   DATABASE_URL=postgres://supabase_auth_admin:auth_admin@127.0.0.1:5432/printnex_test
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -d printnex_test -f "$f"; done
psql -d printnex_test -f supabase/tests/rls_test.sql          # ends with "All RLS tests passed."
```

The test runs in a transaction and rolls back. It signs in as two shop owners
(via `request.jwt.claims`, as PostgREST does) and as `anon`, and checks
onboarding, the single trial, cross-shop reads and writes, device limits,
printer sync, job approval, attempt transitions, revenue, the subscription
gate and storage access.

With the Supabase CLI and Docker you can instead run `supabase start`,
`supabase db reset`, then the last command against port 54322.

## Website auth (`web-auth-check.cjs`)

A Playwright script run against `next start` with Supabase Auth behind a small
proxy at `http://127.0.0.1:54321/auth/v1` and an SMTP sink writing emails as
JSON to `/tmp/smtp/mails`. It covers sign-up, confirmation, sign-in, wrong
password, sign-out, password reset by email, the open-redirect guard and the
CSRF check. It is kept as a record of what was verified; it needs that local
setup to run.
