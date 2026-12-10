-- ADEROVA PULSE 0035: OneSignal email and web-push delivery queue.
-- Existing in-app notification rows remain the source of truth. Email and push are opt-in.

alter table public.notification_preferences
  add column if not exists email_enabled boolean not null default false,
  add column if not exists push_enabled boolean not null default false;

create table if not exists public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  channel text not null check (channel in ('email','push')),
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','skipped')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  onesignal_message_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (notification_id, channel)
);
create index if not exists notification_deliveries_pending_idx
  on public.notification_deliveries(status, next_attempt_at, created_at)
  where status in ('pending','sending');

alter table public.notification_deliveries enable row level security;
revoke all on public.notification_deliveries from anon, authenticated;
grant all on public.notification_deliveries to service_role;

create or replace function private.enqueue_onesignal_notification_delivery()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.notification_deliveries(notification_id, user_id, channel)
  select new.id, new.user_id, channel_name
  from (values ('email'::text), ('push'::text)) as channels(channel_name)
  where exists (
    select 1 from public.notification_preferences p
    where p.user_id = new.user_id and p.category = new.category
      and case channels.channel_name
        when 'email' then p.email_enabled
        when 'push' then p.push_enabled
        else false
      end
  )
  on conflict (notification_id, channel) do nothing;
  return new;
end;
$$;
revoke all on function private.enqueue_onesignal_notification_delivery() from public, anon, authenticated;
drop trigger if exists notifications_enqueue_onesignal_delivery on public.notifications;
create trigger notifications_enqueue_onesignal_delivery
  after insert on public.notifications
  for each row execute function private.enqueue_onesignal_notification_delivery();

create or replace function public.claim_onesignal_notification_deliveries(p_limit integer default 25)
returns table (
  delivery_id uuid,
  user_id uuid,
  channel text,
  title text,
  body text,
  category text,
  entity_id uuid,
  email text,
  channel_enabled boolean,
  attempts integer
)
language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with picked as (
    select d.id
    from public.notification_deliveries d
    where d.attempts < 5
      and ((d.status = 'pending' and d.next_attempt_at <= now())
        or (d.status = 'sending' and d.updated_at < now() - interval '15 minutes'))
    order by d.next_attempt_at, d.created_at
    for update skip locked
    limit greatest(1, least(coalesce(p_limit,25),25))
  ), claimed as (
    update public.notification_deliveries d
      set status = 'sending', attempts = d.attempts + 1, updated_at = now(), last_error = null
    from picked
    where d.id = picked.id
    returning d.id, d.notification_id, d.user_id, d.channel, d.attempts
  )
  select c.id, c.user_id, c.channel, n.title, n.body, n.category, n.entity_id,
    pr.email,
    coalesce(case c.channel when 'email' then pref.email_enabled when 'push' then pref.push_enabled else false end, false),
    c.attempts
  from claimed c
  join public.notifications n on n.id = c.notification_id
  join public.profiles pr on pr.id = c.user_id
  left join public.notification_preferences pref
    on pref.user_id = c.user_id and pref.category = n.category;
end;
$$;
revoke all on function public.claim_onesignal_notification_deliveries(integer) from public, anon, authenticated;
grant execute on function public.claim_onesignal_notification_deliveries(integer) to service_role;

create or replace function public.is_onesignal_dispatch_secret(p_secret text)
returns boolean language sql security definer set search_path = pg_catalog, vault
as $$
  select p_secret is not null and length(p_secret) >= 32 and exists (
    select 1 from vault.decrypted_secrets
    where name = 'aderova_onesignal_dispatch_secret' and decrypted_secret = p_secret
  );
$$;
revoke all on function public.is_onesignal_dispatch_secret(text) from public, anon, authenticated;
grant execute on function public.is_onesignal_dispatch_secret(text) to service_role;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'aderova_onesignal_dispatch_secret') then
    perform vault.create_secret(gen_random_uuid()::text || gen_random_uuid()::text,
      'aderova_onesignal_dispatch_secret',
      'Private authorization token used only by the scheduled OneSignal notification delivery worker.');
  end if;
end;
$$;

select cron.schedule('aderova-pulse-onesignal-dispatch','* * * * *',$$
  select net.http_post(
    url := 'https://atdpobwfhzravvkcsdxc.supabase.co/functions/v1/onesignal-dispatch',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-onesignal-dispatch-secret',(select decrypted_secret from vault.decrypted_secrets where name='aderova_onesignal_dispatch_secret')),
    body := '{"mode":"scheduled"}'::jsonb,
    timeout_milliseconds := 120000
  );
$$);

-- Keep the worker paused until the OneSignal App ID and REST API key are configured as Edge Function secrets.
select cron.alter_job((select jobid from cron.job where jobname='aderova-pulse-onesignal-dispatch'), active := false);
