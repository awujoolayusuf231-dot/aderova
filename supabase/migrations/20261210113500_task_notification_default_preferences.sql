-- Missing preference rows retain the legacy default: in-app enabled, email and push disabled.
create or replace function private.notify_task_assignee()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare v_in_app boolean; v_email boolean; v_push boolean;
begin
  if new.assigned_to is null or new.assigned_to is not distinct from new.created_by then return new; end if;
  select
    coalesce((select p.in_app_enabled from public.notification_preferences p where p.user_id=new.assigned_to and p.category='task'),true),
    coalesce((select p.email_enabled from public.notification_preferences p where p.user_id=new.assigned_to and p.category='task'),false),
    coalesce((select p.push_enabled from public.notification_preferences p where p.user_id=new.assigned_to and p.category='task'),false)
  into v_in_app,v_email,v_push;
  if v_in_app or v_email or v_push then
    insert into public.notifications(user_id,client_org_id,title,body,category,entity_id,in_app_visible)
    values(new.assigned_to,new.client_org_id,'New task assigned',new.title,'task',new.id,v_in_app);
  end if;
  return new;
end;
$$;
revoke all on function private.notify_task_assignee() from public,anon,authenticated;
