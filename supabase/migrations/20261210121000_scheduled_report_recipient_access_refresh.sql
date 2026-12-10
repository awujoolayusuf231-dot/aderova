-- Exclude disabled or no-longer-authorized recipients at delivery time.
create or replace function public.claim_due_report_schedules(p_limit integer default 10)
returns table(schedule_id uuid, client_org_id uuid, frequency text, day_of_week smallint, day_of_month smallint, send_hour smallint, timezone text, recipient_ids uuid[])
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select s.id from public.report_schedules s
    where s.enabled and s.next_run_at <= now() and (s.locked_until is null or s.locked_until < now())
    order by s.next_run_at for update skip locked
    limit greatest(1, least(coalesce(p_limit,10),25))
  ), claimed as (
    update public.report_schedules s set locked_until = now() + interval '20 minutes', updated_at = now()
    from due where s.id = due.id
    returning s.id, s.client_org_id, s.frequency, s.day_of_week, s.day_of_month, s.send_hour, s.timezone
  )
  select c.id, c.client_org_id, c.frequency, c.day_of_week, c.day_of_month, c.send_hour, c.timezone,
    coalesce(array_agg(r.user_id) filter (where r.user_id is not null), '{}'::uuid[])
  from claimed c
  left join public.report_schedule_recipients r on r.schedule_id = c.id
    and exists (select 1 from public.profiles p where p.id = r.user_id and p.is_active)
    and (
      exists (select 1 from public.organization_memberships m
        where m.organization_id = c.client_org_id and m.user_id = r.user_id and m.status = 'active')
      or exists (select 1 from public.agency_client_assignments a
        where a.client_org_id = c.client_org_id and a.user_id = r.user_id)
    )
  group by c.id, c.client_org_id, c.frequency, c.day_of_week, c.day_of_month, c.send_hour, c.timezone;
end;
$$;
revoke all on function public.claim_due_report_schedules(integer) from public, anon, authenticated;
grant execute on function public.claim_due_report_schedules(integer) to service_role;
