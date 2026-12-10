-- Allow trusted provider syncs to correct source currency after metric history exists.
-- Browser-authenticated users remain unable to relabel historical campaign spend.

create or replace function private.guard_campaigns() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_currency char(3);
  v_account_org uuid;
  v_claim_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    auth.jwt() ->> 'role',
    ''
  );
  v_service_role boolean := v_claim_role = 'service_role';
begin
  if tg_op = 'INSERT' then
    select base_currency into v_currency
    from public.organizations
    where id = new.client_org_id and type = 'client';
    if v_currency is null then
      raise exception 'client organization not found' using errcode = '23503';
    end if;
    if v_service_role then
      new.currency := coalesce(new.currency, v_currency);
    else
      new.currency := v_currency;
    end if;
    if (select auth.uid()) is not null then
      new.created_by := (select auth.uid());
    end if;
  else
    if new.client_org_id <> old.client_org_id then
      raise exception 'a campaign cannot move to another client' using errcode = '42501';
    end if;
    if not v_service_role then
      if new.currency is distinct from old.currency
         and exists (
           select 1 from public.campaign_daily_metrics
           where campaign_id = old.id
         ) then
        raise exception 'the currency cannot change after metrics are recorded' using errcode = '23514';
      end if;
      new.currency := old.currency;
    end if;
    new.created_by := old.created_by;
  end if;

  if new.ad_account_id is not null then
    select client_org_id into v_account_org
    from public.ad_accounts where id = new.ad_account_id;
    if v_account_org is distinct from new.client_org_id then
      raise exception 'the ad account belongs to a different client' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
