-- Read-only privilege assertions for the provider sync pipeline.
do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.ad_sync_runs'::regclass) then raise exception 'sync run RLS is disabled'; end if;
  if has_table_privilege('authenticated','public.ad_sync_runs','insert') then raise exception 'browser can insert sync runs'; end if;
  if has_table_privilege('anon','public.ad_sync_runs','select') then raise exception 'anonymous can read sync history'; end if;
  if not has_table_privilege('authenticated','public.ad_sync_runs','select') then raise exception 'authenticated cannot read permitted sync history'; end if;
  if not has_table_privilege('service_role','public.ad_sync_runs','insert') then raise exception 'service role cannot write sync history'; end if;
  if has_column_privilege('authenticated','public.ad_platform_connections','token_ciphertext','select') then raise exception 'encrypted access tokens are exposed'; end if;
  if has_column_privilege('authenticated','public.ad_platform_connections','refresh_ciphertext','select') then raise exception 'encrypted refresh tokens are exposed'; end if;
  if not exists(select 1 from pg_indexes where schemaname='public' and indexname='campaigns_provider_external_unique') then raise exception 'campaign external id uniqueness missing'; end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='campaigns' and column_name='last_synced_at') then raise exception 'campaign sync timestamp missing'; end if;
end $$;
