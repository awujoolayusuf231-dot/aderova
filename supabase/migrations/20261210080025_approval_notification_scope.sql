-- ADEROVA PULSE 0019: Only notify client users who can open the Tasks module.
create or replace function private.notify_approval_request() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.agency_role() is not null then
    insert into public.notifications(user_id, client_org_id, title, body, category, entity_id)
    select m.user_id, new.client_org_id, 'Approval requested', new.title, 'approval', new.id
    from public.organization_memberships m
    where m.organization_id = new.client_org_id and m.status = 'active'
      and (m.role = 'client_owner' or m.module_permissions ->> 'tasks' = 'true');
  end if;
  return new;
end;
$$;
revoke all on function private.notify_approval_request() from public, anon, authenticated;
