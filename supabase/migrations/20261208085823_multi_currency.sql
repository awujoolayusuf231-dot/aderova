-- ADEROVA PULSE 0016: Manual exchange rates and optional reporting-currency conversion.
create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  from_currency char(3) not null check (from_currency ~ '^[A-Z]{3}$'),
  to_currency char(3) not null check (to_currency ~ '^[A-Z]{3}$'),
  rate numeric not null check (rate > 0),
  rate_date date not null,
  source text not null default 'manual' check (source in ('manual','import','api')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  check (from_currency <> to_currency),
  unique (from_currency, to_currency, rate_date)
);
create index exchange_rates_lookup_idx on public.exchange_rates(from_currency, to_currency, rate_date desc);

create function private.guard_exchange_rates() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' then new.created_by := (select auth.uid()); else new.created_by := old.created_by; end if;
    if new.source = 'api' then new.source := 'manual'; end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_exchange_rates() from public, anon, authenticated;
create trigger guard_exchange_rates before insert or update on public.exchange_rates
for each row execute function private.guard_exchange_rates();
create trigger audit_exchange_rates after insert or update or delete on public.exchange_rates
for each row execute function private.audit_row_change();

alter table public.exchange_rates enable row level security;
revoke all on public.exchange_rates from anon, authenticated;
grant select, insert, update, delete on public.exchange_rates to authenticated;
create policy exchange_rates_select on public.exchange_rates for select to authenticated
using ((select private.has_any_membership()));
create policy exchange_rates_insert on public.exchange_rates for insert to authenticated
with check (coalesce((select private.agency_role()) in ('agency_owner','agency_admin'), false));
create policy exchange_rates_update on public.exchange_rates for update to authenticated
using (coalesce((select private.agency_role()) in ('agency_owner','agency_admin'), false))
with check (coalesce((select private.agency_role()) in ('agency_owner','agency_admin'), false));
create policy exchange_rates_delete on public.exchange_rates for delete to authenticated
using (coalesce((select private.agency_role()) in ('agency_owner','agency_admin'), false));

create function private.fx_direct(p_from char(3), p_to char(3), p_date date) returns numeric
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select r.rate from public.exchange_rates r where r.from_currency = p_from and r.to_currency = p_to and r.rate_date <= p_date order by r.rate_date desc limit 1),
    (select 1 / r.rate from public.exchange_rates r where r.from_currency = p_to and r.to_currency = p_from and r.rate_date <= p_date order by r.rate_date desc limit 1)
  )
$$;
revoke all on function private.fx_direct(char, char, date) from public, anon, authenticated;

create function private.fx_rate(p_from char(3), p_to char(3), p_date date) returns numeric
language sql stable security definer set search_path = ''
as $$
  select case
    when p_from = p_to then 1::numeric
    else coalesce(private.fx_direct(p_from, p_to, p_date), private.fx_direct(p_from, 'USD', p_date) * private.fx_direct('USD', p_to, p_date))
  end
$$;
revoke all on function private.fx_rate(char, char, date) from public, anon;
grant execute on function private.fx_rate(char, char, date) to authenticated;

create or replace function public.commerce_summary(p_from date, p_to date, p_client uuid default null, p_currency char(3) default null, p_report_currency char(3) default null)
returns table (
  currency char(3), orders_counted bigint, gross_revenue numeric, refunds numeric, net_revenue numeric,
  attributed_revenue numeric, unattributed_revenue numeric, product_costs numeric, fulfilment_expenses numeric,
  payment_fees numeric, ad_spend numeric, contribution numeric, clients bigint, unconverted bigint
)
language sql stable set search_path = ''
as $$
  with eligible as (
    select o.id from public.organizations o
    where o.type = 'client' and (p_client is null or o.id = p_client)
      and private.can_access_module(o.id, 'sales') and private.can_access_module(o.id, 'campaigns')
  ), ord as (
    select x.id, x.client_org_id, coalesce(p_report_currency, x.currency) as grp, x.total_amount, x.refunded_amount, x.campaign_id,
           case when p_report_currency is null or x.currency = p_report_currency then 1::numeric
                else private.fx_rate(x.currency, p_report_currency, x.order_date) end as fx
    from public.orders x join eligible e on e.id = x.client_org_id
    where x.order_date between p_from and p_to and x.payment_status = 'paid' and x.fulfilment_status <> 'cancelled'
      and (p_currency is null or x.currency = p_currency)
  ), rev as (
    select grp, count(*) as n,
           coalesce(sum(total_amount * fx), 0) as gross, coalesce(sum(refunded_amount * fx), 0) as ref,
           coalesce(sum((total_amount - refunded_amount) * fx), 0) as net,
           coalesce(sum(case when campaign_id is not null then (total_amount - refunded_amount) * fx else 0 end), 0) as attr,
           count(distinct client_org_id) as clients, count(*) filter (where fx is null) as missing
    from ord group by grp
  ), cost as (
    select ord.grp, sum(i.quantity * i.unit_cost * ord.fx) as c
    from ord join public.order_items i on i.order_id = ord.id group by ord.grp
  ), exp as (
    select coalesce(p_report_currency, x.currency) as grp,
           coalesce(sum(case when x.category <> 'payment_processing' then x.amount * f.v else 0 end), 0) as fe,
           coalesce(sum(case when x.category = 'payment_processing' then x.amount * f.v else 0 end), 0) as pf,
           count(*) filter (where f.v is null) as missing
    from public.expenses x join eligible e on e.id = x.client_org_id
    cross join lateral (select case when p_report_currency is null or x.currency = p_report_currency then 1::numeric
                                    else private.fx_rate(x.currency, p_report_currency, x.expense_date) end as v) f
    where x.expense_date between p_from and p_to and (p_currency is null or x.currency = p_currency)
    group by coalesce(p_report_currency, x.currency)
  ), spend as (
    select coalesce(p_report_currency, c.currency) as grp, coalesce(sum(m.spend * f.v), 0) as s, count(*) filter (where f.v is null) as missing
    from public.campaign_daily_metrics m join public.campaigns c on c.id = m.campaign_id join eligible e on e.id = c.client_org_id
    cross join lateral (select case when p_report_currency is null or c.currency = p_report_currency then 1::numeric
                                    else private.fx_rate(c.currency, p_report_currency, m.metric_date) end as v) f
    where m.metric_date between p_from and p_to and (p_currency is null or c.currency = p_currency)
    group by coalesce(p_report_currency, c.currency)
  ), cur as (
    select grp from rev union select grp from exp union select grp from spend
  )
  select cur.grp::char(3),
         coalesce(rev.n, 0)::bigint, coalesce(rev.gross, 0)::numeric, coalesce(rev.ref, 0)::numeric, coalesce(rev.net, 0)::numeric,
         coalesce(rev.attr, 0)::numeric, (coalesce(rev.net, 0) - coalesce(rev.attr, 0))::numeric,
         coalesce(cost.c, 0)::numeric, coalesce(exp.fe, 0)::numeric, coalesce(exp.pf, 0)::numeric, coalesce(spend.s, 0)::numeric,
         (coalesce(rev.net, 0) - coalesce(cost.c, 0) - coalesce(exp.fe, 0) - coalesce(exp.pf, 0) - coalesce(spend.s, 0))::numeric,
         coalesce(rev.clients, 0)::bigint,
         (coalesce(rev.missing, 0) + coalesce(exp.missing, 0) + coalesce(spend.missing, 0))::bigint
  from cur
  left join rev on rev.grp = cur.grp
  left join cost on cost.grp = cur.grp
  left join exp on exp.grp = cur.grp
  left join spend on spend.grp = cur.grp
  order by 12 desc
$$;

create or replace function public.commerce_series(p_from date, p_to date, p_client uuid default null, p_currency char(3) default null, p_report_currency char(3) default null)
returns table (day date, spend numeric, net_revenue numeric, attributed_revenue numeric)
language sql stable set search_path = ''
as $$
  with eligible as (
    select o.id from public.organizations o
    where o.type = 'client' and (p_client is null or o.id = p_client)
      and private.can_access_module(o.id, 'sales') and private.can_access_module(o.id, 'campaigns')
  ), s as (
    select m.metric_date as d, sum(m.spend * f.v) as v
    from public.campaign_daily_metrics m join public.campaigns c on c.id = m.campaign_id join eligible e on e.id = c.client_org_id
    cross join lateral (select case when p_report_currency is null or c.currency = p_report_currency then 1::numeric
                                    else private.fx_rate(c.currency, p_report_currency, m.metric_date) end as v) f
    where m.metric_date between p_from and p_to and (p_currency is null or c.currency = p_currency)
    group by m.metric_date
  ), r as (
    select x.order_date as d, sum((x.total_amount - x.refunded_amount) * f.v) as net,
           sum(case when x.campaign_id is not null then (x.total_amount - x.refunded_amount) * f.v else 0 end) as attr
    from public.orders x join eligible e on e.id = x.client_org_id
    cross join lateral (select case when p_report_currency is null or x.currency = p_report_currency then 1::numeric
                                    else private.fx_rate(x.currency, p_report_currency, x.order_date) end as v) f
    where x.order_date between p_from and p_to and x.payment_status = 'paid' and x.fulfilment_status <> 'cancelled'
      and (p_currency is null or x.currency = p_currency)
    group by x.order_date
  )
  select g::date, coalesce(s.v, 0)::numeric, coalesce(r.net, 0)::numeric, coalesce(r.attr, 0)::numeric
  from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g
  left join s on s.d = g::date
  left join r on r.d = g::date
  order by 1
$$;

create or replace function public.missing_rates(p_from date, p_to date, p_report_currency char(3), p_client uuid default null)
returns table(currency char(3), records bigint, first_date date, last_date date)
language sql stable set search_path = ''
as $$
  with rows_ as (
    select c.currency as cur, m.metric_date as d
    from public.campaign_daily_metrics m join public.campaigns c on c.id = m.campaign_id
    where m.metric_date between p_from and p_to and (p_client is null or c.client_org_id = p_client)
    union all
    select x.currency, x.order_date from public.orders x
    where x.order_date between p_from and p_to and x.payment_status = 'paid' and x.fulfilment_status <> 'cancelled'
      and (p_client is null or x.client_org_id = p_client)
    union all
    select x.currency, x.expense_date from public.expenses x
    where x.expense_date between p_from and p_to and (p_client is null or x.client_org_id = p_client)
  )
  select r.cur::char(3), count(*)::bigint, min(r.d), max(r.d)
  from rows_ r
  where r.cur <> p_report_currency and private.fx_rate(r.cur, p_report_currency, r.d) is null
  group by r.cur order by 2 desc
$$;

revoke all on function public.commerce_summary(date, date, uuid, char, char) from public, anon;
revoke all on function public.commerce_series(date, date, uuid, char, char) from public, anon;
revoke all on function public.missing_rates(date, date, char, uuid) from public, anon;
grant execute on function public.commerce_summary(date, date, uuid, char, char) to authenticated;
grant execute on function public.commerce_series(date, date, uuid, char, char) to authenticated;
grant execute on function public.missing_rates(date, date, char, uuid) to authenticated;
