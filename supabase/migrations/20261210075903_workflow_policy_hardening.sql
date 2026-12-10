-- ADEROVA PULSE 0018: Tighten task assignment and approval workflow permissions

drop policy tasks_insert on public.tasks;
create policy tasks_insert on public.tasks for insert to authenticated
with check (
  (select private.can_access_module(client_org_id, 'tasks'))
  and (
    assigned_to is null
    or assigned_to = (select auth.uid())
    or exists (
      select 1 from public.organization_memberships m
      where m.organization_id = client_org_id and m.user_id = assigned_to and m.status = 'active'
    )
    or exists (
      select 1 from public.agency_client_assignments a
      join public.organization_memberships m on m.user_id = a.user_id and m.organization_id = private.agency_org_id()
      where a.client_org_id = client_org_id and a.user_id = assigned_to and m.status = 'active'
    )
  )
);

drop policy approvals_insert on public.approval_requests;
create policy approvals_insert on public.approval_requests for insert to authenticated
with check (
  (select private.agency_role()) is not null
  and (select private.can_access_module(client_org_id, 'tasks'))
  and requested_by = (select auth.uid())
  and status = 'pending'
);

create function private.guard_approval_review() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.id is distinct from old.id
     or new.client_org_id is distinct from old.client_org_id
     or new.title is distinct from old.title
     or new.description is distinct from old.description
     or new.requested_by is distinct from old.requested_by
     or old.status <> 'pending'
     or private.client_role(old.client_org_id) is null
     or new.reviewed_by is distinct from (select auth.uid())
     or new.status not in ('approved', 'changes_requested') then
    raise exception 'approval request cannot be changed by this account' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_approval_review() from public, anon, authenticated;
create trigger guard_approval_review before update on public.approval_requests
for each row execute function private.guard_approval_review();
