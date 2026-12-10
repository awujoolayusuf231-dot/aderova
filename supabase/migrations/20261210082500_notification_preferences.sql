-- ADEROVA PULSE 0026: Per-user in-app notification preferences.
-- Missing preference rows mean enabled, preserving existing notification behaviour.
create table public.notification_preferences (
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('task', 'approval', 'system')),
  in_app_enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, category)
);

alter table public.notification_preferences enable row level security;
revoke all on public.notification_preferences from anon, authenticated;
grant select, insert, update, delete on public.notification_preferences to authenticated;
create policy notification_preferences_select_own on public.notification_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy notification_preferences_insert_own on public.notification_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_preferences_update_own on public.notification_preferences
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy notification_preferences_delete_own on public.notification_preferences
  for delete to authenticated using (user_id = (select auth.uid()));

create trigger notification_preferences_set_updated_at before update on public.notification_preferences
for each row execute function private.set_updated_at();

-- Respect preferences at the point of delivery, including database-generated notifications.
create or replace function private.notify_task_assignee() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.assigned_to is not null
     and new.assigned_to is distinct from new.created_by
     and coalesce((select p.in_app_enabled from public.notification_preferences p
                   where p.user_id = new.assigned_to and p.category = 'task'), true) then
    insert into public.notifications(user_id, client_org_id, title, body, category, entity_id)
    values (new.assigned_to, new.client_org_id, 'New task assigned', new.title, 'task', new.id);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_task_assignee() from public, anon, authenticated;

create or replace function private.notify_approval_request() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.agency_role() is not null then
    insert into public.notifications(user_id, client_org_id, title, body, category, entity_id)
    select m.user_id, new.client_org_id, 'Approval requested', new.title, 'approval', new.id
    from public.organization_memberships m
    where m.organization_id = new.client_org_id and m.status = 'active'
      and coalesce((select p.in_app_enabled from public.notification_preferences p
                    where p.user_id = m.user_id and p.category = 'approval'), true);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_approval_request() from public, anon, authenticated;
