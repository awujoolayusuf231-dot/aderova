-- Harden report scheduling permissions: only schedule managers can configure schedules;
-- delivery history is read-only to authenticated users and worker-owned fields stay server-owned.
revoke all on public.report_schedules, public.report_schedule_recipients, public.report_schedule_runs from public, anon, authenticated;
grant select, insert, update, delete on public.report_schedules to authenticated;
grant select, insert, delete on public.report_schedule_recipients to authenticated;
grant select on public.report_schedule_runs to authenticated;
grant all on public.report_schedules, public.report_schedule_recipients, public.report_schedule_runs to service_role;

drop policy if exists report_schedules_insert on public.report_schedules;
create policy report_schedules_insert on public.report_schedules for insert to authenticated
with check (
  created_by = (select auth.uid())
  and ((select private.agency_role()) in ('agency_owner','agency_admin') or (select private.is_client_owner(client_org_id)))
);

create or replace function private.protect_report_schedule_worker_fields()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and (
    new.client_org_id is distinct from old.client_org_id
    or new.created_by is distinct from old.created_by
    or new.last_run_at is distinct from old.last_run_at
    or new.next_run_at is distinct from old.next_run_at
    or new.locked_until is distinct from old.locked_until
  ) then
    raise exception 'Schedule ownership and worker timing fields are server-managed';
  end if;
  return new;
end;
$$;
revoke all on function private.protect_report_schedule_worker_fields() from public, anon, authenticated;
drop trigger if exists report_schedule_worker_fields_guard on public.report_schedules;
create trigger report_schedule_worker_fields_guard before update on public.report_schedules
for each row execute function private.protect_report_schedule_worker_fields();
