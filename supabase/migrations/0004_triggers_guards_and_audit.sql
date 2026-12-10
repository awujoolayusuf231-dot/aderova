-- ADEROVA PULSE 0004: profile provisioning, integrity guards, audit triggers
-- (protect_last_owner below is the corrected version; 0005 re-applies it as it was fixed after first deployment)

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.sync_profile_email() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end;
$$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.sync_profile_email();

create function private.guard_profiles() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (select auth.uid()) is null then return new; end if;
  if new.id is distinct from old.id or new.email is distinct from old.email then
    raise exception 'profile id and email cannot be changed here' using errcode = '42501';
  end if;
  if new.is_active is distinct from old.is_active then
    if private.agency_role() is distinct from 'agency_owner' then
      raise exception 'only the agency owner can change account status' using errcode = '42501';
    end if;
    if new.id = (select auth.uid()) and new.is_active = false then
      raise exception 'you cannot deactivate your own account' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_profiles before update on public.profiles
  for each row execute function private.guard_profiles();

create function private.guard_organizations() returns trigger
language plpgsql set search_path = ''
as $$
declare v_role public.app_role;
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
    return new;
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
create trigger guard_organizations before insert or update on public.organizations
  for each row execute function private.guard_organizations();

create function private.assert_role_matches_org(p_org uuid, p_role public.app_role) returns void
language plpgsql stable security definer set search_path = ''
as $$
declare v_type public.org_type;
begin
  select type into v_type from public.organizations where id = p_org;
  if v_type is null then
    raise exception 'organization not found' using errcode = '23503';
  elsif v_type = 'agency' and p_role not in ('agency_owner', 'agency_admin', 'agency_staff') then
    raise exception 'role % is not valid for the agency organization', p_role using errcode = '23514';
  elsif v_type = 'client' and p_role not in ('client_owner', 'client_member') then
    raise exception 'role % is not valid for a client organization', p_role using errcode = '23514';
  end if;
end;
$$;

create function private.guard_memberships() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_type public.org_type;
begin
  if tg_op = 'UPDATE' and (new.organization_id <> old.organization_id or new.user_id <> old.user_id) then
    raise exception 'membership organization and user are immutable' using errcode = '42501';
  end if;
  perform private.assert_role_matches_org(new.organization_id, new.role);
  select type into v_type from public.organizations where id = new.organization_id;
  if v_type = 'agency' and exists (
    select 1 from public.organization_memberships m join public.organizations o on o.id = m.organization_id
    where m.user_id = new.user_id and o.type = 'client'
  ) then
    raise exception 'this user already belongs to a client organization' using errcode = '23514';
  elsif v_type = 'client' and exists (
    select 1 from public.organization_memberships m join public.organizations o on o.id = m.organization_id
    where m.user_id = new.user_id and o.type = 'agency'
  ) then
    raise exception 'this user already belongs to the agency team' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_memberships before insert or update on public.organization_memberships
  for each row execute function private.guard_memberships();

create function private.protect_last_owner() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_losing_owner boolean := false;
begin
  if old.role = 'agency_owner' and old.status = 'active' then
    if tg_op = 'DELETE' then
      v_losing_owner := true;
    else
      v_losing_owner := (new.role <> 'agency_owner' or new.status <> 'active');
    end if;
  end if;
  if v_losing_owner and not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = old.organization_id and m.role = 'agency_owner'
      and m.status = 'active' and m.id <> old.id
  ) then
    raise exception 'the agency must keep at least one active owner' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger protect_last_owner before update or delete on public.organization_memberships
  for each row execute function private.protect_last_owner();

create function private.guard_assignments() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.organizations where id = new.client_org_id and type = 'client') then
    raise exception 'assignments must target a client organization' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.organization_memberships m
    join public.organizations o on o.id = m.organization_id and o.type = 'agency'
    where m.user_id = new.user_id and m.role in ('agency_admin', 'agency_staff') and m.status = 'active'
  ) then
    raise exception 'only active agency admins or staff can be assigned to clients' using errcode = '23514';
  end if;
  if (select auth.uid()) is not null then new.assigned_by := (select auth.uid()); end if;
  return new;
end;
$$;
create trigger guard_assignments before insert on public.agency_client_assignments
  for each row execute function private.guard_assignments();

create function private.guard_invitations() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.assert_role_matches_org(new.organization_id, new.role);
    return new;
  end if;
  if (select auth.uid()) is not null then
    if old.status <> 'pending' or new.status <> 'revoked'
       or (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'invitations can only be revoked while pending' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_invitations before insert or update on public.invitations
  for each row execute function private.guard_invitations();

create function private.audit_row_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_org uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then v_old := to_jsonb(old) - 'token_hash'; end if;
  if tg_op in ('INSERT', 'UPDATE') then v_new := to_jsonb(new) - 'token_hash'; end if;
  if tg_op = 'UPDATE' and (v_new - 'updated_at') = (v_old - 'updated_at') then return null; end if;
  v_row := coalesce(v_new, v_old);
  v_org := case tg_table_name
    when 'organizations' then (v_row ->> 'id')::uuid
    when 'agency_client_assignments' then (v_row ->> 'client_org_id')::uuid
    else (v_row ->> 'organization_id')::uuid
  end;
  insert into public.audit_logs (actor_id, organization_id, action, entity_type, entity_id, changes)
  values ((select auth.uid()), v_org, lower(tg_op), tg_table_name, v_row ->> 'id',
          jsonb_build_object('old', v_old, 'new', v_new));
  return null;
end;
$$;

create trigger audit_organizations after insert or update or delete on public.organizations
  for each row execute function private.audit_row_change();
create trigger audit_memberships after insert or update or delete on public.organization_memberships
  for each row execute function private.audit_row_change();
create trigger audit_assignments after insert or update or delete on public.agency_client_assignments
  for each row execute function private.audit_row_change();
create trigger audit_invitations after insert or update or delete on public.invitations
  for each row execute function private.audit_row_change();
