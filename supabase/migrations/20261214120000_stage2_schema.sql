-- PrintNex Stage 2, migration 1 of 4: tables, constraints, indexes, triggers.
--
-- Money is stored in paise (integer). Every shop-specific table carries
-- shop_id, and composite foreign keys (id, shop_id) make it impossible to link
-- a row to a parent that belongs to a different shop.

create schema if not exists private;
revoke all on schema private from public;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.shop_role as enum ('owner', 'staff');
create type public.device_status as enum ('active', 'revoked');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'expired', 'cancelled');
create type public.payment_status as enum ('created', 'paid', 'failed', 'refunded');
create type public.print_job_status as enum (
  'pending_approval', -- submitted by a customer, waiting for the shop
  'approved',         -- approved, ready to print (also after a failed or "not printed" attempt)
  'spooled',          -- Windows accepted the job; paper not yet confirmed
  'needs_check',      -- outcome unknown: the operator must check the printer
  'completed',        -- operator confirmed the pages printed
  'rejected',
  'cancelled'
);
-- Mirrors AttemptState in packages/shared/src/attempts.ts.
create type public.print_attempt_state as enum (
  'preparing', 'sending', 'spooled', 'failed', 'uncertain', 'confirmed_printed', 'confirmed_not_printed'
);

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- profiles: one per auth user
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 100),
  phone text check (phone is null or phone ~ '^[0-9+ -]{8,16}$'),
  -- Set once, when the account's free trial starts. Never cleared, so the
  -- trial cannot be claimed again by reinstalling or re-running onboarding.
  trial_claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- Create the profile when Supabase Auth creates the user.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 100))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- shops: one per owner account (Stage 2 rule)
-- ---------------------------------------------------------------------------
create table public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  phone text not null check (phone ~ '^[0-9+ -]{8,16}$'),
  address_line text not null default '' check (char_length(address_line) <= 200),
  city text not null check (char_length(btrim(city)) between 2 and 60),
  state text not null check (char_length(btrim(state)) between 2 and 60),
  pincode text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  -- Public, unguessable code used in the shop's QR link (/s/<code>).
  public_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
    check (public_code ~ '^[a-z0-9]{8,32}$'),
  timezone text not null default 'Asia/Kolkata',
  is_accepting_jobs boolean not null default true,
  next_job_number integer not null default 1 check (next_job_number > 0),
  onboarding_completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shops_one_per_owner unique (owner_id)
);
create trigger shops_touch before update on public.shops
  for each row execute function private.touch_updated_at();

create table public.shop_members (
  shop_id uuid not null references public.shops (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.shop_role not null,
  created_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);
create index shop_members_user_idx on public.shop_members (user_id);

-- ---------------------------------------------------------------------------
-- devices: desktop installations. One active device per shop for now.
-- ---------------------------------------------------------------------------
create table public.devices (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  registered_by uuid not null references public.profiles (id),
  -- Random id generated by the desktop app on first start (not a hardware id).
  installation_id text not null check (installation_id ~ '^[a-f0-9]{32}$'),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  platform text not null check (platform in ('win32', 'darwin', 'linux')),
  app_version text not null check (char_length(app_version) <= 32),
  status public.device_status not null default 'active',
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, shop_id),
  check ((status = 'revoked') = (revoked_at is not null))
);
create unique index devices_one_active_per_shop on public.devices (shop_id) where status = 'active';
create index devices_shop_idx on public.devices (shop_id, created_at desc);

-- ---------------------------------------------------------------------------
-- printers: printers reported by a device
-- ---------------------------------------------------------------------------
create table public.printers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  device_id uuid not null,
  system_name text not null check (char_length(system_name) between 1 and 256),
  display_name text not null check (char_length(display_name) between 1 and 256),
  is_os_default boolean not null default false,
  status_text text check (char_length(status_text) <= 200),
  -- false when the device no longer reports it
  is_present boolean not null default true,
  -- the printer the shop uses for customer jobs (one per shop)
  is_selected boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (id, shop_id),
  unique (device_id, system_name),
  foreign key (device_id, shop_id) references public.devices (id, shop_id) on delete cascade
);
create unique index printers_one_selected_per_shop on public.printers (shop_id) where is_selected;
create index printers_shop_idx on public.printers (shop_id);

-- ---------------------------------------------------------------------------
-- pricing_rules: price per printed page side, A4 only for now
-- ---------------------------------------------------------------------------
create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  paper_size text not null default 'A4' check (paper_size = 'A4'),
  color_mode text not null check (color_mode in ('grayscale', 'color')),
  two_sided boolean not null,
  price_per_page_paise integer not null check (price_per_page_paise between 0 and 100000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, paper_size, color_mode, two_sided)
);
create trigger pricing_rules_touch before update on public.pricing_rules
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- subscriptions and payments
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null unique references public.shops (id) on delete cascade,
  plan text not null default 'standard' check (plan = 'standard'),
  status public.subscription_status not null,
  price_paise integer not null check (price_paise >= 0),
  trial_started_at timestamptz,
  trial_ends_at timestamptz,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, shop_id),
  check ((trial_started_at is null) = (trial_ends_at is null)),
  check (trial_ends_at is null or trial_ends_at > trial_started_at),
  check (current_period_end is null or current_period_start is null or current_period_end > current_period_start)
);
create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function private.touch_updated_at();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete restrict,
  subscription_id uuid not null,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  provider text not null check (char_length(provider) between 1 and 40),
  provider_payment_id text not null,
  status public.payment_status not null default 'created',
  paid_at timestamptz,
  period_start timestamptz,
  period_end timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, provider_payment_id),
  foreign key (subscription_id, shop_id) references public.subscriptions (id, shop_id),
  check ((status = 'paid') = (paid_at is not null) or status = 'refunded')
);
create index payments_shop_idx on public.payments (shop_id, created_at desc);

-- ---------------------------------------------------------------------------
-- print jobs, their files, and print attempts
-- ---------------------------------------------------------------------------
create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  job_number integer not null default 0,
  status public.print_job_status not null default 'pending_approval',
  customer_name text check (char_length(customer_name) <= 80),
  customer_phone text check (customer_phone is null or customer_phone ~ '^[0-9+ -]{8,16}$'),
  customer_note text check (char_length(customer_note) <= 500),
  -- Print options: same shape and limits as printOptionsSchema (packages/shared).
  copies integer not null default 1 check (copies between 1 and 99),
  page_range text not null default '' check (char_length(page_range) <= 200 and page_range ~ '^[0-9 ,-]*$'),
  paper_size text not null default 'A4' check (paper_size = 'A4'),
  orientation text not null default 'auto' check (orientation in ('auto', 'portrait', 'landscape')),
  color_mode text not null default 'grayscale' check (color_mode in ('color', 'grayscale')),
  duplex text not null default 'simplex' check (duplex in ('simplex', 'longEdge', 'shortEdge')),
  scaling text not null default 'fit' check (scaling in ('fit', 'actual')),
  page_count integer check (page_count between 1 and 300),
  -- Price for this job at the shop's prices, in paise.
  amount_paise integer check (amount_paise >= 0),
  assigned_printer_id uuid,
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  completed_at timestamptz,
  rejected_reason text check (char_length(rejected_reason) <= 300),
  last_error text check (char_length(last_error) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, shop_id),
  unique (shop_id, job_number),
  foreign key (assigned_printer_id, shop_id) references public.printers (id, shop_id) on delete set null (assigned_printer_id)
);
create index print_jobs_queue_idx on public.print_jobs (shop_id, status, created_at desc);
create index print_jobs_completed_idx on public.print_jobs (shop_id, completed_at) where status = 'completed';
create trigger print_jobs_touch before update on public.print_jobs
  for each row execute function private.touch_updated_at();

-- Per-shop job numbers (1, 2, 3...) shown to customers at the counter.
create function private.assign_job_number() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.shops
     set next_job_number = next_job_number + 1
   where id = new.shop_id
  returning next_job_number - 1 into new.job_number;
  if new.job_number is null then
    raise exception 'Shop % does not exist', new.shop_id using errcode = 'foreign_key_violation';
  end if;
  return new;
end $$;
create trigger print_jobs_number before insert on public.print_jobs
  for each row execute function private.assign_job_number();

create table public.job_files (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  job_id uuid not null,
  -- Object path in the private "job-files" bucket: <shop_id>/<job_id>/<file id>
  storage_path text not null unique check (char_length(storage_path) <= 300),
  original_name text not null check (char_length(original_name) between 1 and 255),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes bigint not null check (size_bytes between 1 and 104857600),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  page_count integer check (page_count between 1 and 300),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (job_id, shop_id) references public.print_jobs (id, shop_id) on delete cascade,
  check (split_part(storage_path, '/', 1) = shop_id::text and split_part(storage_path, '/', 2) = job_id::text)
);
-- One file per print job for now: the desktop prints a job as one attempt chain.
create unique index job_files_one_per_job on public.job_files (job_id);
create index job_files_shop_idx on public.job_files (shop_id);

create table public.print_attempts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  device_id uuid not null,
  job_id uuid,
  -- Id of the attempt in the desktop app's local log (PrintAttempt.id).
  local_attempt_id text not null check (local_attempt_id ~ '^[a-f0-9]{32}$'),
  printer_name text not null check (char_length(printer_name) between 1 and 256),
  state public.print_attempt_state not null,
  detail text not null default '' check (char_length(detail) <= 1000),
  page_count integer not null default 0 check (page_count between 0 and 300),
  copies integer not null check (copies between 1 and 99),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_id, local_attempt_id),
  foreign key (device_id, shop_id) references public.devices (id, shop_id) on delete cascade,
  foreign key (job_id, shop_id) references public.print_jobs (id, shop_id) on delete cascade
);
create index print_attempts_shop_idx on public.print_attempts (shop_id, created_at desc);
create index print_attempts_job_idx on public.print_attempts (job_id) where job_id is not null;
create trigger print_attempts_touch before update on public.print_attempts
  for each row execute function private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- audit_logs: append-only, written by the functions in migration 3
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  shop_id uuid references public.shops (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_table text,
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_shop_idx on public.audit_logs (shop_id, created_at desc);
