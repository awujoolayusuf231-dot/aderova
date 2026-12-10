-- ADEROVA PULSE 0013: customers, leads, lead activities, lead dashboard aggregates (Phase 2.4)
create type public.lead_status as enum ('new', 'contacted', 'qualified', 'follow_up', 'won', 'lost');
create type public.lead_source as enum ('website', 'whatsapp', 'phone', 'social', 'referral', 'event', 'other');
create type public.lead_activity_type as enum ('created', 'note', 'call', 'whatsapp', 'email', 'meeting', 'status_change', 'assignment', 'follow_up');
create type public.activity_visibility as enum ('internal', 'shared');

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 160),
  email text check (email is null or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  phone text check (phone is null or char_length(btrim(phone)) between 5 and 40),
  phone_normalized text generated always as (nullif(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), '')) stored,
  company text check (company is null or char_length(company) <= 160),
  country_code char(2) check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  city text check (city is null or char_length(city) <= 120),
  notes text check (notes is null or char_length(notes) <= 2000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (email is not null or phone is not null)
);
create unique index customers_email_unique on public.customers (client_org_id, lower(email)) where email is not null;
create index customers_phone_idx on public.customers (client_org_id, phone_normalized);
create index customers_name_idx on public.customers (client_org_id, lower(full_name));

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete restrict,
  campaign_id uuid references public.campaigns (id) on delete set null,
  status public.lead_status not null default 'new',
  source public.lead_source not null default 'other',
  utm_source text check (utm_source is null or char_length(utm_source) <= 300),
  utm_medium text check (utm_medium is null or char_length(utm_medium) <= 300),
  utm_campaign text check (utm_campaign is null or char_length(utm_campaign) <= 300),
  utm_content text check (utm_content is null or char_length(utm_content) <= 300),
  utm_term text check (utm_term is null or char_length(utm_term) <= 300),
  click_id text check (click_id is null or char_length(click_id) <= 300),
  landing_page text check (landing_page is null or char_length(landing_page) <= 500),
  assigned_to uuid references public.profiles (id) on delete set null,
  follow_up_at timestamptz,
  estimated_value numeric(14, 2) check (estimated_value is null or estimated_value >= 0),
  lost_reason text check (lost_reason is null or char_length(lost_reason) <= 500),
  qualified_at timestamptz,
  won_at timestamptz,
  lost_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_client_status_idx on public.leads (client_org_id, status);
create index leads_client_created_idx on public.leads (client_org_id, created_at desc);
create index leads_customer_idx on public.leads (customer_id);
create index leads_campaign_idx on public.leads (campaign_id);
create index leads_assigned_idx on public.leads (assigned_to);
create index leads_followup_idx on public.leads (client_org_id, follow_up_at) where follow_up_at is not null;

create table public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  activity_type public.lead_activity_type not null default 'note',
  body text not null check (char_length(body) between 1 and 2000),
  visibility public.activity_visibility not null default 'shared',
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index lead_activities_lead_idx on public.lead_activities (lead_id, created_at desc);

create trigger set_updated_at before update on public.customers for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.leads for each row execute function private.set_updated_at();

create function private.can_be_assigned(p_org uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.organization_memberships m
    join public.profiles p on p.id = m.user_id
    where m.user_id = p_user and m.status = 'active' and p.is_active and m.organization_id = p_org
      and (m.role = 'client_owner' or m.module_permissions ->> 'leads' = 'true')
  ) or exists (
    select 1 from public.organization_memberships m
    join public.profiles p on p.id = m.user_id
    join public.organizations o on o.id = m.organization_id and o.type = 'agency'
    where m.user_id = p_user and m.status = 'active' and p.is_active
      and (
        m.role = 'agency_owner'
        or (m.role = 'agency_admin' and exists (select 1 from public.agency_client_assignments a where a.client_org_id = p_org and a.user_id = p_user))
        or (m.role = 'agency_staff' and m.module_permissions ->> 'leads' = 'true'
            and exists (select 1 from public.agency_client_assignments a where a.client_org_id = p_org and a.user_id = p_user))
      )
  )
$$;
revoke all on function private.can_be_assigned(uuid, uuid) from public, anon;
grant execute on function private.can_be_assigned(uuid, uuid) to authenticated;

create function private.guard_customers() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.organizations where id = new.client_org_id and type = 'client') then
      raise exception 'client organization not found' using errcode = '23503';
    end if;
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  else
    if new.client_org_id <> old.client_org_id then
      raise exception 'a customer cannot move to another client' using errcode = '42501';
    end if;
    new.created_by := old.created_by;
  end if;
  new.full_name := btrim(new.full_name);
  new.email := nullif(lower(btrim(coalesce(new.email, ''))), '');
  new.phone := nullif(btrim(coalesce(new.phone, '')), '');
  if new.email is null and new.phone is null then
    raise exception 'a customer needs an email address or a phone number' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_customers before insert or update on public.customers
  for each row execute function private.guard_customers();

create function private.guard_leads() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_customer_org uuid;
  v_campaign_org uuid;
begin
  if tg_op = 'INSERT' then
    select client_org_id into v_customer_org from public.customers where id = new.customer_id;
    if v_customer_org is distinct from new.client_org_id then
      raise exception 'the customer belongs to a different client' using errcode = '23514';
    end if;
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
    new.qualified_at := null; new.won_at := null; new.lost_at := null;
  else
    if new.client_org_id <> old.client_org_id or new.customer_id <> old.customer_id then
      raise exception 'the client and customer of a lead cannot be changed' using errcode = '42501';
    end if;
    new.created_by := old.created_by;
    new.qualified_at := old.qualified_at; new.won_at := old.won_at; new.lost_at := old.lost_at;
  end if;

  if new.campaign_id is not null then
    select client_org_id into v_campaign_org from public.campaigns where id = new.campaign_id;
    if v_campaign_org is distinct from new.client_org_id then
      raise exception 'the campaign belongs to a different client' using errcode = '23514';
    end if;
  end if;

  if new.assigned_to is not null and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to) then
    if not private.can_be_assigned(new.client_org_id, new.assigned_to) then
      raise exception 'that person cannot be assigned to this client''s leads' using errcode = '23514';
    end if;
  end if;

  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.won_at := case when new.status = 'won' then now() end;
    new.lost_at := case when new.status = 'lost' then now() end;
    if new.status <> 'lost' then new.lost_reason := null; end if;
    if new.status in ('won', 'lost') then new.follow_up_at := null; end if;
  end if;
  if new.status in ('qualified', 'won') and new.qualified_at is null then
    new.qualified_at := now();
  end if;
  return new;
end;
$$;
create trigger guard_leads before insert or update on public.leads
  for each row execute function private.guard_leads();

create function private.guard_lead_activities() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select client_org_id into new.client_org_id from public.leads where id = new.lead_id;
  if new.client_org_id is null then raise exception 'lead not found' using errcode = '23503'; end if;
  if (select auth.uid()) is not null then
    new.created_by := (select auth.uid());
    if coalesce(current_setting('app.lead_internal', true), 'off') <> 'on' then
      if new.activity_type not in ('note', 'call', 'whatsapp', 'email', 'meeting') then
        new.activity_type := 'note';
      end if;
      new.metadata := '{}'::jsonb;
      if private.agency_role() is null then new.visibility := 'shared'; end if;
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_lead_activities before insert on public.lead_activities
  for each row execute function private.guard_lead_activities();

create function private.lead_timeline() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text;
begin
  perform set_config('app.lead_internal', 'on', true);
  if tg_op = 'INSERT' then
    insert into public.lead_activities (lead_id, activity_type, body) values (new.id, 'created', 'Lead created');
  else
    if new.status is distinct from old.status then
      insert into public.lead_activities (lead_id, activity_type, body, metadata)
      values (new.id, 'status_change', format('Status changed from %s to %s', old.status, new.status),
              jsonb_build_object('from', old.status, 'to', new.status));
    end if;
    if new.assigned_to is distinct from old.assigned_to then
      select coalesce(full_name, email) into v_name from public.profiles where id = new.assigned_to;
      insert into public.lead_activities (lead_id, activity_type, body)
      values (new.id, 'assignment', case when new.assigned_to is null then 'Unassigned' else 'Assigned to ' || coalesce(v_name, 'a team member') end);
    end if;
    if new.follow_up_at is distinct from old.follow_up_at and new.status not in ('won', 'lost') then
      insert into public.lead_activities (lead_id, activity_type, body)
      values (new.id, 'follow_up', case when new.follow_up_at is null then 'Follow-up cleared'
                                         else 'Follow-up set for ' || to_char(new.follow_up_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC' end);
    end if;
  end if;
  perform set_config('app.lead_internal', 'off', true);
  return null;
end;
$$;
create trigger lead_timeline after insert or update on public.leads
  for each row execute function private.lead_timeline();

-- Customer audit records which fields changed, never the personal data itself (NDPA / GDPR data minimisation).
create function private.audit_customer_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_fields text[];
begin
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(n.key order by n.key), '{}') into v_fields
    from jsonb_each(to_jsonb(new)) n
    join jsonb_each(to_jsonb(old)) o on o.key = n.key
    where n.value is distinct from o.value and n.key not in ('updated_at', 'phone_normalized');
    if coalesce(array_length(v_fields, 1), 0) = 0 then return null; end if;
  end if;
  insert into public.audit_logs (actor_id, organization_id, action, entity_type, entity_id, changes)
  values ((select auth.uid()), coalesce(new.client_org_id, old.client_org_id), lower(tg_op), 'customers',
          coalesce(new.id, old.id)::text, case when tg_op = 'UPDATE' then jsonb_build_object('fields_changed', to_jsonb(v_fields)) else null end);
  return null;
end;
$$;
create trigger audit_customers after insert or update or delete on public.customers
  for each row execute function private.audit_customer_change();
create trigger audit_leads after insert or update or delete on public.leads
  for each row execute function private.audit_row_change();

alter table public.customers enable row level security;
alter table public.leads enable row level security;
alter table public.lead_activities enable row level security;

revoke all on public.customers, public.leads, public.lead_activities from anon, authenticated;
grant select, insert, update, delete on public.customers, public.leads to authenticated;
grant select, insert on public.lead_activities to authenticated;

create policy customers_select on public.customers for select to authenticated
using ((select private.can_access_module(client_org_id, 'leads')));
create policy customers_insert on public.customers for insert to authenticated
with check ((select private.can_access_module(client_org_id, 'leads')));
create policy customers_update on public.customers for update to authenticated
using ((select private.can_access_module(client_org_id, 'leads')))
with check ((select private.can_access_module(client_org_id, 'leads')));
create policy customers_delete on public.customers for delete to authenticated
using ((select private.can_manage_client(client_org_id)));

create policy leads_select on public.leads for select to authenticated
using ((select private.can_access_module(client_org_id, 'leads')));
create policy leads_insert on public.leads for insert to authenticated
with check ((select private.can_access_module(client_org_id, 'leads')));
create policy leads_update on public.leads for update to authenticated
using ((select private.can_access_module(client_org_id, 'leads')))
with check ((select private.can_access_module(client_org_id, 'leads')));
create policy leads_delete on public.leads for delete to authenticated
using ((select private.can_manage_client(client_org_id)));

create policy lead_activities_select on public.lead_activities for select to authenticated
using (
  (select private.can_access_module(client_org_id, 'leads'))
  and ((select private.agency_role()) is not null or visibility = 'shared')
);
create policy lead_activities_insert on public.lead_activities for insert to authenticated
with check ((select private.can_access_module(client_org_id, 'leads')));

create view public.lead_overview with (security_invoker = true) as
select l.*,
       c.full_name as customer_name, c.email as customer_email, c.phone as customer_phone, c.company as customer_company,
       camp.name as campaign_name,
       ap.full_name as assigned_name, ap.email as assigned_email
from public.leads l
join public.customers c on c.id = l.customer_id
left join public.campaigns camp on camp.id = l.campaign_id
left join public.profiles ap on ap.id = l.assigned_to;
revoke all on public.lead_overview from anon, authenticated;
grant select on public.lead_overview to authenticated;

create function public.create_lead(
  p_client uuid, p_full_name text, p_email text default null, p_phone text default null, p_company text default null,
  p_country_code text default null, p_source public.lead_source default 'other', p_campaign_id uuid default null,
  p_assigned_to uuid default null, p_follow_up_at timestamptz default null, p_estimated_value numeric default null,
  p_note text default null, p_tracking jsonb default '{}'::jsonb
) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_digits text := nullif(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), '');
  v_customer uuid;
  v_lead uuid := gen_random_uuid();
  v_tracking jsonb := coalesce(p_tracking, '{}'::jsonb);
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not private.can_access_module(p_client, 'leads') then
    raise exception 'you are not allowed to add leads for this client' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_full_name, ''))) < 2 then raise exception 'enter the lead''s name'; end if;
  if v_email is null and v_phone is null then raise exception 'enter an email address or a phone number'; end if;

  if v_email is not null then
    select id into v_customer from public.customers where client_org_id = p_client and lower(email) = v_email limit 1;
  end if;
  if v_customer is null and v_digits is not null and char_length(v_digits) >= 7 then
    select id into v_customer from public.customers where client_org_id = p_client and phone_normalized = v_digits limit 1;
  end if;
  if v_customer is null then
    v_customer := gen_random_uuid();
    insert into public.customers (id, client_org_id, full_name, email, phone, company, country_code)
    values (v_customer, p_client, btrim(p_full_name), v_email, v_phone,
            nullif(btrim(coalesce(p_company, '')), ''), nullif(upper(btrim(coalesce(p_country_code, ''))), ''));
  end if;

  insert into public.leads (id, client_org_id, customer_id, campaign_id, source, assigned_to, follow_up_at, estimated_value,
                            utm_source, utm_medium, utm_campaign, utm_content, utm_term, click_id, landing_page)
  values (v_lead, p_client, v_customer, p_campaign_id, p_source, p_assigned_to, p_follow_up_at, p_estimated_value,
          nullif(left(btrim(coalesce(v_tracking ->> 'utm_source', '')), 300), ''),
          nullif(left(btrim(coalesce(v_tracking ->> 'utm_medium', '')), 300), ''),
          nullif(left(btrim(coalesce(v_tracking ->> 'utm_campaign', '')), 300), ''),
          nullif(left(btrim(coalesce(v_tracking ->> 'utm_content', '')), 300), ''),
          nullif(left(btrim(coalesce(v_tracking ->> 'utm_term', '')), 300), ''),
          nullif(left(btrim(coalesce(v_tracking ->> 'click_id', '')), 300), ''),
          nullif(left(btrim(coalesce(v_tracking ->> 'landing_page', '')), 500), ''));

  if nullif(btrim(coalesce(p_note, '')), '') is not null then
    insert into public.lead_activities (lead_id, activity_type, body) values (v_lead, 'note', left(btrim(p_note), 2000));
  end if;
  return v_lead;
end;
$$;
revoke all on function public.create_lead(uuid, text, text, text, text, text, public.lead_source, uuid, uuid, timestamptz, numeric, text, jsonb) from public, anon;
grant execute on function public.create_lead(uuid, text, text, text, text, text, public.lead_source, uuid, uuid, timestamptz, numeric, text, jsonb) to authenticated;

create function public.lead_stats(p_from date, p_to date, p_client uuid default null)
returns table (total bigint, qualified bigint, won bigint, lost bigint, open bigint)
language sql stable set search_path = ''
as $$
  select count(*)::bigint,
         (count(*) filter (where l.qualified_at is not null))::bigint,
         (count(*) filter (where l.status = 'won'))::bigint,
         (count(*) filter (where l.status = 'lost'))::bigint,
         (count(*) filter (where l.status not in ('won', 'lost')))::bigint
  from public.leads l
  where l.created_at >= p_from::timestamptz and l.created_at < (p_to + 1)::timestamptz
    and (p_client is null or l.client_org_id = p_client)
$$;

create function public.lead_series(p_from date, p_to date, p_client uuid default null)
returns table (day date, leads bigint, qualified bigint)
language sql stable set search_path = ''
as $$
  select (l.created_at at time zone 'UTC')::date,
         count(*)::bigint,
         (count(*) filter (where l.qualified_at is not null))::bigint
  from public.leads l
  where l.created_at >= p_from::timestamptz and l.created_at < (p_to + 1)::timestamptz
    and (p_client is null or l.client_org_id = p_client)
  group by 1
  order by 1
$$;

revoke all on function public.lead_stats(date, date, uuid) from public, anon;
revoke all on function public.lead_series(date, date, uuid) from public, anon;
grant execute on function public.lead_stats(date, date, uuid) to authenticated;
grant execute on function public.lead_series(date, date, uuid) to authenticated;
