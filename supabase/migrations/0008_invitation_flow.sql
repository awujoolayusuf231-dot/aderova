-- ADEROVA PULSE 0008: secure invitation flow (create, preview, accept)
create unique index invitations_one_pending_per_email
  on public.invitations (organization_id, lower(email)) where status = 'pending';

create or replace function private.guard_invitations() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.assert_role_matches_org(new.organization_id, new.role);
    return new;
  end if;
  if (select auth.uid()) is not null
     and coalesce(current_setting('app.invitation_internal', true), 'off') <> 'on' then
    if old.status <> 'pending' or new.status <> 'revoked'
       or (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
      raise exception 'invitations can only be revoked while pending' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Creates an invitation and returns the raw token ONCE. Only a SHA-256 hash is stored.
create function public.create_invitation(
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
    or (p_role = 'client_member' and private.is_client_owner(p_org)),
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

-- Minimal public preview for the accept page; the 256-bit token is the secret.
create function public.invitation_preview(p_token text) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('organization_name', o.name, 'organization_type', o.type,
                            'role', i.role, 'email', i.email, 'expires_at', i.expires_at)
  from public.invitations i
  join public.organizations o on o.id = i.organization_id
  where i.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    and i.status = 'pending' and i.expires_at > now()
$$;

-- Accepts for the signed-in user; the confirmed email must match the invited address.
create function public.accept_invitation(p_token text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_inv public.invitations%rowtype;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select lower(email) into v_email from auth.users where id = v_uid and email_confirmed_at is not null;
  if v_email is null then raise exception 'email address is not confirmed' using errcode = '42501'; end if;
  select * into v_inv from public.invitations
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  for update;
  if not found or v_inv.status <> 'pending' or v_inv.expires_at <= now() or lower(v_inv.email) <> v_email then
    raise exception 'invitation is invalid or has expired' using errcode = '42501';
  end if;
  insert into public.organization_memberships (organization_id, user_id, role, status, module_permissions, invited_by)
  values (v_inv.organization_id, v_uid, v_inv.role, 'active', v_inv.module_permissions, v_inv.invited_by);
  perform set_config('app.invitation_internal', 'on', true);
  update public.invitations set status = 'accepted', accepted_by = v_uid, accepted_at = now() where id = v_inv.id;
  perform set_config('app.invitation_internal', 'off', true);
  return jsonb_build_object('organization_id', v_inv.organization_id, 'role', v_inv.role);
end;
$$;

revoke all on function public.create_invitation(uuid, text, public.app_role, jsonb) from public, anon;
revoke all on function public.accept_invitation(text) from public, anon;
revoke all on function public.invitation_preview(text) from public;
grant execute on function public.create_invitation(uuid, text, public.app_role, jsonb) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.invitation_preview(text) to anon, authenticated;
