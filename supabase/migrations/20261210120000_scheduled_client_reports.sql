-- ADEROVA PULSE 0040: secure weekly/monthly client report schedules.
create table public.report_schedules (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations(id) on delete cascade,
  frequency text not null check (frequency in ('weekly','monthly')),
  day_of_week smallint check (day_of_week between 1 and 7),
  day_of_month smallint check (day_of_month between 1 and 28),
  send_hour smallint not null default 9 check (send_hour between 0 and 23),
  timezone text not null default 'Africa/Lagos',
  enabled boolean not null default true,
  next_run_at timestamptz not null,
  last_run_at timestamptz,
  locked_until timestamptz,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((frequency = 'weekly' and day_of_week is not null and day_of_month is null)
      or (frequency = 'monthly' and day_of_month is not null and day_of_week is null))
);
create index report_schedules_due_idx on public.report_schedules(next_run_at)
  where enabled = true;
create unique index report_schedules_one_frequency_per_client on public.report_schedules(client_org_id, frequency);

create table public.report_schedule_recipients (
  schedule_id uuid not null references public.report_schedules(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (schedule_id, user_id)
);

create table public.report_schedule_runs (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.report_schedules(id) on delete cascade,
  period_from date not null,
  period_to date not null,
  status text not null default 'sending' check (status in ('sending','sent','partial','failed')),
  recipients_count integer not null default 0,
  sent_count integer not null default 0,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  check (period_from <= period_to)
);
create index report_schedule_runs_history_idx on public.report_schedule_runs(schedule_id, started_at desc);

alter table public.report_schedules enable row level security;
alter table public.report_schedule_recipients enable row level security;
alter table public.report_schedule_runs enable row level security;
revoke all on public.report_schedules, public.report_schedule_recipients, public.report_schedule_runs from anon;
grant select, insert, update, delete on public.report_schedules to authenticated;
grant select, insert, delete on public.report_schedule_recipients to authenticated;
grant select on public.report_schedule_runs to authenticated;
grant all on public.report_schedules, public.report_schedule_recipients, public.report_schedule_runs to service_role;

create policy report_schedules_read on public.report_schedules for select to authenticated
  using ((select private.has_client_access(client_org_id)));
create policy report_schedules_insert on public.report_schedules for insert to authenticated
  with check ((select private.agency_role()) in ('agency_owner','agency_admin') or (select private.is_client_owner(client_org_id)));
create policy report_schedules_update on public.report_schedules for update to authenticated
  using ((select private.agency_role()) in ('agency_owner','agency_admin') or (select private.is_client_owner(client_org_id)))
  with check ((select private.agency_role()) in ('agency_owner','agency_admin') or (select private.is_client_owner(client_org_id)));
create policy report_schedules_delete on public.report_schedules for delete to authenticated
  using ((select private.agency_role()) in ('agency_owner','agency_admin') or (select private.is_client_owner(client_org_id)));

create policy report_schedule_recipients_read on public.report_schedule_recipients for select to authenticated
  using (exists (select 1 from public.report_schedules s where s.id = schedule_id and private.has_client_access(s.client_org_id)));
create policy report_schedule_recipients_insert on public.report_schedule_recipients for insert to authenticated
  with check (exists (select 1 from public.report_schedules s where s.id = schedule_id
    and (private.agency_role() in ('agency_owner','agency_admin') or private.is_client_owner(s.client_org_id))));
create policy report_schedule_recipients_delete on public.report_schedule_recipients for delete to authenticated
  using (exists (select 1 from public.report_schedules s where s.id = schedule_id
    and (private.agency_role() in ('agency_owner','agency_admin') or private.is_client_owner(s.client_org_id))));
create policy report_schedule_runs_read on public.report_schedule_runs for select to authenticated
  using (exists (select 1 from public.report_schedules s where s.id = schedule_id and private.has_client_access(s.client_org_id)));

create or replace function private.validate_report_schedule_recipient()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_client uuid;
begin
  select client_org_id into v_client from public.report_schedules where id = new.schedule_id;
  if v_client is null then raise exception 'Report schedule not found'; end if;
  if not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = v_client and m.user_id = new.user_id and m.status = 'active'
    union all
    select 1 from public.agency_client_assignments a
    where a.client_org_id = v_client and a.user_id = new.user_id
  ) then raise exception 'Recipients must be active workspace members or assigned agency staff'; end if;
  return new;
end;
$$;
revoke all on function private.validate_report_schedule_recipient() from public, anon, authenticated;
create trigger report_schedule_recipient_validate before insert or update on public.report_schedule_recipients
  for each row execute function private.validate_report_schedule_recipient();

create or replace function public.claim_due_report_schedules(p_limit integer default 10)
returns table(schedule_id uuid, client_org_id uuid, frequency text, day_of_week smallint, day_of_month smallint, send_hour smallint, timezone text, recipient_ids uuid[])
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select s.id from public.report_schedules s
    where s.enabled and s.next_run_at <= now()
      and (s.locked_until is null or s.locked_until < now())
    order by s.next_run_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit,10),25))
  ), claimed as (
    update public.report_schedules s set locked_until = now() + interval '20 minutes', updated_at = now()
    from due where s.id = due.id
    returning s.id, s.client_org_id, s.frequency, s.day_of_week, s.day_of_month, s.send_hour, s.timezone
  )
  select c.id, c.client_org_id, c.frequency, c.day_of_week, c.day_of_month, c.send_hour, c.timezone,
    coalesce(array_agg(r.user_id) filter (where r.user_id is not null), '{}'::uuid[])
  from claimed c left join public.report_schedule_recipients r on r.schedule_id = c.id
  group by c.id, c.client_org_id, c.frequency, c.timezone;
end;
$$;
revoke all on function public.claim_due_report_schedules(integer) from public, anon, authenticated;
grant execute on function public.claim_due_report_schedules(integer) to service_role;

create or replace function public.is_report_schedule_worker_secret(p_secret text)
returns boolean language sql security definer set search_path = pg_catalog, vault as $$
  select p_secret is not null and length(p_secret) >= 32 and exists (
    select 1 from vault.decrypted_secrets where name = 'aderova_report_schedule_secret' and decrypted_secret = p_secret
  );
$$;
revoke all on function public.is_report_schedule_worker_secret(text) from public, anon, authenticated;
grant execute on function public.is_report_schedule_worker_secret(text) to service_role;

do $$ begin
  if not exists (select 1 from vault.secrets where name = 'aderova_report_schedule_secret') then
    perform vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text,
      'aderova_report_schedule_secret', 'Private authorization token for scheduled Aderova Pulse client reports.');
  end if;
end $$;

select cron.schedule('aderova-pulse-report-scheduler','0 * * * *',$$
  select net.http_post(
    url := 'https://atdpobwfhzravvkcsdxc.supabase.co/functions/v1/report-scheduler',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-report-schedule-secret',(select decrypted_secret from vault.decrypted_secrets where name='aderova_report_schedule_secret')),
    body := '{"mode":"scheduled"}'::jsonb,
    timeout_milliseconds := 120000
  );
$$);
select cron.alter_job((select jobid from cron.job where jobname='aderova-pulse-report-scheduler'), active := false);
