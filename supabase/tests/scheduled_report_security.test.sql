-- Scheduled report security assertions. Run after scheduled report migrations.
do $$
begin
  if not (select relrowsecurity from pg_class where oid='public.report_schedules'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.report_schedule_recipients'::regclass)
    or not (select relrowsecurity from pg_class where oid='public.report_schedule_runs'::regclass) then
    raise exception 'All scheduled report tables must have RLS enabled';
  end if;
  if has_table_privilege('anon','public.report_schedules','select')
    or has_table_privilege('anon','public.report_schedule_recipients','select')
    or has_table_privilege('anon','public.report_schedule_runs','select') then
    raise exception 'Anonymous users must not read report schedules or history';
  end if;
  if has_table_privilege('authenticated','public.report_schedule_runs','insert')
    or has_table_privilege('authenticated','public.report_schedule_runs','update')
    or has_table_privilege('authenticated','public.report_schedule_runs','delete') then
    raise exception 'Browser users must not write scheduled report delivery history';
  end if;
  if has_function_privilege('anon','public.claim_due_report_schedules(integer)','execute')
    or has_function_privilege('authenticated','public.claim_due_report_schedules(integer)','execute') then
    raise exception 'Only service_role may claim due report schedules';
  end if;
  if not has_function_privilege('service_role','public.claim_due_report_schedules(integer)','execute') then
    raise exception 'service_role must be able to claim report schedules';
  end if;
  if not exists(select 1 from vault.secrets where name='aderova_report_schedule_secret') then
    raise exception 'Vault-held report scheduler secret is missing';
  end if;
  if not exists(select 1 from cron.job where jobname='aderova-pulse-report-scheduler' and not active) then
    raise exception 'Report scheduler cron must remain paused until OneSignal is configured';
  end if;
end $$;
