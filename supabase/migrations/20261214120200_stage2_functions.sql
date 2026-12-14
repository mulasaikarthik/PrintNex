-- PrintNex Stage 2, migration 3 of 4: functions called by the apps (RPC).
--
-- Every function is SECURITY DEFINER with an empty search_path, takes the user
-- from auth.uid() (never from a parameter), and checks shop membership with
-- private.require_shop_role() before touching shop data. A shop_id or
-- device_id passed in is only ever used after that check.
--
-- Keep in sync with packages/shared/src/constants.ts:
--   TRIAL_DAYS = 14, MONTHLY_PRICE_INR = 250 (25000 paise)

-- ---------------------------------------------------------------------------
-- Onboarding: shop + owner membership + default pricing + trial, atomically.
-- ---------------------------------------------------------------------------
create function public.complete_shop_onboarding(
  p_name text,
  p_phone text,
  p_address_line text,
  p_city text,
  p_state text,
  p_pincode text,
  p_bw_price_paise integer,
  p_color_price_paise integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_shop public.shops%rowtype;
  v_sub public.subscriptions%rowtype;
  v_now timestamptz := now();
  v_trial boolean;
begin
  if v_uid is null then
    raise exception 'Sign in first.' using errcode = '28000';
  end if;
  if p_bw_price_paise is null or p_color_price_paise is null
     or p_bw_price_paise not between 0 and 100000 or p_color_price_paise not between 0 and 100000 then
    raise exception 'Prices must be between ₹0 and ₹1000 per page.' using errcode = '22023';
  end if;

  -- Lock the profile so two onboarding calls for the same account run one after the other.
  select * into v_profile from public.profiles where id = v_uid for update;
  if not found then
    insert into public.profiles (id) values (v_uid) returning * into v_profile;
  end if;

  -- Already onboarded: return the existing shop. Never starts a second trial.
  select * into v_shop from public.shops where owner_id = v_uid;
  if found then
    select * into v_sub from public.subscriptions where shop_id = v_shop.id;
    return jsonb_build_object(
      'shop_id', v_shop.id, 'created', false, 'trial_started', false,
      'subscription_status', v_sub.status, 'trial_ends_at', v_sub.trial_ends_at
    );
  end if;

  insert into public.shops (owner_id, name, phone, address_line, city, state, pincode, onboarding_completed_at)
  values (v_uid, btrim(p_name), btrim(p_phone), btrim(coalesce(p_address_line, '')), btrim(p_city), btrim(p_state),
          btrim(p_pincode), v_now)
  returning * into v_shop;

  insert into public.shop_members (shop_id, user_id, role) values (v_shop.id, v_uid, 'owner');

  insert into public.pricing_rules (shop_id, color_mode, two_sided, price_per_page_paise) values
    (v_shop.id, 'grayscale', false, p_bw_price_paise),
    (v_shop.id, 'grayscale', true, p_bw_price_paise),
    (v_shop.id, 'color', false, p_color_price_paise),
    (v_shop.id, 'color', true, p_color_price_paise);

  -- One free trial per account, ever.
  v_trial := v_profile.trial_claimed_at is null;
  if v_trial then
    update public.profiles set trial_claimed_at = v_now where id = v_uid;
    insert into public.subscriptions (shop_id, status, price_paise, trial_started_at, trial_ends_at)
    values (v_shop.id, 'trialing', 25000, v_now, v_now + interval '14 days')
    returning * into v_sub;
  else
    insert into public.subscriptions (shop_id, status, price_paise)
    values (v_shop.id, 'expired', 25000)
    returning * into v_sub;
  end if;

  perform private.audit(v_shop.id, 'shop.onboarded', 'shops', v_shop.id,
    jsonb_build_object('trial_started', v_trial));

  return jsonb_build_object(
    'shop_id', v_shop.id, 'created', true, 'trial_started', v_trial,
    'subscription_status', v_sub.status, 'trial_ends_at', v_sub.trial_ends_at
  );
end $$;

-- ---------------------------------------------------------------------------
-- Devices: one active printing device per shop.
-- ---------------------------------------------------------------------------
create function public.register_device(
  p_installation_id text,
  p_name text,
  p_platform text,
  p_app_version text,
  p_replace_active boolean default false
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_shop_id uuid;
  v_active public.devices%rowtype;
  v_device public.devices%rowtype;
begin
  select m.shop_id into v_shop_id from public.shop_members m
   where m.user_id = v_uid and m.role = 'owner' limit 1;
  perform private.require_shop_role(v_shop_id, array['owner']::public.shop_role[]);

  -- Serialise registrations for this shop.
  perform 1 from public.shops where id = v_shop_id for update;

  select * into v_active from public.devices where shop_id = v_shop_id and status = 'active';
  if found and v_active.installation_id = p_installation_id then
    update public.devices
       set name = btrim(p_name), platform = p_platform, app_version = p_app_version, last_seen_at = now()
     where id = v_active.id
    returning * into v_device;
    return jsonb_build_object('result', 'existing', 'device_id', v_device.id);
  end if;

  if found then
    if not coalesce(p_replace_active, false) then
      return jsonb_build_object(
        'result', 'conflict',
        'active_device', jsonb_build_object('name', v_active.name, 'last_seen_at', v_active.last_seen_at)
      );
    end if;
    update public.devices set status = 'revoked', revoked_at = now() where id = v_active.id;
    update public.printers set is_selected = false where device_id = v_active.id;
    perform private.audit(v_shop_id, 'device.revoked', 'devices', v_active.id, jsonb_build_object('reason', 'replaced'));
  end if;

  insert into public.devices (shop_id, registered_by, installation_id, name, platform, app_version)
  values (v_shop_id, v_uid, p_installation_id, btrim(p_name), p_platform, p_app_version)
  returning * into v_device;
  perform private.audit(v_shop_id, 'device.registered', 'devices', v_device.id,
    jsonb_build_object('name', v_device.name, 'platform', v_device.platform));

  return jsonb_build_object('result', case when v_active.id is null then 'registered' else 'replaced' end, 'device_id', v_device.id);
end $$;

-- Returns 'active' or 'revoked' and records that the device is online.
create function public.device_heartbeat(p_device_id uuid, p_app_version text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_device public.devices%rowtype;
begin
  select * into v_device from public.devices where id = p_device_id;
  if not found then
    raise exception 'This PC is not registered.' using errcode = 'P0002';
  end if;
  perform private.require_shop_role(v_device.shop_id, array['owner', 'staff']::public.shop_role[]);
  if v_device.status = 'active' then
    update public.devices set last_seen_at = now(), app_version = left(coalesce(p_app_version, app_version), 32)
     where id = p_device_id;
  end if;
  return v_device.status::text;
end $$;

create function public.revoke_device(p_device_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_device public.devices%rowtype;
begin
  select * into v_device from public.devices where id = p_device_id;
  if not found then
    raise exception 'Device not found.' using errcode = 'P0002';
  end if;
  perform private.require_shop_role(v_device.shop_id, array['owner']::public.shop_role[]);
  if v_device.status = 'active' then
    update public.devices set status = 'revoked', revoked_at = now() where id = p_device_id;
    update public.printers set is_selected = false where device_id = p_device_id;
    perform private.audit(v_device.shop_id, 'device.revoked', 'devices', p_device_id, '{}'::jsonb);
  end if;
end $$;

-- Looks up an active device the caller may use. Raises otherwise.
create function private.require_active_device(p_device_id uuid) returns public.devices
language plpgsql stable security definer set search_path = '' as $$
declare
  v_device public.devices%rowtype;
begin
  select * into v_device from public.devices where id = p_device_id;
  if not found then
    raise exception 'This PC is not registered.' using errcode = 'P0002';
  end if;
  perform private.require_shop_role(v_device.shop_id, array['owner', 'staff']::public.shop_role[]);
  if v_device.status <> 'active' then
    raise exception 'This PC is no longer the shop''s printing device. Register it again in Settings.' using errcode = '42501';
  end if;
  return v_device;
end $$;

-- ---------------------------------------------------------------------------
-- Printers reported by the device.
-- p_printers: [{"system_name": "...", "display_name": "...", "is_os_default": bool, "status_text": "..."|null}]
-- ---------------------------------------------------------------------------
create function public.sync_printers(p_device_id uuid, p_printers jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_device public.devices;
  v_item jsonb;
  v_names text[] := '{}';
begin
  v_device := private.require_active_device(p_device_id);
  if jsonb_typeof(p_printers) <> 'array' or jsonb_array_length(p_printers) > 100 then
    raise exception 'Invalid printer list.' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(p_printers) loop
    if jsonb_typeof(v_item -> 'system_name') <> 'string' or jsonb_typeof(v_item -> 'display_name') <> 'string' then
      raise exception 'Invalid printer entry.' using errcode = '22023';
    end if;
    insert into public.printers (shop_id, device_id, system_name, display_name, is_os_default, status_text, is_present, last_seen_at)
    values (
      v_device.shop_id, v_device.id, v_item ->> 'system_name', v_item ->> 'display_name',
      coalesce((v_item ->> 'is_os_default')::boolean, false), left(v_item ->> 'status_text', 200), true, now()
    )
    on conflict (device_id, system_name) do update
      set display_name = excluded.display_name, is_os_default = excluded.is_os_default,
          status_text = excluded.status_text, is_present = true, last_seen_at = now();
    v_names := v_names || (v_item ->> 'system_name');
  end loop;
  update public.printers set is_present = false
   where device_id = v_device.id and not (system_name = any (v_names));
end $$;

create function public.select_shop_printer(p_printer_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_printer public.printers%rowtype;
begin
  select * into v_printer from public.printers where id = p_printer_id;
  if not found then
    raise exception 'Printer not found.' using errcode = 'P0002';
  end if;
  perform private.require_active_device(v_printer.device_id);
  update public.printers set is_selected = false where shop_id = v_printer.shop_id and is_selected and id <> p_printer_id;
  update public.printers set is_selected = true where id = p_printer_id;
  perform private.audit(v_printer.shop_id, 'printer.selected', 'printers', p_printer_id,
    jsonb_build_object('system_name', v_printer.system_name));
end $$;

-- ---------------------------------------------------------------------------
-- Print queue
-- ---------------------------------------------------------------------------
create function public.approve_print_job(p_job_id uuid) returns public.print_jobs
language plpgsql security definer set search_path = '' as $$
declare
  v_job public.print_jobs%rowtype;
  v_uid uuid;
begin
  select * into v_job from public.print_jobs where id = p_job_id for update;
  if not found then
    raise exception 'Print request not found.' using errcode = 'P0002';
  end if;
  v_uid := private.require_shop_role(v_job.shop_id, array['owner', 'staff']::public.shop_role[]);
  if v_job.status <> 'pending_approval' then
    raise exception 'This request is already %.', replace(v_job.status::text, '_', ' ') using errcode = '55000';
  end if;
  if not private.shop_has_service(v_job.shop_id) then
    raise exception 'Your free trial or subscription has ended. Renew to approve print requests.' using errcode = '42501';
  end if;
  update public.print_jobs
     set status = 'approved', approved_by = v_uid, approved_at = now()
   where id = p_job_id
  returning * into v_job;
  perform private.audit(v_job.shop_id, 'job.approved', 'print_jobs', p_job_id, '{}'::jsonb);
  return v_job;
end $$;

create function public.reject_print_job(p_job_id uuid, p_reason text) returns public.print_jobs
language plpgsql security definer set search_path = '' as $$
declare
  v_job public.print_jobs%rowtype;
begin
  select * into v_job from public.print_jobs where id = p_job_id for update;
  if not found then
    raise exception 'Print request not found.' using errcode = 'P0002';
  end if;
  perform private.require_shop_role(v_job.shop_id, array['owner', 'staff']::public.shop_role[]);
  if v_job.status not in ('pending_approval', 'approved') then
    raise exception 'Only waiting or approved requests can be rejected.' using errcode = '55000';
  end if;
  update public.print_jobs
     set status = 'rejected', rejected_reason = left(nullif(btrim(p_reason), ''), 300)
   where id = p_job_id
  returning * into v_job;
  perform private.audit(v_job.shop_id, 'job.rejected', 'print_jobs', p_job_id, '{}'::jsonb);
  return v_job;
end $$;

-- Mirrors TRANSITIONS in packages/shared/src/attempts.ts.
create function private.attempt_transition_ok(p_from public.print_attempt_state, p_to public.print_attempt_state)
returns boolean language sql immutable set search_path = '' as $$
  select p_from = p_to or (p_from, p_to) in (
    ('preparing'::public.print_attempt_state, 'sending'::public.print_attempt_state),
    ('preparing', 'failed'),
    ('sending', 'spooled'), ('sending', 'uncertain'),
    ('spooled', 'confirmed_printed'), ('spooled', 'confirmed_not_printed'),
    ('uncertain', 'confirmed_printed'), ('uncertain', 'confirmed_not_printed')
  );
$$;

-- The desktop reports settled outcomes of a customer job. "preparing" and
-- "sending" stay on the PC. The job status follows the attempt:
--   spooled -> spooled, uncertain -> needs_check, confirmed_printed -> completed,
--   failed / confirmed_not_printed -> approved (can be printed again by the operator).
create function public.record_print_attempt(
  p_device_id uuid,
  p_job_id uuid,
  p_local_attempt_id text,
  p_state public.print_attempt_state,
  p_printer_name text,
  p_page_count integer,
  p_copies integer,
  p_detail text
) returns public.print_attempts
language plpgsql security definer set search_path = '' as $$
declare
  v_device public.devices;
  v_job public.print_jobs%rowtype;
  v_attempt public.print_attempts%rowtype;
  v_job_status public.print_job_status;
begin
  v_device := private.require_active_device(p_device_id);
  if p_state in ('preparing', 'sending') then
    raise exception 'Only settled print outcomes are recorded.' using errcode = '22023';
  end if;

  select * into v_job from public.print_jobs where id = p_job_id and shop_id = v_device.shop_id for update;
  if not found then
    raise exception 'Print request not found.' using errcode = 'P0002';
  end if;

  select * into v_attempt from public.print_attempts
   where device_id = p_device_id and local_attempt_id = p_local_attempt_id for update;

  if found then
    if v_attempt.job_id is distinct from p_job_id then
      raise exception 'Attempt belongs to a different request.' using errcode = '22023';
    end if;
    if not private.attempt_transition_ok(v_attempt.state, p_state) then
      raise exception 'Cannot change a print attempt from % to %.', v_attempt.state, p_state using errcode = '55000';
    end if;
    update public.print_attempts
       set state = p_state, detail = left(coalesce(p_detail, ''), 1000), page_count = greatest(0, least(300, coalesce(p_page_count, 0)))
     where id = v_attempt.id
    returning * into v_attempt;
  else
    if v_job.status not in ('approved', 'spooled', 'needs_check') then
      raise exception 'This request is not approved for printing.' using errcode = '55000';
    end if;
    insert into public.print_attempts (shop_id, device_id, job_id, local_attempt_id, printer_name, state, detail, page_count, copies)
    values (v_device.shop_id, p_device_id, p_job_id, p_local_attempt_id, p_printer_name, p_state,
            left(coalesce(p_detail, ''), 1000), greatest(0, least(300, coalesce(p_page_count, 0))), p_copies)
    returning * into v_attempt;
  end if;

  if v_job.status not in ('completed', 'rejected', 'cancelled') then
    v_job_status := case p_state
      when 'spooled' then 'spooled'
      when 'uncertain' then 'needs_check'
      when 'confirmed_printed' then 'completed'
      else 'approved'
    end;
    update public.print_jobs
       set status = v_job_status,
           completed_at = case when v_job_status = 'completed' then now() else completed_at end,
           last_error = case when p_state = 'failed' then left(p_detail, 1000) else null end
     where id = p_job_id;
  end if;

  perform private.audit(v_device.shop_id, 'job.attempt_' || p_state::text, 'print_jobs', p_job_id,
    jsonb_build_object('attempt', v_attempt.id, 'printer', p_printer_name));
  return v_attempt;
end $$;

-- ---------------------------------------------------------------------------
-- Revenue from completed jobs, grouped by day in the shop's time zone.
-- ---------------------------------------------------------------------------
create function public.get_revenue_summary(p_shop_id uuid, p_days integer)
returns table (day date, jobs integer, pages integer, amount_paise bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
begin
  perform private.require_shop_role(p_shop_id, array['owner']::public.shop_role[]);
  if p_days is null or p_days not between 1 and 366 then
    raise exception 'Choose between 1 and 366 days.' using errcode = '22023';
  end if;
  select s.timezone into v_tz from public.shops s where s.id = p_shop_id;
  return query
    select (j.completed_at at time zone v_tz)::date as day,
           count(*)::integer,
           coalesce(sum(coalesce(j.page_count, 0) * j.copies), 0)::integer,
           coalesce(sum(j.amount_paise), 0)::bigint
      from public.print_jobs j
     where j.shop_id = p_shop_id
       and j.status = 'completed'
       and j.completed_at >= ((now() at time zone v_tz)::date - (p_days - 1)) at time zone v_tz
     group by 1
     order by 1;
end $$;

-- ---------------------------------------------------------------------------
-- Public lookup for the QR landing page. Returns only display fields.
-- ---------------------------------------------------------------------------
create function public.get_public_shop(p_code text)
returns table (name text, city text, is_accepting_jobs boolean)
language sql stable security definer set search_path = '' as $$
  select s.name, s.city, s.is_accepting_jobs
    from public.shops s
   where p_code ~ '^[a-z0-9]{8,32}$' and s.public_code = p_code;
$$;

-- ---------------------------------------------------------------------------
-- Execute privileges: nothing by default, then exactly what each role needs.
-- ---------------------------------------------------------------------------
revoke all on function
  public.complete_shop_onboarding(text, text, text, text, text, text, integer, integer),
  public.register_device(text, text, text, text, boolean),
  public.device_heartbeat(uuid, text),
  public.revoke_device(uuid),
  public.sync_printers(uuid, jsonb),
  public.select_shop_printer(uuid),
  public.approve_print_job(uuid),
  public.reject_print_job(uuid, text),
  public.record_print_attempt(uuid, uuid, text, public.print_attempt_state, text, integer, integer, text),
  public.get_revenue_summary(uuid, integer),
  public.get_public_shop(text)
from public, anon, authenticated;

grant execute on function
  public.complete_shop_onboarding(text, text, text, text, text, text, integer, integer),
  public.register_device(text, text, text, text, boolean),
  public.device_heartbeat(uuid, text),
  public.revoke_device(uuid),
  public.sync_printers(uuid, jsonb),
  public.select_shop_printer(uuid),
  public.approve_print_job(uuid),
  public.reject_print_job(uuid, text),
  public.record_print_attempt(uuid, uuid, text, public.print_attempt_state, text, integer, integer, text),
  public.get_revenue_summary(uuid, integer)
to authenticated;

grant execute on function public.get_public_shop(text) to anon, authenticated;

-- Private helpers are only for policies and the functions above.
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_shop_member(uuid) to authenticated;
grant execute on function private.has_shop_role(uuid, public.shop_role[]) to authenticated;
