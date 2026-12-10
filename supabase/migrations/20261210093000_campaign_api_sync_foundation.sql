-- ADEROVA PULSE: provider campaign synchronization and run history.
alter table public.campaigns add column if not exists external_campaign_id text;
alter table public.campaigns add column if not exists last_synced_at timestamptz;
create unique index if not exists campaigns_provider_external_unique
  on public.campaigns (client_org_id, platform, external_campaign_id)
  where external_campaign_id is not null;

create table if not exists public.ad_sync_runs (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null references public.ad_platform_connections(id) on delete cascade,
  platform public.ad_platform not null check (platform in ('meta','tiktok','google')),
  status text not null default 'running' check (status in ('running','success','partial','failed')),
  campaigns_seen integer not null default 0,
  metrics_written integer not null default 0,
  error_message text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists ad_sync_runs_client_started_idx on public.ad_sync_runs(client_org_id, started_at desc);
alter table public.ad_sync_runs enable row level security;
revoke all on public.ad_sync_runs from public, anon, authenticated;
grant select on public.ad_sync_runs to authenticated;
create policy ad_sync_runs_read on public.ad_sync_runs for select to authenticated
using ((select private.agency_role()) is not null and (select private.can_access_module(client_org_id,'campaigns')));
