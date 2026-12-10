-- ADEROVA PULSE 0020: Private client assets bucket with workspace-scoped Storage RLS.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'client-assets', 'client-assets', false, 26214400,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'text/plain', 'text/csv', 'application/zip'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy client_assets_read on storage.objects for select to authenticated
using (
  bucket_id = 'client-assets'
  and (select private.can_access_module(((storage.foldername(name))[1])::uuid, 'assets'))
);
create policy client_assets_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'client-assets'
  and (select private.can_access_module(((storage.foldername(name))[1])::uuid, 'assets'))
);
create policy client_assets_update on storage.objects for update to authenticated
using (
  bucket_id = 'client-assets'
  and (select private.can_access_module(((storage.foldername(name))[1])::uuid, 'assets'))
)
with check (
  bucket_id = 'client-assets'
  and (select private.can_access_module(((storage.foldername(name))[1])::uuid, 'assets'))
);
create policy client_assets_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'client-assets'
  and (
    (select private.can_manage_client(((storage.foldername(name))[1])::uuid))
    or (select private.is_client_owner(((storage.foldername(name))[1])::uuid))
  )
);
