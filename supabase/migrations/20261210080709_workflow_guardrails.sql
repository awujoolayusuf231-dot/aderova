-- ADEROVA PULSE 0021: Protect task ownership and server-stamp workflow timestamps.
create function private.guard_task_changes() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id
       or new.client_org_id is distinct from old.client_org_id
       or new.created_by is distinct from old.created_by then
      raise exception 'task identity and workspace cannot be changed' using errcode = '42501';
    end if;
  else
    if (select auth.uid()) is not null then
      if new.created_by is not null and new.created_by is distinct from (select auth.uid()) then
        raise exception 'task creator must be the signed-in user' using errcode = '42501';
      end if;
      new.created_by := (select auth.uid());
    end if;
  end if;
  if new.assigned_to is not null
     and new.assigned_to is distinct from (select auth.uid())
     and not exists (
       select 1 from public.organization_memberships m
       where m.organization_id = new.client_org_id and m.user_id = new.assigned_to and m.status = 'active'
     )
     and not exists (
       select 1 from public.agency_client_assignments a
       join public.organization_memberships m on m.user_id = a.user_id and m.organization_id = private.agency_org_id()
       where a.client_org_id = new.client_org_id and a.user_id = new.assigned_to and m.status = 'active'
     ) then
    raise exception 'assignee must belong to this client workspace or be assigned agency staff' using errcode = '42501';
  end if;
  if new.status = 'done' then
    new.completed_at := coalesce(old.completed_at, now());
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_task_changes() from public, anon, authenticated;
create trigger guard_task_changes before insert or update on public.tasks
for each row execute function private.guard_task_changes();

create or replace function private.guard_approval_review() returns trigger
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
  new.reviewed_at := now();
  return new;
end;
$$;
revoke all on function private.guard_approval_review() from public, anon, authenticated;
