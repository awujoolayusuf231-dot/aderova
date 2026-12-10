create function private.must_change_password() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'must_change_password') = 'true', false)
$$;
revoke all on function private.must_change_password() from public, anon;
grant execute on function private.must_change_password() to authenticated;

drop policy assignments_select on public.agency_client_assignments;
create policy assignments_select on public.agency_client_assignments for select to authenticated
using (
  not (select private.must_change_password())
  and (
    user_id = (select auth.uid())
    or (select private.agency_role()) = 'agency_owner'
    or (select private.has_client_access(client_org_id))
  )
);

drop policy notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications for select to authenticated
using (user_id = (select auth.uid()) and not (select private.must_change_password()));

drop policy notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications for update to authenticated
using (user_id = (select auth.uid()) and not (select private.must_change_password()))
with check (user_id = (select auth.uid()) and not (select private.must_change_password()));

create or replace function private.agency_role() returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.type = 'agency'
  join public.profiles p on p.id = m.user_id
  where m.user_id = (select auth.uid()) and m.status = 'active' and p.is_active
    and not private.must_change_password()
  limit 1
$$;

create or replace function private.has_any_membership() returns boolean
language sql stable security definer set search_path = ''
as $$
  select not private.must_change_password() and exists (
    select 1
    from public.organization_memberships m
    join public.profiles p on p.id = m.user_id
    where m.user_id = (select auth.uid()) and m.status = 'active' and p.is_active
  )
$$;

create or replace function private.client_role(p_org uuid) returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select m.role
  from public.organization_memberships m
  join public.organizations o on o.id = m.organization_id and o.type = 'client' and o.status = 'active'
  join public.profiles p on p.id = m.user_id
  where m.organization_id = p_org and m.user_id = (select auth.uid()) and m.status = 'active' and p.is_active
    and not private.must_change_password()
$$;

create function private.can_invite_client_member(p_org uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.agency_role() = 'agency_staff', false)
    and private.is_assigned(p_org)
    and exists (
      select 1
      from public.organization_memberships m
      where m.user_id = (select auth.uid())
        and m.organization_id = private.agency_org_id()
        and m.status = 'active'
        and m.module_permissions ->> 'settings' = 'true'
    )
$$;
revoke all on function private.can_invite_client_member(uuid) from public, anon;
grant execute on function private.can_invite_client_member(uuid) to authenticated;

create or replace function public.create_invitation(
  p_org uuid, p_email text, p_role public.app_role, p_module_permissions jsonb default '{}'::jsonb
) returns table (out_invitation_id uuid, out_token text, out_expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_perms jsonb := coalesce(p_module_permissions, '{}'::jsonb);
  v_token text; v_id uuid; v_exp timestamptz;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'enter a valid email address' using errcode = '22023';
  end if;
  if jsonb_typeof(v_perms) <> 'object' then
    raise exception 'module permissions must be an object' using errcode = '22023';
  end if;
  if p_role = 'agency_owner' then
    raise exception 'the owner seat cannot be issued by invitation' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organizations where id = p_org) then
    raise exception 'organization not found' using errcode = '23503';
  end if;
  if not coalesce(
    coalesce(private.agency_role() = 'agency_owner', false)
    or (p_role in ('client_owner', 'client_member') and private.can_manage_client(p_org))
    or (p_role = 'client_member' and private.is_client_owner(p_org))
    or (p_role = 'client_member' and private.can_invite_client_member(p_org)),
    false
  ) then
    raise exception 'you are not allowed to invite this role to this organization' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.organization_memberships m
    join public.profiles p on p.id = m.user_id
    where m.organization_id = p_org and lower(p.email) = v_email
  ) then
    raise exception 'this person is already a member' using errcode = '23505';
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  begin
    insert into public.invitations (organization_id, email, role, module_permissions, token_hash, invited_by)
    values (p_org, v_email, p_role, v_perms, encode(extensions.digest(v_token, 'sha256'), 'hex'), v_uid)
    returning id, expires_at into v_id, v_exp;
  exception when unique_violation then
    raise exception 'an invitation is already pending for this email' using errcode = '23505';
  end;
  return query select v_id, v_token, v_exp;
end;
$$;

drop policy invitations_select on public.invitations;
create policy invitations_select on public.invitations for select to authenticated
using (
  (select private.agency_role()) = 'agency_owner'
  or (select private.can_manage_client(organization_id))
  or (select private.is_client_owner(organization_id))
  or (select private.can_invite_client_member(organization_id))
);

drop policy invitations_update on public.invitations;
create policy invitations_update on public.invitations for update to authenticated
using (
  (select private.agency_role()) = 'agency_owner'
  or (select private.can_manage_client(organization_id))
  or (select private.is_client_owner(organization_id))
  or (select private.can_invite_client_member(organization_id))
)
with check (
  (select private.agency_role()) = 'agency_owner'
  or (select private.can_manage_client(organization_id))
  or (select private.is_client_owner(organization_id))
  or (select private.can_invite_client_member(organization_id))
);
