-- Keep scheduled Edge Function work within a conservative request window.
select cron.schedule(
  'aderova-pulse-hourly-ads-sync',
  '0 * * * *',
  $$
    select net.http_post(
      url := 'https://atdpobwfhzravvkcsdxc.supabase.co/functions/v1/ads-sync',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-ads-sync-cron-secret', (
          select decrypted_secret from vault.decrypted_secrets
          where name = 'aderova_ads_sync_cron_secret'
        )
      ),
      body := '{"mode":"scheduled"}'::jsonb,
      timeout_milliseconds := 120000
    );
  $$
);
