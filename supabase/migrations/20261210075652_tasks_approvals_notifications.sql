-- ADEROVA PULSE 0017: Tasks, approvals and in-app notifications
create type public.task_status as enum ('todo', 'in_progress', 'blocked', 'done');
create type public.task_priority as enum ('low', 'normal', 'high', 'urgent');
create type public.approval_status as enum ('pending', 'approved', 'changes_requested');

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 180),
  description text check (description is null or char_length(description) <= 4000),
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'normal',
  due_date date,
  assigned_to uuid references public.profiles(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tasks_client_status_idx on public.tasks(client_org_id, status, due_date);
create index tasks_assignee_idx on public.tasks(assigned_to, status);

create table public.approval_requests (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 180),
  description text check (description is null or char_length(description) <= 4000),
  status public.approval_status not null default 'pending',
  requested_by uuid references public.profiles(id) on delete set null,
  reviewed_by uuid references public.profiles(id) on delete set null,
  review_note text check (review_note is null or char_length(review_note) <= 2000),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index approval_requests_client_status_idx on public.approval_requests(client_org_id, status, created_at desc);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  client_org_id uuid references public.organizations(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text check (body is null or char_length(body) <= 500),
  category text not null check (category in ('task', 'approval', 'system')),
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_unread_idx on public.notifications(user_id, created_at desc) where read_at is null;

create trigger tasks_set_updated_at before update on public.tasks
for each row execute function private.set_updated_at();
create trigger approval_requests_set_updated_at before update on public.approval_requests
for each row execute function private.set_updated_at();

alter table public.tasks enable row level security;
alter table public.approval_requests enable row level security;
alter table public.notifications enable row level security;
revoke all on public.tasks, public.approval_requests, public.notifications from anon, authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update on public.approval_requests to authenticated;
grant select, update on public.notifications to authenticated;

create policy tasks_select on public.tasks for select to authenticated
using ((select private.can_access_module(client_org_id, 'tasks')));
create policy tasks_insert on public.tasks for insert to authenticated
with check (
  (select private.can_access_module(client_org_id, 'tasks'))
  and (assigned_to is null or exists (
    select 1 from public.organization_memberships m
    where m.organization_id = client_org_id and m.user_id = assigned_to and m.status = 'active'
  ) or exists (
    select 1 from public.agency_client_assignments a
    join public.organization_memberships m on m.user_id = a.user_id and m.organization_id = private.agency_org_id()
    where a.client_org_id = client_org_id and a.user_id = assigned_to and m.status = 'active'
  ))
);
create policy tasks_update on public.tasks for update to authenticated
using ((select private.can_access_module(client_org_id, 'tasks')))
with check ((select private.can_access_module(client_org_id, 'tasks')));
create policy tasks_delete on public.tasks for delete to authenticated
using ((select private.can_manage_client(client_org_id)) or (select private.is_client_owner(client_org_id)));

create policy approvals_select on public.approval_requests for select to authenticated
using ((select private.can_access_module(client_org_id, 'tasks')));
create policy approvals_insert on public.approval_requests for insert to authenticated
with check (
  (select private.can_access_module(client_org_id, 'tasks'))
  and requested_by = (select auth.uid())
  and status = 'pending'
);
create policy approvals_review on public.approval_requests for update to authenticated
using (
  (select private.client_role(client_org_id)) is not null
  and status = 'pending'
  and requested_by is distinct from (select auth.uid())
)
with check (
  (select private.client_role(client_org_id)) is not null
  and status in ('approved', 'changes_requested')
  and reviewed_by = (select auth.uid())
);

create policy notifications_select_own on public.notifications for select to authenticated
using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Notify the assignee when a task is assigned to someone other than its creator.
create function private.notify_task_assignee() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.assigned_to is not null and new.assigned_to is distinct from new.created_by then
    insert into public.notifications(user_id, client_org_id, title, body, category, entity_id)
    values (new.assigned_to, new.client_org_id, 'New task assigned', new.title, 'task', new.id);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_task_assignee() from public, anon, authenticated;
create trigger tasks_notify_assignee after insert on public.tasks
for each row execute function private.notify_task_assignee();

-- Notify the client workspace owners/members when an agency submits an approval request.
create function private.notify_approval_request() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.agency_role() is not null then
    insert into public.notifications(user_id, client_org_id, title, body, category, entity_id)
    select m.user_id, new.client_org_id, 'Approval requested', new.title, 'approval', new.id
    from public.organization_memberships m
    where m.organization_id = new.client_org_id and m.status = 'active';
  end if;
  return new;
end;
$$;
revoke all on function private.notify_approval_request() from public, anon, authenticated;
create trigger approval_requests_notify after insert on public.approval_requests
for each row execute function private.notify_approval_request();
