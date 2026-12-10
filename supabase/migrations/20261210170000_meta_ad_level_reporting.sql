-- Meta ad-level reporting: ads, ad sets, daily insights and read access.
create table if not exists public.ad_sets (
 id uuid primary key default gen_random_uuid(),
 client_org_id uuid not null references public.organizations(id) on delete cascade,
 ad_account_id uuid not null references public.ad_accounts(id) on delete cascade,
 campaign_id uuid references public.campaigns(id) on delete set null,
 platform text not null default 'meta',
 external_ad_set_id text not null,
 external_campaign_id text,
 name text not null,
 status text not null default 'unknown',
 effective_status text,
 budget_amount numeric,
 budget_type text,
 currency char(3),
 start_time timestamptz,
 end_time timestamptz,
 last_synced_at timestamptz,
 raw_data jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(client_org_id, platform, external_ad_set_id)
);
create table if not exists public.ads (
 id uuid primary key default gen_random_uuid(),
 client_org_id uuid not null references public.organizations(id) on delete cascade,
 ad_account_id uuid not null references public.ad_accounts(id) on delete cascade,
 campaign_id uuid references public.campaigns(id) on delete set null,
 ad_set_id uuid references public.ad_sets(id) on delete set null,
 platform text not null default 'meta',
 external_ad_id text not null,
 external_ad_set_id text,
 external_campaign_id text,
 name text not null,
 status text not null default 'unknown',
 effective_status text,
 creative_name text,
 landing_page_url text,
 last_synced_at timestamptz,
 raw_data jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(client_org_id, platform, external_ad_id)
);
create table if not exists public.ad_daily_metrics (
 id uuid primary key default gen_random_uuid(),
 client_org_id uuid not null references public.organizations(id) on delete cascade,
 ad_id uuid not null references public.ads(id) on delete cascade,
 metric_date date not null,
 spend numeric not null default 0,
 impressions bigint not null default 0,
 reach bigint not null default 0,
 clicks bigint not null default 0,
 landing_page_views bigint not null default 0,
 cost_per_landing_page_view numeric,
 ctr numeric,
 cpc numeric,
 cpm numeric,
 platform_leads numeric not null default 0,
 platform_conversions numeric not null default 0,
 conversion_value numeric not null default 0,
 source text not null default 'api',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(ad_id, metric_date)
);
create index if not exists ad_sets_client_campaign_idx on public.ad_sets(client_org_id,campaign_id);
create index if not exists ads_client_campaign_idx on public.ads(client_org_id,campaign_id);
create index if not exists ad_daily_metrics_client_date_idx on public.ad_daily_metrics(client_org_id,metric_date);
alter table public.ad_sets enable row level security;
alter table public.ads enable row level security;
alter table public.ad_daily_metrics enable row level security;
grant select on public.ad_sets, public.ads, public.ad_daily_metrics to authenticated;
drop policy if exists ad_sets_read on public.ad_sets;
create policy ad_sets_read on public.ad_sets for select to authenticated
using ((select private.agency_role()) is not null and (select private.can_access_module(client_org_id,'campaigns')));
drop policy if exists ads_read on public.ads;
create policy ads_read on public.ads for select to authenticated
using ((select private.agency_role()) is not null and (select private.can_access_module(client_org_id,'campaigns')));
drop policy if exists ad_daily_metrics_read on public.ad_daily_metrics;
create policy ad_daily_metrics_read on public.ad_daily_metrics for select to authenticated
using ((select private.agency_role()) is not null and (select private.can_access_module(client_org_id,'campaigns')));
