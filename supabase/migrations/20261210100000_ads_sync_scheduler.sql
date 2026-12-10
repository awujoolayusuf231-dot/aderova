-- Aderova Pulse: hourly scheduler with a Vault-backed, non-browser cron secret.
alter table public.ad_platform_connections
  add column if not exists last_attempt_at timestamptz;

alter table public.ad_sync_runs
  add column if not exists trigger_source text not null default 'manual'
  check (trigger_source in ('manual','scheduled'));

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.is_ads_sync_cron_secret(p_secret text)
returns boolean
language sql
security definer
set search_path = pg_catalog, vault
as $$
  select p_secret is not null
    and length(p_secret) >= 32
    and exists (
      select 1
      from vault.decrypted_secrets
      where name = 'aderova_ads_sync_cron_secret'
        and decrypted_secret = p_secret
    );
$$;
revoke all on function public.is_ads_sync_cron_secret(text) from public, anon, authenticated;
grant execute on function public.is_ads_sync_cron_secret(text) to service_role;

-- Create the shared secret only once. It is never returned to the app or stored in plaintext.
do $$
begin
  if not exists (
    select 1 from vault.secrets where name = 'aderova_ads_sync_cron_secret'
  ) then
    perform vault.create_secret(
      gen_random_uuid()::text || gen_random_uuid()::text,
      'aderova_ads_sync_cron_secret',
      'Private authorization token used only by the scheduled Aderova Pulse ads sync job.'
    );
  end if;
end;
$$;

-- Process up to 20 due connections each hour; failed attempts are retried after six hours.
select cron.schedule(
  'aderova-pulse-hourly-ads-sync',
  '0 * * * *',
  $$
    select net.http_post(
      url := 'https://atdpobwfhzravvkcsdxc.supabase.co/functions/v1/ads-sync',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-ads-sync-cron-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'aderova_ads_sync_cron_secret'
        )
      ),
      body := '{"mode":"scheduled"}'::jsonb,
      timeout_milliseconds := 600000
    );
  $$
);
