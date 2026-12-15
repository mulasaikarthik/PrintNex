-- PrintNex Stage 2, migration 4 of 4: private storage for customer files.
--
-- Bucket "job-files" is private. Object names are <shop_id>/<job_id>/<file>.
-- Shop members may read their own shop's objects (the desktop app downloads
-- approved files with the owner's session). Nobody can write or delete through
-- the API in Stage 2; customer uploads (Stage 3) go through a Next.js server
-- route that verifies the shop and uses the service role.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('job-files', 'job-files', false, 104857600, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create function private.storage_shop_id(p_name text) returns uuid
language plpgsql immutable set search_path = '' as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when invalid_text_representation then
  return null;
end $$;
revoke all on function private.storage_shop_id(text) from public, anon;
grant execute on function private.storage_shop_id(text) to authenticated;

create policy job_files_member_read on storage.objects for select to authenticated
  using (
    bucket_id = 'job-files'
    and (select private.is_shop_member(private.storage_shop_id(name)))
  );
