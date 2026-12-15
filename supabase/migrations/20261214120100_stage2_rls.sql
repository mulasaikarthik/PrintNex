-- PrintNex Stage 2, migration 2 of 4: row level security and privileges.
--
-- Model: a signed-in user sees rows of the shops they are a member of. Most
-- writes go through the security-definer functions in migration 3, which check
-- membership and roles themselves. Direct table writes are limited to a few
-- columns that the owner may edit.

-- ---------------------------------------------------------------------------
-- Authorization helpers (used by policies and functions)
-- ---------------------------------------------------------------------------
create function private.is_shop_member(p_shop_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shop_members m
     where m.shop_id = p_shop_id and m.user_id = (select auth.uid())
  );
$$;

create function private.has_shop_role(p_shop_id uuid, p_roles public.shop_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.shop_members m
     where m.shop_id = p_shop_id and m.user_id = (select auth.uid()) and m.role = any (p_roles)
  );
$$;

-- Raises unless the caller has one of the roles in the shop. Returns the user id.
create function private.require_shop_role(p_shop_id uuid, p_roles public.shop_role[]) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  if p_shop_id is null or not private.has_shop_role(p_shop_id, p_roles) then
    raise exception 'You do not have access to this shop.' using errcode = '42501';
  end if;
  return v_uid;
end $$;

-- Whether the shop may process customer jobs (active trial or paid period).
create function private.shop_has_service(p_shop_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.subscriptions s
     where s.shop_id = p_shop_id
       and (
         (s.status = 'trialing' and s.trial_ends_at > now())
         or (s.status = 'active' and (s.current_period_end is null or s.current_period_end > now()))
       )
  );
$$;

create function private.audit(
  p_shop_id uuid, p_action text, p_target_table text, p_target_id uuid, p_metadata jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (shop_id, actor_id, action, target_table, target_id, metadata)
  values (p_shop_id, auth.uid(), p_action, p_target_table, p_target_id, coalesce(p_metadata, '{}'::jsonb));
$$;

revoke all on all functions in schema private from public;
grant usage on schema private to authenticated;
grant execute on function private.is_shop_member(uuid) to authenticated;
grant execute on function private.has_shop_role(uuid, public.shop_role[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Privileges: start from nothing for the API roles, then grant what is needed.
-- (Supabase grants everything in "public" to anon and authenticated by default.)
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on
  public.profiles, public.shops, public.shop_members, public.devices, public.printers,
  public.pricing_rules, public.subscriptions, public.payments, public.print_jobs,
  public.job_files, public.print_attempts, public.audit_logs
to authenticated;

-- Column-limited updates. Everything else changes only through functions.
grant update (full_name, phone) on public.profiles to authenticated;
grant update (name, phone, address_line, city, state, pincode, is_accepting_jobs) on public.shops to authenticated;
grant update (price_per_page_paise, is_active) on public.pricing_rules to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.devices enable row level security;
alter table public.printers enable row level security;
alter table public.pricing_rules enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.print_jobs enable row level security;
alter table public.job_files enable row level security;
alter table public.print_attempts enable row level security;
alter table public.audit_logs enable row level security;

-- profiles: your own row only
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- shops: members read, owner edits the granted columns
create policy shops_select_member on public.shops for select to authenticated
  using ((select private.is_shop_member(id)));
create policy shops_update_owner on public.shops for update to authenticated
  using ((select private.has_shop_role(id, array['owner']::public.shop_role[])))
  with check ((select private.has_shop_role(id, array['owner']::public.shop_role[])));

create policy shop_members_select on public.shop_members for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy devices_select on public.devices for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy printers_select on public.printers for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy pricing_select on public.pricing_rules for select to authenticated
  using ((select private.is_shop_member(shop_id)));
create policy pricing_update_owner on public.pricing_rules for update to authenticated
  using ((select private.has_shop_role(shop_id, array['owner']::public.shop_role[])))
  with check ((select private.has_shop_role(shop_id, array['owner']::public.shop_role[])));

create policy subscriptions_select on public.subscriptions for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy payments_select_owner on public.payments for select to authenticated
  using ((select private.has_shop_role(shop_id, array['owner']::public.shop_role[])));

create policy print_jobs_select on public.print_jobs for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy job_files_select on public.job_files for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy print_attempts_select on public.print_attempts for select to authenticated
  using ((select private.is_shop_member(shop_id)));

create policy audit_logs_select_owner on public.audit_logs for select to authenticated
  using (shop_id is not null and (select private.has_shop_role(shop_id, array['owner']::public.shop_role[])));
