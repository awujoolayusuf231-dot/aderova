-- ADEROVA PULSE 0018: privacy-conscious website analytics
create table public.website_tracking_sites (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 2 and 100),
  domain text not null check (domain ~ '^[a-z0-9][a-z0-9.-]*[a-z0-9]$' and position('..' in domain)=0),
  write_key_hash text not null unique,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(client_org_id, domain)
);
create index website_tracking_sites_domain_idx on public.website_tracking_sites(domain) where is_active;

create table public.website_events (
  id bigint generated always as identity primary key,
  site_id uuid not null references public.website_tracking_sites(id) on delete cascade,
  event_id uuid not null,
  visitor_id uuid not null,
  session_id uuid not null,
  event_name text not null default 'page_view' check (event_name in ('page_view','custom')),
  page_url text not null check (char_length(page_url) <= 2048),
  page_path text not null check (char_length(page_path) <= 500),
  page_title text check (page_title is null or char_length(page_title) <= 300),
  referrer text check (referrer is null or char_length(referrer) <= 2048),
  utm_source text check (utm_source is null or char_length(utm_source) <= 200),
  utm_medium text check (utm_medium is null or char_length(utm_medium) <= 200),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) <= 200),
  utm_term text check (utm_term is null or char_length(utm_term) <= 200),
  utm_content text check (utm_content is null or char_length(utm_content) <= 200),
  device_type text not null default 'unknown' check (device_type in ('mobile','tablet','desktop','unknown')),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  unique(site_id,event_id)
);
create index website_events_site_time_idx on public.website_events(site_id, occurred_at desc);
create index website_events_site_session_idx on public.website_events(site_id, session_id, occurred_at);

create trigger website_tracking_sites_updated_at before update on public.website_tracking_sites
for each row execute function private.set_updated_at();

alter table public.website_tracking_sites enable row level security;
alter table public.website_events enable row level security;
revoke all on public.website_tracking_sites, public.website_events from anon, authenticated;
grant select (id, client_org_id, label, domain, is_active, created_at, updated_at) on public.website_tracking_sites to authenticated;
grant select on public.website_events to authenticated;

create policy website_sites_select on public.website_tracking_sites for select to authenticated
using ((select private.can_access_module(client_org_id,'analytics')));
create policy website_events_select on public.website_events for select to authenticated
using (exists (
  select 1 from public.website_tracking_sites s
  where s.id = site_id and private.can_access_module(s.client_org_id,'analytics')
));

create function public.create_website_tracking_site(p_client_org uuid,p_label text,p_domain text)
returns table(site_id uuid,write_key text,domain text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_domain text := lower(btrim(coalesce(p_domain,'')));
  v_label text := btrim(coalesce(p_label,''));
  v_key text := encode(extensions.gen_random_bytes(32),'hex');
  v_id uuid;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode='28000'; end if;
  if not private.can_access_module(p_client_org,'analytics') then raise exception 'not allowed' using errcode='42501'; end if;
  if v_label !~ '^.{2,100}$' then raise exception 'enter a site name between 2 and 100 characters' using errcode='22023'; end if;
  if v_domain !~ '^[a-z0-9][a-z0-9.-]*[a-z0-9]$' or position('..' in v_domain)>0 or char_length(v_domain)>253 then
    raise exception 'enter a valid hostname only, without https:// or a path' using errcode='22023';
  end if;
  insert into public.website_tracking_sites(client_org_id,label,domain,write_key_hash,created_by)
  values(p_client_org,v_label,v_domain,encode(extensions.digest(v_key,'sha256'),'hex'),(select auth.uid()))
  returning id into v_id;
  return query select v_id,v_key,v_domain;
end;
$$;
revoke all on function public.create_website_tracking_site(uuid,text,text) from public,anon;
grant execute on function public.create_website_tracking_site(uuid,text,text) to authenticated;

create function public.website_analytics_summary(p_client_org uuid,p_from date,p_to date)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare v_result jsonb;
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'select a valid date range of up to 366 days' using errcode='22023';
  end if;
  if not private.can_access_module(p_client_org,'analytics') then raise exception 'not allowed' using errcode='42501'; end if;
  with sites as (
    select id from public.website_tracking_sites where client_org_id=p_client_org and is_active
  ), ev as (
    select e.* from public.website_events e join sites s on s.id=e.site_id
    where e.occurred_at >= p_from::timestamptz and e.occurred_at < (p_to+1)::timestamptz
  ), daily as (
    select (occurred_at at time zone 'UTC')::date as day,count(*)::int as pageviews,
      count(distinct session_id)::int as sessions
    from ev where event_name='page_view' group by 1 order by 1
  ), pages as (
    select page_path,count(*)::int as views from ev where event_name='page_view'
    group by page_path order by views desc limit 8
  ), sources as (
    select coalesce(nullif(utm_source,''),nullif(split_part(referrer,'/',3),''),'Direct') as source,
      count(*)::int as visits from ev where event_name='page_view'
    group by 1 order by visits desc limit 8
  )
  select jsonb_build_object(
    'pageviews',(select count(*) from ev where event_name='page_view'),
    'sessions',(select count(distinct session_id) from ev),
    'visitors',(select count(distinct visitor_id) from ev),
    'sites',(select count(*) from sites),
    'daily',coalesce((select jsonb_agg(to_jsonb(daily) order by day) from daily),'[]'::jsonb),
    'top_pages',coalesce((select jsonb_agg(to_jsonb(pages) order by views desc) from pages),'[]'::jsonb),
    'sources',coalesce((select jsonb_agg(to_jsonb(sources) order by visits desc) from sources),'[]'::jsonb)
  ) into v_result;
  return coalesce(v_result,'{}'::jsonb);
end;
$$;
revoke all on function public.website_analytics_summary(uuid,date,date) from public,anon;
grant execute on function public.website_analytics_summary(uuid,date,date) to authenticated;
