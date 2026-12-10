-- Run against the test Supabase project with psql or Supabase SQL editor.
do $$
begin
  if not (select relrowsecurity from pg_class where oid = 'public.ad_platform_connections'::regclass) then
    raise exception 'ad_platform_connections must have RLS enabled';
  end if;
  if not has_column_privilege('authenticated', 'public.ad_platform_connections', 'id', 'select') then
    raise exception 'Authenticated users need access to safe connection metadata';
  end if;
  if has_column_privilege('authenticated', 'public.ad_platform_connections', 'token_ciphertext', 'select') then
    raise exception 'Encrypted provider tokens must never be readable by browser users';
  end if;
  if has_column_privilege('authenticated', 'public.ad_platform_connections', 'refresh_ciphertext', 'select') then
    raise exception 'Encrypted refresh tokens must never be readable by browser users';
  end if;
  if has_table_privilege('authenticated', 'public.ad_oauth_states', 'select')
     or has_table_privilege('authenticated', 'public.ad_oauth_states', 'insert') then
    raise exception 'OAuth state must not be accessible to browser users';
  end if;
  if not has_table_privilege('service_role', 'public.ad_oauth_states', 'insert') then
    raise exception 'Edge Function service role needs to create OAuth state';
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public'
      and tablename = 'ad_platform_connections' and policyname = 'ad_platform_connections_read'
      and qual like '%can_access_module%'
  ) then
    raise exception 'Connection metadata must be limited to agency members with campaign module access';
  end if;
end $$;
