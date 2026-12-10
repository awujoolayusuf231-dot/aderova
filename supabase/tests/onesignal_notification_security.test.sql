-- OneSignal notification delivery security assertions. Run against a migrated project.
do $$
declare
  v_rls boolean;
begin
  select c.relrowsecurity into v_rls
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='notification_deliveries';
  if v_rls is distinct from true then raise exception 'notification_deliveries must have RLS enabled'; end if;

  if has_table_privilege('anon','public.notification_deliveries','select')
    or has_table_privilege('authenticated','public.notification_deliveries','select') then
    raise exception 'notification_deliveries must not be readable by browser roles';
  end if;
  if has_table_privilege('anon','public.notification_deliveries','insert')
    or has_table_privilege('authenticated','public.notification_deliveries','insert') then
    raise exception 'notification_deliveries must not be writable by browser roles';
  end if;

  if has_function_privilege('anon','public.claim_onesignal_notification_deliveries(integer)','execute')
    or has_function_privilege('authenticated','public.claim_onesignal_notification_deliveries(integer)','execute') then
    raise exception 'Only service_role may claim OneSignal delivery rows';
  end if;
  if has_function_privilege('anon','public.is_onesignal_dispatch_secret(text)','execute')
    or has_function_privilege('authenticated','public.is_onesignal_dispatch_secret(text)','execute') then
    raise exception 'Browser roles must not validate the OneSignal worker secret';
  end if;
  if not has_function_privilege('service_role','public.claim_onesignal_notification_deliveries(integer)','execute')
    or not has_function_privilege('service_role','public.is_onesignal_dispatch_secret(text)','execute') then
    raise exception 'service_role must be able to run the OneSignal worker';
  end if;

  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='notification_preferences' and column_name='email_enabled')
    or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='notification_preferences' and column_name='push_enabled') then
    raise exception 'Email and push preferences are missing';
  end if;
  if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='notifications' and column_name='in_app_visible') then
    raise exception 'In-app visibility flag is missing';
  end if;

  if not exists(select 1 from vault.secrets where name='aderova_onesignal_dispatch_secret') then
    raise exception 'Vault-held OneSignal dispatch secret is missing';
  end if;
  if not exists(select 1 from cron.job where jobname='aderova-pulse-onesignal-dispatch' and not active) then
    raise exception 'OneSignal cron should remain paused until provider credentials are configured';
  end if;
end $$;
