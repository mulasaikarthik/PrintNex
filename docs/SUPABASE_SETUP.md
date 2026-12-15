# Supabase setup (Stage 2)

Follow these steps once per environment (development, production). About 15
minutes. Nothing here needs Docker or the Supabase CLI.

## 1. Create the project

1. <https://supabase.com/dashboard> > **New project**.
2. Region: **South Asia (Mumbai)** (closest to Indian shops).
3. Save the database password somewhere safe. PrintNex does not need it.

## 2. Run the migrations, in this order

**SQL Editor > New query**, paste each file's full contents, **Run**, one file
at a time:

1. `supabase/migrations/20261214120000_stage2_schema.sql`
2. `supabase/migrations/20261214120100_stage2_rls.sql`
3. `supabase/migrations/20261214120200_stage2_functions.sql`
4. `supabase/migrations/20261214120300_stage2_storage.sql`

Each must finish with "Success. No rows returned". If one fails, stop and fix
it before running the next. (With the Supabase CLI instead:
`supabase link --project-ref <ref>` then `supabase db push`.)

## 3. Auth settings

**Authentication > Sign In / Providers > Email**:

- Enable Email provider: **on**
- Confirm email: **on**
- Minimum password length: **8**
- (Optional) Leaked password protection: on (paid plans)

## 4. URL configuration

**Authentication > URL Configuration**:

- Site URL: your website, e.g. `https://printnex.example` (no trailing slash).
  For local development: `http://localhost:3000`.
- Redirect URLs, add both (the `**` lets the `?next=...` part through):
  - `https://printnex.example/auth/confirm**`
  - `http://localhost:3000/auth/confirm**`

## 5. Email templates

**Authentication > Emails > Templates**. Replace the link in each template so it
uses the token-hash flow handled by `apps/web/app/auth/confirm/route.ts`:

- **Confirm signup**:
  ```html
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/account">Confirm your email</a>
  ```
- **Reset password**:
  ```html
  <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password">Reset your password</a>
  ```

The desktop app's "Forgot password" and "Create account" open the website, so
they use the same templates.

## 6. SMTP (before real customers)

Supabase's built-in mailer allows only a few emails per hour and is for
testing. **Authentication > Emails > SMTP Settings**: add a provider (e.g.
Amazon SES, Resend, Postmark) with a sender on your own domain.

## 7. Keys into the apps

**Project Settings > API** (or **API Keys**). Copy the **Project URL** and the
**anon / publishable** key. Do **not** copy the service role / secret key into
either app; Stage 2 does not use it.

`apps/web/.env.local` (from `apps/web/.env.example`):

```
NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

`apps/desktop/.env` (from `apps/desktop/.env.example`), read at build time:

```
PRINTNEX_SUPABASE_URL=https://<ref>.supabase.co
PRINTNEX_SUPABASE_ANON_KEY=<anon key>
PRINTNEX_WEB_URL=http://localhost:3000
```

Both apps refuse a secret key (`sb_secret_...` or a JWT whose role is not
`anon`): the website stops with an error and the desktop build fails. Restart the
desktop app after changing `.env` (`npm run desktop:start` rebuilds it). On a hosting provider (e.g. Vercel) set the same
`NEXT_PUBLIC_*` variables in its dashboard.

## 8. Check it

1. **Table Editor**: all 12 tables show "RLS enabled".
2. **Storage**: bucket `job-files` exists and is **Private**.
3. **Database > Functions**: `complete_shop_onboarding`, `register_device`,
   `record_print_attempt` and the others are listed.
4. Website: `npm run web:dev`, open <http://localhost:3000>, sign up at `/signup`, click the email link, you
   land on `/account`.
5. Desktop: sign in with the same account, complete onboarding, the Overview
   shows "Free trial: 14 days left" and the Online indicator.
6. Optional, on any PostgreSQL 15+: `supabase/tests/rls_test.sql` (see
   `supabase/tests/README.md`) runs the isolation and trial checks.

## Run locally on Windows

Node.js 22.13 or newer. In PowerShell, from the repository folder:

```powershell
npm install
copy apps\web\.env.example apps\web\.env.local      # then fill in
copy apps\desktop\.env.example apps\desktop\.env    # then fill in
npm run web:dev          # website at http://localhost:3000 (leave running)
npm run desktop:start    # in a second window: builds and opens the app
```

`.env.local` and `.env` are ignored by git; never commit them.
