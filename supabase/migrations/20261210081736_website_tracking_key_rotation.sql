create function public.rotate_website_tracking_key(p_site_id uuid)
returns table(site_id uuid,write_key text,domain text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid;
  v_key text := encode(extensions.gen_random_bytes(32),'hex');
begin
  select client_org_id into v_org from public.website_tracking_sites where id=p_site_id and is_active;
  if v_org is null then raise exception 'tracking site not found or inactive' using errcode='P0002'; end if;
  if not (private.agency_role() in ('agency_owner','agency_admin') or private.is_client_owner(v_org)) then
    raise exception 'only workspace owners and agency administrators can rotate a site key' using errcode='42501';
  end if;
  if not private.can_access_module(v_org,'analytics') then raise exception 'not allowed' using errcode='42501'; end if;
  update public.website_tracking_sites set write_key_hash=encode(extensions.digest(v_key,'sha256'),'hex') where id=p_site_id;
  return query select s.id,v_key,s.domain from public.website_tracking_sites s where s.id=p_site_id;
end;
$$;
revoke all on function public.rotate_website_tracking_key(uuid) from public,anon;
grant execute on function public.rotate_website_tracking_key(uuid) to authenticated;
