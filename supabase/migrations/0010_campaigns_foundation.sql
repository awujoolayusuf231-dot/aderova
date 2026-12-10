-- ADEROVA PULSE 0010: ad accounts, campaigns, daily metrics, timeline, import batches (Phase 2.3)
create type public.ad_platform as enum ('meta', 'tiktok', 'google', 'other');
create type public.campaign_objective as enum ('awareness', 'traffic', 'engagement', 'leads', 'sales', 'app_installs', 'other');
create type public.campaign_status as enum ('draft', 'active', 'paused', 'completed', 'archived');
create type public.budget_type as enum ('daily', 'lifetime');
create type public.metric_source as enum ('manual', 'csv', 'api');
create type public.connection_type as enum ('manual', 'api');
create type public.ad_account_status as enum ('active', 'paused', 'closed');
create type public.event_visibility as enum ('internal', 'client');
create type public.campaign_event_type as enum ('created', 'note', 'status_change', 'budget_change');

create table public.ad_accounts (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  platform public.ad_platform not null,
  name text not null check (char_length(btrim(name)) between 2 and 160),
  external_account_id text,
  status public.ad_account_status not null default 'active',
  connection public.connection_type not null default 'manual',
  notes text check (notes is null or char_length(notes) <= 2000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index ad_accounts_external_unique on public.ad_accounts (client_org_id, platform, external_account_id) where external_account_id is not null;
create index ad_accounts_client_idx on public.ad_accounts (client_org_id);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  ad_account_id uuid references public.ad_accounts (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 200),
  platform public.ad_platform not null,
  objective public.campaign_objective not null default 'other',
  status public.campaign_status not null default 'draft',
  budget_amount numeric(14, 2) check (budget_amount is null or budget_amount >= 0),
  budget_type public.budget_type,
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  start_date date,
  end_date date,
  notes text check (notes is null or char_length(notes) <= 4000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date),
  check ((budget_amount is null) = (budget_type is null))
);
create unique index campaigns_name_unique on public.campaigns (client_org_id, lower(name));
create index campaigns_client_status_idx on public.campaigns (client_org_id, status);
create index campaigns_ad_account_idx on public.campaigns (ad_account_id);

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  kind text not null default 'campaign_metrics',
  filename text,
  row_count integer not null,
  inserted_count integer not null,
  updated_count integer not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index import_batches_client_idx on public.import_batches (client_org_id, created_at desc);

-- Platform-reported figures only. They are NOT confirmed sales; CRM leads and orders arrive in later phases.
create table public.campaign_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  metric_date date not null,
  spend numeric(14, 2) not null default 0 check (spend >= 0),
  impressions bigint not null default 0 check (impressions >= 0),
  reach bigint not null default 0 check (reach >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  platform_leads integer not null default 0 check (platform_leads >= 0),
  platform_conversions integer not null default 0 check (platform_conversions >= 0),
  platform_conversion_value numeric(14, 2) not null default 0 check (platform_conversion_value >= 0),
  source public.metric_source not null default 'manual',
  import_batch_id uuid references public.import_batches (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, metric_date)
);
create index campaign_metrics_client_date_idx on public.campaign_daily_metrics (client_org_id, metric_date);
create index campaign_metrics_campaign_date_idx on public.campaign_daily_metrics (campaign_id, metric_date);

create table public.campaign_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  event_type public.campaign_event_type not null default 'note',
  body text not null check (char_length(body) between 1 and 2000),
  visibility public.event_visibility not null default 'internal',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index campaign_events_campaign_idx on public.campaign_events (campaign_id, created_at desc);

create trigger set_updated_at before update on public.ad_accounts for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.campaigns for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.campaign_daily_metrics for each row execute function private.set_updated_at();

create function private.can_write_module(p_org uuid, p_module text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case coalesce(private.agency_role()::text, '')
    when 'agency_owner' then exists (select 1 from public.organizations o where o.id = p_org and o.type = 'client')
    when 'agency_admin' then private.is_assigned(p_org)
    when 'agency_staff' then
      private.is_assigned(p_org)
      and coalesce((
        select m.module_permissions ->> p_module
        from public.organization_memberships m
        where m.user_id = (select auth.uid()) and m.organization_id = private.agency_org_id()
      ), '') = 'true'
    else false
  end
$$;

create function private.write_audit(p_org uuid, p_action text, p_entity_type text, p_entity_id text, p_metadata jsonb) returns void
language sql security definer set search_path = ''
as $$
  insert into public.audit_logs (actor_id, organization_id, action, entity_type, entity_id, metadata)
  values ((select auth.uid()), p_org, p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'::jsonb))
$$;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname in ('can_write_module', 'write_audit')
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;

-- Reporting currency is frozen once campaigns exist.
create or replace function private.guard_organizations() returns trigger
language plpgsql set search_path = ''
as $$
declare v_role public.app_role;
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
    return new;
  end if;
  if new.base_currency is distinct from old.base_currency
     and exists (select 1 from public.campaigns where client_org_id = new.id) then
    raise exception 'reporting currency cannot change after campaigns exist' using errcode = '23514';
  end if;
  if (select auth.uid()) is null then return new; end if;
  if new.type is distinct from old.type or new.created_by is distinct from old.created_by then
    raise exception 'organization type and creator are immutable' using errcode = '42501';
  end if;
  v_role := private.agency_role();
  if v_role is distinct from 'agency_owner' and v_role is distinct from 'agency_admin' then
    if new.slug is distinct from old.slug
       or new.status is distinct from old.status
       or new.base_currency is distinct from old.base_currency then
      raise exception 'only agency owner or admin can change slug, status or base currency' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create function private.guard_campaigns() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_currency char(3);
  v_account_org uuid;
begin
  if tg_op = 'INSERT' then
    select base_currency into v_currency from public.organizations where id = new.client_org_id and type = 'client';
    if v_currency is null then raise exception 'client organization not found' using errcode = '23503'; end if;
    new.currency := v_currency;
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  else
    if new.client_org_id <> old.client_org_id then
      raise exception 'a campaign cannot move to another client' using errcode = '42501';
    end if;
    new.currency := old.currency;
    new.created_by := old.created_by;
  end if;
  if new.ad_account_id is not null then
    select client_org_id into v_account_org from public.ad_accounts where id = new.ad_account_id;
    if v_account_org is distinct from new.client_org_id then
      raise exception 'the ad account belongs to a different client' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_campaigns before insert or update on public.campaigns
  for each row execute function private.guard_campaigns();

create function private.guard_ad_accounts() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.organizations where id = new.client_org_id and type = 'client') then
    raise exception 'client organization not found' using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and new.client_org_id <> old.client_org_id then
    raise exception 'an ad account cannot move to another client' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  return new;
end;
$$;
create trigger guard_ad_accounts before insert or update on public.ad_accounts
  for each row execute function private.guard_ad_accounts();

create function private.guard_metrics() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    select client_org_id into new.client_org_id from public.campaigns where id = new.campaign_id;
    if new.client_org_id is null then raise exception 'campaign not found' using errcode = '23503'; end if;
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  else
    if new.campaign_id <> old.campaign_id or new.metric_date <> old.metric_date then
      raise exception 'campaign and date cannot be changed' using errcode = '42501';
    end if;
    new.client_org_id := old.client_org_id;
    new.created_by := old.created_by;
  end if;
  if new.metric_date < date '2000-01-01' or new.metric_date > current_date + 1 then
    raise exception 'date must be between 2000-01-01 and tomorrow' using errcode = '23514';
  end if;
  if coalesce(current_setting('app.bulk_import', true), 'off') <> 'on' then
    new.source := 'manual';
    new.import_batch_id := null;
  end if;
  return new;
end;
$$;
create trigger guard_metrics before insert or update on public.campaign_daily_metrics
  for each row execute function private.guard_metrics();

create function private.guard_events() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select client_org_id into new.client_org_id from public.campaigns where id = new.campaign_id;
  if new.client_org_id is null then raise exception 'campaign not found' using errcode = '23503'; end if;
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
    if coalesce(current_setting('app.timeline_internal', true), 'off') <> 'on' then
      new.event_type := 'note';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_events before insert on public.campaign_events
  for each row execute function private.guard_events();

create function private.campaign_timeline() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform set_config('app.timeline_internal', 'on', true);
  if tg_op = 'INSERT' then
    insert into public.campaign_events (campaign_id, client_org_id, event_type, body, visibility)
    values (new.id, new.client_org_id, 'created', 'Campaign created', 'client');
  else
    if new.status is distinct from old.status then
      insert into public.campaign_events (campaign_id, client_org_id, event_type, body, visibility)
      values (new.id, new.client_org_id, 'status_change', format('Status changed from %s to %s', old.status, new.status), 'client');
    end if;
    if new.budget_amount is distinct from old.budget_amount or new.budget_type is distinct from old.budget_type then
      insert into public.campaign_events (campaign_id, client_org_id, event_type, body, visibility)
      values (new.id, new.client_org_id, 'budget_change',
              format('Budget changed from %s to %s', coalesce(old.budget_amount::text, 'none'), coalesce(new.budget_amount::text, 'none')), 'internal');
    end if;
  end if;
  perform set_config('app.timeline_internal', 'off', true);
  return null;
end;
$$;
create trigger campaign_timeline after insert or update on public.campaigns
  for each row execute function private.campaign_timeline();

create or replace function private.audit_row_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_org uuid;
begin
  if tg_table_name = 'campaign_daily_metrics' and coalesce(current_setting('app.bulk_import', true), 'off') = 'on' then
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old) - 'token_hash'; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new) - 'token_hash'; end if;
  if tg_op = 'UPDATE' and (v_new - 'updated_at') = (v_old - 'updated_at') then return null; end if;
  v_row := coalesce(v_new, v_old);
  v_org := case tg_table_name
    when 'organizations' then (v_row ->> 'id')::uuid
    else (coalesce(v_row ->> 'client_org_id', v_row ->> 'organization_id'))::uuid
  end;
  insert into public.audit_logs (actor_id, organization_id, action, entity_type, entity_id, changes)
  values ((select auth.uid()), v_org, lower(tg_op), tg_table_name, v_row ->> 'id',
          jsonb_build_object('old', v_old, 'new', v_new));
  return null;
end;
$$;
create trigger audit_ad_accounts after insert or update or delete on public.ad_accounts
  for each row execute function private.audit_row_change();
create trigger audit_campaigns after insert or update or delete on public.campaigns
  for each row execute function private.audit_row_change();
create trigger audit_metrics after insert or update or delete on public.campaign_daily_metrics
  for each row execute function private.audit_row_change();
create trigger audit_import_batches after insert on public.import_batches
  for each row execute function private.audit_row_change();

alter table public.ad_accounts enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_daily_metrics enable row level security;
alter table public.campaign_events enable row level security;
alter table public.import_batches enable row level security;

revoke all on public.ad_accounts, public.campaigns, public.campaign_daily_metrics, public.campaign_events, public.import_batches from anon, authenticated;
grant select, insert, update, delete on public.ad_accounts, public.campaigns, public.campaign_daily_metrics to authenticated;
grant select, insert on public.campaign_events, public.import_batches to authenticated;

create policy ad_accounts_select on public.ad_accounts for select to authenticated
using ((select private.agency_role()) is not null and (select private.can_access_module(client_org_id, 'campaigns')));
create policy ad_accounts_insert on public.ad_accounts for insert to authenticated
with check ((select private.can_manage_client(client_org_id)));
create policy ad_accounts_update on public.ad_accounts for update to authenticated
using ((select private.can_manage_client(client_org_id))) with check ((select private.can_manage_client(client_org_id)));
create policy ad_accounts_delete on public.ad_accounts for delete to authenticated
using ((select private.can_manage_client(client_org_id)));

create policy campaigns_select on public.campaigns for select to authenticated
using (
  (select private.can_access_module(client_org_id, 'campaigns'))
  and (status <> 'draft' or (select private.agency_role()) is not null)
);
create policy campaigns_insert on public.campaigns for insert to authenticated
with check ((select private.can_write_module(client_org_id, 'campaigns')));
create policy campaigns_update on public.campaigns for update to authenticated
using ((select private.can_write_module(client_org_id, 'campaigns')))
with check ((select private.can_write_module(client_org_id, 'campaigns')));
create policy campaigns_delete on public.campaigns for delete to authenticated
using ((select private.can_manage_client(client_org_id)));

create policy metrics_select on public.campaign_daily_metrics for select to authenticated
using (
  (select private.can_access_module(client_org_id, 'campaigns'))
  and ((select private.agency_role()) is not null
       or exists (select 1 from public.campaigns c where c.id = campaign_id and c.status <> 'draft'))
);
create policy metrics_insert on public.campaign_daily_metrics for insert to authenticated
with check ((select private.can_write_module(client_org_id, 'campaigns')));
create policy metrics_update on public.campaign_daily_metrics for update to authenticated
using ((select private.can_write_module(client_org_id, 'campaigns')))
with check ((select private.can_write_module(client_org_id, 'campaigns')));
create policy metrics_delete on public.campaign_daily_metrics for delete to authenticated
using ((select private.can_write_module(client_org_id, 'campaigns')));

create policy events_select on public.campaign_events for select to authenticated
using (
  (select private.can_access_module(client_org_id, 'campaigns'))
  and ((select private.agency_role()) is not null or visibility = 'client')
);
create policy events_insert on public.campaign_events for insert to authenticated
with check ((select private.can_write_module(client_org_id, 'campaigns')));

create policy import_batches_select on public.import_batches for select to authenticated
using ((select private.can_write_module(client_org_id, 'campaigns')));
create policy import_batches_insert on public.import_batches for insert to authenticated
with check ((select private.can_write_module(client_org_id, 'campaigns')));
