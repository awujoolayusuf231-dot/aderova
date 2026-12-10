-- ADEROVA PULSE 0007: agency organization and secure first-owner bootstrap
insert into public.organizations (type, name, slug, base_currency, timezone)
values ('agency', 'Aderova Digital', 'aderova-digital', 'USD', 'Africa/Lagos');

-- Lets the person who controls the configured owner mailbox claim the first agency_owner seat.
-- Requires a CONFIRMED email on auth.users and works only while the agency has no owner.
create function public.bootstrap_agency_owner() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_owner_email text;
  v_agency uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  perform pg_advisory_xact_lock(hashtext('aderova_bootstrap_owner'));
  select email into v_email from auth.users where id = v_uid and email_confirmed_at is not null;
  if v_email is null then
    raise exception 'email address is not confirmed' using errcode = '42501';
  end if;
  select value into v_owner_email from private.app_config where key = 'owner_email';
  if lower(v_email) <> lower(coalesce(v_owner_email, '')) then
    raise exception 'this account is not authorised to claim the owner seat' using errcode = '42501';
  end if;
  v_agency := private.agency_org_id();
  if exists (select 1 from public.organization_memberships
             where organization_id = v_agency and user_id = v_uid and role = 'agency_owner') then
    return 'already_owner';
  end if;
  if exists (select 1 from public.organization_memberships
             where organization_id = v_agency and role = 'agency_owner') then
    raise exception 'the agency already has an owner' using errcode = '42501';
  end if;
  insert into public.organization_memberships (organization_id, user_id, role, status)
  values (v_agency, v_uid, 'agency_owner', 'active');
  return 'claimed';
end;
$$;
revoke all on function public.bootstrap_agency_owner() from public, anon;
grant execute on function public.bootstrap_agency_owner() to authenticated;
