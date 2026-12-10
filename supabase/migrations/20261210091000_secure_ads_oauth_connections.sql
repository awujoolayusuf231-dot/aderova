-- ADEROVA PULSE 0027: secure provider connections and OAuth state.
create table public.ad_platform_connections (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations(id) on delete cascade,
  platform public.ad_platform not null check (platform in ('meta','tiktok','google')),
  provider_identity text,
  account_label text not null default 'Connected account',
  scopes text[] not null default '{}',
  token_ciphertext text not null,
  refresh_ciphertext text,
  token_expires_at timestamptz,
  status text not null default 'connected' check (status in ('connected','expired','error','revoked')),
  last_sync_at timestamptz,
  last_error text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ad_platform_connections_client_idx on public.ad_platform_connections(client_org_id, platform);
create unique index ad_platform_connections_client_platform_identity on public.ad_platform_connections(client_org_id, platform, coalesce(provider_identity,''));
alter table public.ad_platform_connections enable row level security;
revoke all on public.ad_platform_connections from anon, authenticated, public;
grant select (id,client_org_id,platform,provider_identity,account_label,scopes,token_expires_at,status,last_sync_at,last_error,created_by,created_at,updated_at) on public.ad_platform_connections to authenticated;
create policy ad_platform_connections_read on public.ad_platform_connections for select to authenticated using (private.has_client_access(client_org_id));
create trigger ad_platform_connections_updated_at before update on public.ad_platform_connections for each row execute function private.set_updated_at();
alter table public.ad_accounts add column connection_id uuid references public.ad_platform_connections(id) on delete set null;
create index ad_accounts_connection_idx on public.ad_accounts(connection_id);
create table public.ad_oauth_states (
  id uuid primary key default gen_random_uuid(),
  state_hash text not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  client_org_id uuid not null references public.organizations(id) on delete cascade,
  platform public.ad_platform not null check (platform in ('meta','tiktok','google')),
  redirect_uri text not null,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index ad_oauth_states_expiry_idx on public.ad_oauth_states(expires_at);
alter table public.ad_oauth_states enable row level security;
revoke all on public.ad_oauth_states from anon, authenticated, public;
