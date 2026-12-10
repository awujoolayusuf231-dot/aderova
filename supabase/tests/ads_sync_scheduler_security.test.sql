-- Scheduler authorization and deployment assertions. Run with a privileged test connection.
do $$
begin
  if has_function_privilege('anon','public.is_ads_sync_cron_secret(text)','execute') then
    raise exception 'Anonymous users must not validate the scheduled sync secret';
  end if;
  if has_function_privilege('authenticated','public.is_ads_sync_cron_secret(text)','execute') then
    raise exception 'Authenticated browser users must not validate the scheduled sync secret';
  end if;
  if not has_function_privilege('service_role','public.is_ads_sync_cron_secret(text)','execute') then
    raise exception 'The Edge Function service role must validate scheduled sync authorization';
  end if;
  if not exists (select 1 from vault.secrets where name='aderova_ads_sync_cron_secret') then
    raise exception 'The scheduler authorization secret is missing from Vault';
  end if;
  if not exists (select 1 from cron.job where jobname='aderova-pulse-hourly-ads-sync' and active) then
    raise exception 'The hourly ads synchronization job is not active';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='ad_platform_connections' and column_name='last_attempt_at') then
    raise exception 'Connection retry tracking column is missing';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='ad_sync_runs' and column_name='trigger_source') then
    raise exception 'Sync trigger source tracking is missing';
  end if;
end $$;
