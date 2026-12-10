-- ADEROVA PULSE 0005: never reference NEW inside a DELETE trigger (idempotent re-apply of the corrected function)
create or replace function private.protect_last_owner() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_losing_owner boolean := false;
begin
  if old.role = 'agency_owner' and old.status = 'active' then
    if tg_op = 'DELETE' then
      v_losing_owner := true;
    else
      v_losing_owner := (new.role <> 'agency_owner' or new.status <> 'active');
    end if;
  end if;
  if v_losing_owner and not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = old.organization_id and m.role = 'agency_owner'
      and m.status = 'active' and m.id <> old.id
  ) then
    raise exception 'the agency must keep at least one active owner' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
