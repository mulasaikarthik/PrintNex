-- Tenant isolation, RLS and RPC tests for the Stage 2 migrations.
-- Run against a database prepared by local_bootstrap.sql + Supabase Auth +
-- the migrations (see supabase/tests/README.md). Everything runs in one
-- transaction that is rolled back, so the test can be repeated.
\set ON_ERROR_STOP 1
\set QUIET 1
begin;

create function pg_temp.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'FAILED: %', p_msg; end if;
  raise notice 'ok - %', p_msg;
end $$;

-- Runs p_sql and passes only if it fails with the given SQLSTATE.
create function pg_temp.fails(p_sql text, p_state text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_state then
      raise notice 'ok - % (% %)', p_msg, sqlstate, sqlerrm;
      return;
    end if;
    raise exception 'FAILED: % (expected %, got % %)', p_msg, p_state, sqlstate, sqlerrm;
  end;
  raise exception 'FAILED: % (statement succeeded)', p_msg;
end $$;

create function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;

create function pg_temp.as_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;

grant execute on all functions in schema pg_temp to public;

-- Two independent shop owners.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'alice@example.test', '{"full_name":"Alice"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'bob@example.test', '{"full_name":"Bob"}', now(), now());

select pg_temp.ok((select count(*) = 2 from public.profiles where id in ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002')),
  'profiles are created by the auth.users trigger');
select pg_temp.ok((select full_name = 'Alice' from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  'profile copies full_name from sign-up metadata');

-- ---------------------------------------------------------------------------
-- Onboarding
-- ---------------------------------------------------------------------------
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
create temp table r_alice as
  select public.complete_shop_onboarding('Alice Prints', '+91 98765 43210', 'MG Road', 'Bengaluru', 'Karnataka', '560001', 200, 1000) as r;
select pg_temp.ok((select (r ->> 'created')::boolean and (r ->> 'trial_started')::boolean and r ->> 'subscription_status' = 'trialing' from r_alice),
  'first onboarding creates shop and starts trial');
select pg_temp.ok((select count(*) = 1 from public.shops), 'owner sees exactly one shop');
select pg_temp.ok((select count(*) = 4 from public.pricing_rules), 'four default pricing rules created');
select pg_temp.ok((select count(*) = 1 from public.shop_members where role = 'owner'), 'owner membership created');
select pg_temp.ok((select trial_ends_at - trial_started_at = interval '14 days' from public.subscriptions), 'trial lasts 14 days');
select pg_temp.ok((select price_paise = 25000 from public.subscriptions), 'price is 25000 paise (Rs 250)');
select pg_temp.ok((select trial_claimed_at is not null from public.profiles), 'trial claim recorded on profile');

create temp table r_again as
  select public.complete_shop_onboarding('Other Name', '9876543210', '', 'Pune', 'Maharashtra', '411001', 100, 500) as r;
select pg_temp.ok((select not (r ->> 'created')::boolean and not (r ->> 'trial_started')::boolean from r_again),
  'repeating onboarding returns the existing shop without a new trial');
select pg_temp.ok((select count(*) = 1 and min(name) = 'Alice Prints' from public.shops), 'repeat onboarding changes nothing');


-- ---------------------------------------------------------------------------
-- Direct writes the client must not be able to do
-- ---------------------------------------------------------------------------
select pg_temp.fails($$ update public.subscriptions set trial_ends_at = now() + interval '1 year' $$, '42501', 'owner cannot extend the trial');
select pg_temp.fails($$ update public.profiles set trial_claimed_at = null $$, '42501', 'owner cannot reset the trial claim');
select pg_temp.fails($$ insert into public.shops (owner_id, name, phone, city, state, pincode) values (auth.uid(), 'Second', '9876543210', 'Pune', 'MH', '411001') $$, '42501', 'no direct shop inserts');
select pg_temp.fails($$ insert into public.subscriptions (shop_id, status, price_paise) select id, 'active', 0 from public.shops $$, '42501', 'no direct subscription inserts');
select pg_temp.fails($$ insert into public.print_jobs (shop_id) select id from public.shops $$, '42501', 'no direct job inserts');
select pg_temp.fails($$ delete from public.shops $$, '42501', 'no shop deletes');
select pg_temp.fails($$ update public.shops set owner_id = 'bbbbbbbb-0000-0000-0000-000000000002' $$, '42501', 'owner_id is not updatable');
select pg_temp.fails($$ insert into public.audit_logs (action) values ('x.y') $$, '42501', 'no direct audit inserts');
select pg_temp.fails($$ select private.audit(null, 'x.y', null, null) $$, '42501', 'private audit helper not callable');
update public.shops set name = 'Alice Print Hub';
select pg_temp.ok((select name = 'Alice Print Hub' from public.shops), 'owner can rename the shop');
update public.pricing_rules set price_per_page_paise = 300 where color_mode = 'grayscale';
select pg_temp.ok((select count(*) = 2 from public.pricing_rules where price_per_page_paise = 300), 'owner can edit prices');

-- ---------------------------------------------------------------------------
-- Second tenant
-- ---------------------------------------------------------------------------
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.fails($$ select public.complete_shop_onboarding('X', '1', '', 'A', 'B', '000000', 1, 1) $$, '23514', 'invalid shop details rejected by constraints');
select public.complete_shop_onboarding('Bob Xerox', '9123456780', '', 'Chennai', 'Tamil Nadu', '600001', 150, 800);
select pg_temp.ok((select count(*) = 1 and min(name) = 'Bob Xerox' from public.shops), 'Bob sees only his shop');
select pg_temp.ok((select count(*) = 4 from public.pricing_rules), 'Bob sees only his pricing rules');
select pg_temp.ok((select count(*) = 1 from public.subscriptions), 'Bob sees only his subscription');
select pg_temp.ok((select count(*) = 1 from public.shop_members), 'Bob sees only his memberships');

reset role;
create temp table ids as
  select (select id from public.shops where owner_id = 'aaaaaaaa-0000-0000-0000-000000000001') as alice_shop,
         (select id from public.shops where owner_id = 'bbbbbbbb-0000-0000-0000-000000000002') as bob_shop;
grant select on ids to public;

select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002');
update public.shops set name = 'Hacked' where id = (select alice_shop from ids);
update public.pricing_rules set price_per_page_paise = 0 where shop_id = (select alice_shop from ids);
reset role;
select pg_temp.ok((select name = 'Alice Print Hub' from public.shops where id = (select alice_shop from ids)), 'Bob cannot rename Alice''s shop');
select pg_temp.ok((select count(*) = 0 from public.pricing_rules where shop_id = (select alice_shop from ids) and price_per_page_paise = 0), 'Bob cannot change Alice''s prices');

-- ---------------------------------------------------------------------------
-- Anonymous visitors
-- ---------------------------------------------------------------------------
select pg_temp.as_anon();
select pg_temp.fails($$ select * from public.shops $$, '42501', 'anon cannot read shops');
select pg_temp.fails($$ select * from public.print_jobs $$, '42501', 'anon cannot read jobs');
select pg_temp.fails($$ select public.complete_shop_onboarding('A shop', '9876543210', '', 'Pune', 'MH', '411001', 1, 1) $$, '42501', 'anon cannot onboard');
reset role;
create temp table codes as select public_code from public.shops where id = (select alice_shop from ids);
grant select on codes to public;
select pg_temp.as_anon();
select pg_temp.ok((select name = 'Alice Print Hub' from public.get_public_shop((select public_code from codes))), 'anon can look up a shop by its QR code');
select pg_temp.ok((select count(*) = 0 from public.get_public_shop('not-a-code')), 'bad codes return nothing');

-- ---------------------------------------------------------------------------
-- Devices: one active device per shop
-- ---------------------------------------------------------------------------
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
create temp table d1 as select public.register_device(repeat('a', 32), 'Counter PC', 'win32', '0.2.0') as r;
select pg_temp.ok((select r ->> 'result' = 'registered' from d1), 'first device registers');
select pg_temp.ok((select public.register_device(repeat('a', 32), 'Counter PC', 'win32', '0.2.1') ->> 'result' = 'existing'), 'reinstall on the same PC reuses the device');
select pg_temp.ok((select public.register_device(repeat('b', 32), 'Back office', 'win32', '0.2.0') ->> 'result' = 'conflict'), 'second PC is refused without confirmation');
select pg_temp.ok((select count(*) = 1 from public.devices where status = 'active'), 'still one active device');
create temp table d2 as select public.register_device(repeat('b', 32), 'Back office', 'win32', '0.2.0', true) as r;
select pg_temp.ok((select r ->> 'result' = 'replaced' from d2), 'replacing revokes the old device');
select pg_temp.ok((select count(*) = 1 from public.devices where status = 'active' and installation_id = repeat('b', 32)), 'only the new device is active');
select pg_temp.ok((select public.device_heartbeat((select (r ->> 'device_id')::uuid from d1), '0.2.0') = 'revoked'), 'old device learns it was revoked');
select pg_temp.fails($$ select public.sync_printers((select (r ->> 'device_id')::uuid from d1), '[]') $$, '42501', 'revoked device cannot sync printers');

select public.sync_printers((select (r ->> 'device_id')::uuid from d2),
  '[{"system_name":"HP_LaserJet","display_name":"HP LaserJet","is_os_default":true,"status_text":"Idle"},
    {"system_name":"Epson_L3150","display_name":"Epson L3150","is_os_default":false,"status_text":null}]');
select pg_temp.ok((select count(*) = 2 from public.printers where is_present), 'printers synced');
select public.sync_printers((select (r ->> 'device_id')::uuid from d2), '[{"system_name":"HP_LaserJet","display_name":"HP LaserJet","is_os_default":true}]');
select pg_temp.ok((select count(*) = 1 from public.printers where is_present), 'missing printer marked not present');
select public.select_shop_printer((select id from public.printers where system_name = 'HP_LaserJet'));
select public.select_shop_printer((select id from public.printers where system_name = 'Epson_L3150'));
select pg_temp.ok((select count(*) = 1 and min(system_name) = 'Epson_L3150' from public.printers where is_selected), 'one selected printer per shop');
select pg_temp.fails($$ select public.sync_printers((select (r ->> 'device_id')::uuid from d2), '{"a":1}') $$, '22023', 'printer list must be an array');

reset role;
create temp table dev as select (r ->> 'device_id')::uuid as id from d2;
grant select on dev to public;
select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.ok((select count(*) = 0 from public.devices), 'Bob sees no devices of Alice');
select pg_temp.fails($$ select public.device_heartbeat((select id from dev), 'x') $$, '42501', 'Bob cannot heartbeat Alice''s device');
select pg_temp.fails($$ select public.sync_printers((select id from dev), '[]') $$, '42501', 'Bob cannot sync printers into Alice''s shop');
select pg_temp.fails($$ select public.revoke_device((select id from dev)) $$, '42501', 'Bob cannot revoke Alice''s device');

-- ---------------------------------------------------------------------------
-- Jobs and files (inserted as the service role would in Stage 3)
-- ---------------------------------------------------------------------------
reset role;
insert into public.print_jobs (shop_id, customer_name, copies, color_mode, page_count, amount_paise)
select alice_shop, 'Ravi', 2, 'grayscale', 3, 1800 from ids;
insert into public.print_jobs (shop_id, customer_name, page_count, amount_paise)
select alice_shop, 'Meena', 1, 300 from ids;
insert into public.print_jobs (shop_id, customer_name, page_count)
select bob_shop, 'Kumar', 1 from ids;
select pg_temp.ok((select array_agg(job_number order by job_number) = '{1,2}' from public.print_jobs where shop_id = (select alice_shop from ids)), 'job numbers count per shop');
select pg_temp.ok((select job_number = 1 from public.print_jobs where shop_id = (select bob_shop from ids)), 'other shop starts at 1');

create temp table jobs as
  select (select id from public.print_jobs where customer_name = 'Ravi') as j1,
         (select id from public.print_jobs where customer_name = 'Meena') as j2,
         (select id from public.print_jobs where customer_name = 'Kumar') as jb;
grant select on jobs to public;

select pg_temp.fails($$ insert into public.job_files (shop_id, job_id, storage_path, original_name, mime_type, size_bytes, sha256)
  select bob_shop, (select j1 from jobs), bob_shop || '/' || (select j1 from jobs) || '/f', 'a.pdf', 'application/pdf', 10, repeat('a', 64) from ids $$,
  '23503', 'a file cannot link a job of another shop');
select pg_temp.fails($$ insert into public.job_files (shop_id, job_id, storage_path, original_name, mime_type, size_bytes, sha256)
  select alice_shop, (select j1 from jobs), bob_shop || '/x/f', 'a.pdf', 'application/pdf', 10, repeat('a', 64) from ids $$,
  '23514', 'storage path must start with the file''s shop and job');
select pg_temp.fails($$ insert into public.job_files (shop_id, job_id, storage_path, original_name, mime_type, size_bytes, sha256)
  select alice_shop, (select j1 from jobs), alice_shop || '/' || (select j1 from jobs) || '/f', 'a.exe', 'application/x-msdownload', 10, repeat('a', 64) from ids $$,
  '23514', 'only PDF, JPEG and PNG files');
insert into public.job_files (shop_id, job_id, storage_path, original_name, mime_type, size_bytes, sha256, page_count)
select alice_shop, (select j1 from jobs), alice_shop || '/' || (select j1 from jobs) || '/f1', 'notes.pdf', 'application/pdf', 1000, repeat('a', 64), 3 from ids;
insert into storage.objects (bucket_id, name) select 'job-files', alice_shop || '/' || (select j1 from jobs) || '/f1' from ids;
insert into storage.objects (bucket_id, name) values ('job-files', 'not-a-uuid/x/y');

select pg_temp.as_user('bbbbbbbb-0000-0000-0000-000000000002');
select pg_temp.ok((select count(*) = 1 from public.print_jobs), 'Bob sees only his own jobs');
select pg_temp.ok((select count(*) = 0 from public.job_files), 'Bob sees no files of Alice');
select pg_temp.ok((select count(*) = 0 from storage.objects), 'Bob cannot read Alice''s stored files');
select pg_temp.fails($$ select public.approve_print_job((select j1 from jobs)) $$, '42501', 'Bob cannot approve Alice''s job');
select pg_temp.fails($$ select public.reject_print_job((select j1 from jobs), 'x') $$, '42501', 'Bob cannot reject Alice''s job');
select pg_temp.fails($$ select * from public.get_revenue_summary((select alice_shop from ids), 30) $$, '42501', 'Bob cannot read Alice''s revenue');
select pg_temp.ok((select count(*) = 0 from public.audit_logs where shop_id = (select alice_shop from ids)), 'Bob cannot read Alice''s audit log');

select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.ok((select count(*) = 2 from public.print_jobs), 'Alice sees her two jobs');
select pg_temp.ok((select count(*) = 1 from storage.objects), 'Alice can read her shop''s file object only');
select pg_temp.fails($$ select public.record_print_attempt((select id from dev), (select j1 from jobs), repeat('1', 32), 'spooled', 'Epson_L3150', 3, 2, '') $$,
  '55000', 'cannot print a job that is not approved');
select public.approve_print_job((select j1 from jobs));
select pg_temp.ok((select status = 'approved' and approved_by = auth.uid() from public.print_jobs where id = (select j1 from jobs)), 'Alice approves her job');
select pg_temp.fails($$ select public.approve_print_job((select j1 from jobs)) $$, '55000', 'cannot approve twice');
select pg_temp.fails($$ select public.record_print_attempt((select id from dev), (select j1 from jobs), repeat('1', 32), 'sending', 'Epson_L3150', 3, 2, '') $$,
  '22023', 'transient states are not recorded');
select pg_temp.fails($$ select public.record_print_attempt((select id from dev), (select jb from jobs), repeat('1', 32), 'spooled', 'Epson_L3150', 3, 2, '') $$,
  'P0002', 'cannot record an attempt for another shop''s job');

select public.record_print_attempt((select id from dev), (select j1 from jobs), repeat('1', 32), 'spooled', 'Epson_L3150', 3, 2, 'Windows accepted');
select pg_temp.ok((select status = 'spooled' from public.print_jobs where id = (select j1 from jobs)), 'spooled attempt marks job spooled');
select pg_temp.fails($$ select public.record_print_attempt((select id from dev), (select j1 from jobs), repeat('1', 32), 'failed', 'Epson_L3150', 3, 2, '') $$,
  '55000', 'illegal attempt transition rejected');
select public.record_print_attempt((select id from dev), (select j1 from jobs), repeat('1', 32), 'confirmed_printed', 'Epson_L3150', 3, 2, 'ok');
select pg_temp.ok((select status = 'completed' and completed_at is not null from public.print_jobs where id = (select j1 from jobs)), 'confirmed print completes the job');

select public.approve_print_job((select j2 from jobs));
select public.record_print_attempt((select id from dev), (select j2 from jobs), repeat('2', 32), 'uncertain', 'Epson_L3150', 1, 1, 'timeout');
select pg_temp.ok((select status = 'needs_check' from public.print_jobs where id = (select j2 from jobs)), 'uncertain attempt needs an operator check');
select public.record_print_attempt((select id from dev), (select j2 from jobs), repeat('2', 32), 'confirmed_not_printed', 'Epson_L3150', 1, 1, '');
select pg_temp.ok((select status = 'approved' from public.print_jobs where id = (select j2 from jobs)), 'not printed returns the job to approved (no automatic retry)');

select pg_temp.ok((select jobs = 1 and pages = 6 and amount_paise = 1800 from public.get_revenue_summary((select alice_shop from ids), 30)), 'revenue counts completed jobs');
select pg_temp.ok((select count(*) >= 5 from public.audit_logs), 'actions are audited');
select pg_temp.fails($$ update public.print_jobs set status = 'completed' $$, '42501', 'job status changes only through functions');

-- ---------------------------------------------------------------------------
-- Subscription gate and one trial per account
-- ---------------------------------------------------------------------------
reset role;
update public.subscriptions set trial_started_at = now() - interval '20 days', trial_ends_at = now() - interval '6 days'
 where shop_id = (select alice_shop from ids);
insert into public.print_jobs (shop_id, customer_name, page_count) select alice_shop, 'Late', 1 from ids;
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
select pg_temp.fails($$ select public.approve_print_job((select id from public.print_jobs where customer_name = 'Late')) $$, '42501', 'expired trial cannot approve jobs');

-- Even if the shop were deleted (by an administrator), the account cannot get a second trial.
reset role;
delete from public.shops where id = (select alice_shop from ids);
select pg_temp.as_user('aaaaaaaa-0000-0000-0000-000000000001');
create temp table r_new as
  select public.complete_shop_onboarding('Alice Again', '9876543210', '', 'Mysuru', 'Karnataka', '570001', 200, 1000) as r;
select pg_temp.ok((select (r ->> 'created')::boolean and not (r ->> 'trial_started')::boolean and r ->> 'subscription_status' = 'expired' from r_new),
  'a second shop on the same account gets no new trial');

reset role;
rollback;
\echo 'All RLS tests passed.'
