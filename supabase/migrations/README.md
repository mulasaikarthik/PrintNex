# Supabase migrations

Run these in this order. Each file is plain SQL and runs once.

| # | File | What it creates |
| --- | --- | --- |
| 1 | `20261214120000_stage2_schema.sql` | `private` schema, enums, the 12 tables (`profiles`, `shops`, `shop_members`, `devices`, `printers`, `pricing_rules`, `subscriptions`, `payments`, `print_jobs`, `job_files`, `print_attempts`, `audit_logs`), foreign keys, check constraints, indexes, triggers (profile on sign-up, per-shop job numbers, `updated_at`) |
| 2 | `20261214120100_stage2_rls.sql` | Authorization helpers (`private.is_shop_member`, `has_shop_role`, `require_shop_role`, `shop_has_service`), privileges (everything revoked from `anon`/`authenticated`, then exact grants), RLS enabled and policies on every table |
| 3 | `20261214120200_stage2_functions.sql` | RPC functions: `complete_shop_onboarding`, `register_device`, `device_heartbeat`, `revoke_device`, `sync_printers`, `select_shop_printer`, `approve_print_job`, `reject_print_job`, `record_print_attempt`, `get_revenue_summary`, `get_public_shop` |
| 4 | `20261214120300_stage2_storage.sql` | Private storage bucket `job-files` (100 MB, PDF/JPEG/PNG) and its read policy |

## Rules the database enforces

- **Tenant isolation.** Every shop table has `shop_id`. Composite foreign keys
  (`(job_id, shop_id)`, `(device_id, shop_id)`, ...) make it impossible to link
  a row to another shop's parent. RLS lets a user read only rows of shops they
  are a member of.
- **No trusted client ids.** Functions take the user from `auth.uid()` and check
  membership and role before using any `shop_id`, `device_id` or `job_id`.
- **Writes go through functions.** Clients can update only a few columns
  directly (shop details, prices, profile name/phone), owner-only. Status
  changes, subscriptions, payments and audit logs cannot be written by clients.
- **One shop per account** (`unique (owner_id)`), **one active device per shop**
  (partial unique index).
- **One trial per account.** `complete_shop_onboarding` creates shop, owner
  membership, default prices and the 14-day trial in one transaction, and sets
  `profiles.trial_claimed_at`, which clients cannot change. Running it again
  returns the existing shop; reinstalling the app changes nothing.

## Tests

`supabase/tests/rls_test.sql` checks all of the above against a real
PostgreSQL. See `supabase/tests/README.md`.
