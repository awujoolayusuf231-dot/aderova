-- ADEROVA PULSE 0003: access-control helpers used by RLS policies.
-- SECURITY DEFINER + empty search_path; they live in the non-exposed "private" schema.
create function private.agency_org_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from public.organizations where type = 'agency' limit 1 $$;

create function private.agency_role() returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.type = 'agency'
  join public.profiles p on p.id = m.user_id
  where m.user_id = (select auth.uid()) and m.status = 'active' and p.is_active
  limit 1
$$;

create function private.has_any_membership() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    join public.profiles p on p.id = m.user_id
    where m.user_id = (select auth.uid()) and m.status = 'active' and p.is_active
  )
$$;

create function private.client_role(p_org uuid) returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.type = 'client' and o.status = 'active'
  join public.profiles p on p.id = m.user_id
  where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active' and p.is_active
$$;

create function private.is_assigned(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.agency_role() in ('agency_admin', 'agency_staff'), false)
    and exists (
      select 1 from public.agency_client_assignments a
      where a.client_org_id = p_org and a.user_id = (select auth.uid())
    )
$$;

create function private.has_client_access(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case coalesce(private.agency_role()::text, '')
    when 'agency_owner' then exists (select 1 from public.organizations o where o.id = p_org and o.type = 'client')
    when 'agency_admin' then private.is_assigned(p_org)
    when 'agency_staff' then private.is_assigned(p_org)
    else private.client_role(p_org) is not null
  end
$$;

create function private.can_manage_client(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select case coalesce(private.agency_role()::text, '')
    when 'agency_owner' then exists (select 1 from public.organizations o where o.id = p_org and o.type = 'client')
    when 'agency_admin' then private.is_assigned(p_org)
    else false
  end
$$;

create function private.is_client_owner(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select coalesce(private.client_role(p_org) = 'client_owner', false) $$;

-- Modules: overview, campaigns, leads, sales, analytics, reports, tasks, assets, settings
create function private.can_access_module(p_org uuid, p_module text) returns boolean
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
    else case private.client_role(p_org)
      when 'client_owner' then true
      when 'client_member' then coalesce((
        select m.module_permissions ->> p_module
        from public.organization_memberships m
        where m.user_id = (select auth.uid()) and m.organization_id = p_org
      ), '') = 'true'
      else false
    end
  end
$$;

create function private.can_view_profile(p_target uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships tm
    join public.organizations o on o.id = tm.organization_id
    where tm.user_id = p_target and tm.status = 'active'
      and (
        (o.type = 'agency' and private.agency_role() is not null)
        or (o.type = 'client' and private.has_client_access(o.id))
      )
  )
  or exists (
    select 1 from public.agency_client_assignments a
    where a.user_id = p_target and private.client_role(a.client_org_id) is not null
  )
$$;

do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.prorettype <> 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
  end loop;
end $$;
