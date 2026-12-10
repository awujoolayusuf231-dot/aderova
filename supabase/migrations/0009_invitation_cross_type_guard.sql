-- ADEROVA PULSE 0009: refuse invitations that would put a person on both the agency team and a client team
create or replace function private.guard_invitations() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.assert_role_matches_org(new.organization_id, new.role);
    if exists (
      select 1
      from public.profiles p
      join public.organization_memberships m on m.user_id = p.id
      join public.organizations mo on mo.id = m.organization_id
      join public.organizations io on io.id = new.organization_id
      where lower(p.email) = lower(new.email) and mo.type <> io.type
    ) then
      raise exception 'this person already belongs to a different kind of organization' using errcode = '23514';
    end if;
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
