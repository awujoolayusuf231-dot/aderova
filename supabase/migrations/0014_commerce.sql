-- ADEROVA PULSE 0014: products, orders, order items, refunds, expenses, profitability aggregates (Phase 2.5)
create type public.payment_status as enum ('pending', 'paid', 'failed');
create type public.fulfilment_status as enum ('pending', 'processing', 'shipped', 'delivered', 'cancelled');
create type public.expense_category as enum ('delivery', 'packaging', 'fulfilment', 'payment_processing', 'other');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 200),
  category text check (category is null or char_length(category) <= 120),
  sku text check (sku is null or char_length(sku) <= 80),
  selling_price numeric(14, 2) not null default 0 check (selling_price >= 0),
  cost_price numeric(14, 2) not null default 0 check (cost_price >= 0),
  track_inventory boolean not null default false,
  stock_quantity integer check (stock_quantity is null or stock_quantity >= 0),
  reorder_level integer check (reorder_level is null or reorder_level >= 0),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index products_sku_unique on public.products (client_org_id, lower(sku)) where sku is not null;
create index products_client_idx on public.products (client_org_id, is_active);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  order_number text not null check (char_length(btrim(order_number)) between 1 and 60),
  customer_id uuid references public.customers (id) on delete set null,
  lead_id uuid references public.leads (id) on delete set null,
  campaign_id uuid references public.campaigns (id) on delete set null,
  customer_name text not null check (char_length(btrim(customer_name)) between 2 and 160),
  order_date date not null default current_date,
  payment_status public.payment_status not null default 'pending',
  fulfilment_status public.fulfilment_status not null default 'pending',
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  items_total numeric(14, 2) not null default 0 check (items_total >= 0),
  discount_amount numeric(14, 2) not null default 0 check (discount_amount >= 0),
  shipping_amount numeric(14, 2) not null default 0 check (shipping_amount >= 0),
  total_amount numeric(14, 2) generated always as (items_total - discount_amount + shipping_amount) stored,
  refunded_amount numeric(14, 2) not null default 0 check (refunded_amount >= 0),
  notes text check (notes is null or char_length(notes) <= 2000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_total_covers_refunds_check check (items_total - discount_amount + shipping_amount >= refunded_amount)
);
create unique index orders_number_unique on public.orders (client_org_id, lower(order_number));
create index orders_client_date_idx on public.orders (client_org_id, order_date desc);
create index orders_customer_idx on public.orders (customer_id);
create index orders_lead_idx on public.orders (lead_id);
create index orders_campaign_idx on public.orders (campaign_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  product_name text not null check (char_length(btrim(product_name)) between 1 and 200),
  quantity integer not null check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  unit_cost numeric(14, 2) not null default 0 check (unit_cost >= 0),
  line_total numeric(14, 2) generated always as (quantity * unit_price) stored,
  created_at timestamptz not null default now()
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  reason text check (reason is null or char_length(reason) <= 500),
  refunded_at date not null default current_date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index refunds_order_idx on public.refunds (order_id);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  client_org_id uuid not null references public.organizations (id) on delete cascade,
  category public.expense_category not null,
  amount numeric(14, 2) not null check (amount > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  expense_date date not null default current_date,
  description text check (description is null or char_length(description) <= 300),
  order_id uuid references public.orders (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index expenses_client_date_idx on public.expenses (client_org_id, expense_date);

create trigger set_updated_at before update on public.products for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.orders for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.expenses for each row execute function private.set_updated_at();

create or replace function private.guard_organizations() returns trigger
language plpgsql set search_path = ''
as $$
declare v_role public.app_role;
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
    return new;
  end if;
  if new.base_currency is distinct from old.base_currency
     and (exists (select 1 from public.campaigns where client_org_id = new.id)
          or exists (select 1 from public.orders where client_org_id = new.id)
          or exists (select 1 from public.expenses where client_org_id = new.id)) then
    raise exception 'reporting currency cannot change after money has been recorded' using errcode = '23514';
  end if;
  if (select auth.uid()) is null then return new; end if;
  if new.type is distinct from old.type or new.created_by is distinct from old.created_by then
    raise exception 'organization type and creator are immutable' using errcode = '42501';
  end if;
  v_role := private.agency_role();
  if v_role is distinct from 'agency_owner' and v_role is distinct from 'agency_admin' then
    if new.slug is distinct from old.slug
       or new.status is distinct from old.status
       or new.base_currency is distinct from old.base_currency then
      raise exception 'only agency owner or admin can change slug, status or base currency' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create function private.guard_products() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.organizations where id = new.client_org_id and type = 'client') then
    raise exception 'client organization not found' using errcode = '23503';
  end if;
  if tg_op = 'UPDATE' and new.client_org_id <> old.client_org_id then
    raise exception 'a product cannot move to another client' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  new.sku := nullif(btrim(coalesce(new.sku, '')), '');
  return new;
end;
$$;
create trigger guard_products before insert or update on public.products
  for each row execute function private.guard_products();

create function private.guard_orders() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_currency char(3);
  v_internal boolean := coalesce(current_setting('app.order_internal', true), 'off') = 'on';
begin
  if tg_op = 'INSERT' then
    select base_currency into v_currency from public.organizations where id = new.client_org_id and type = 'client';
    if v_currency is null then raise exception 'client organization not found' using errcode = '23503'; end if;
    new.currency := v_currency;
    new.items_total := 0;
    new.refunded_amount := 0;
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
    if btrim(coalesce(new.order_number, '')) = '' then
      new.order_number := 'ORD-' || to_char(new.order_date, 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));
    end if;
  else
    if new.client_org_id <> old.client_org_id then
      raise exception 'an order cannot move to another client' using errcode = '42501';
    end if;
    new.currency := old.currency;
    new.created_by := old.created_by;
    if not v_internal then
      new.items_total := old.items_total;
      new.refunded_amount := old.refunded_amount;
    end if;
  end if;
  new.order_number := btrim(new.order_number);
  if new.customer_id is not null and not exists (select 1 from public.customers where id = new.customer_id and client_org_id = new.client_org_id) then
    raise exception 'the customer belongs to a different client' using errcode = '23514';
  end if;
  if new.lead_id is not null and not exists (select 1 from public.leads where id = new.lead_id and client_org_id = new.client_org_id) then
    raise exception 'the lead belongs to a different client' using errcode = '23514';
  end if;
  if new.campaign_id is not null and not exists (select 1 from public.campaigns where id = new.campaign_id and client_org_id = new.client_org_id) then
    raise exception 'the campaign belongs to a different client' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_orders before insert or update on public.orders
  for each row execute function private.guard_orders();

create function private.guard_order_items() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  select client_org_id into new.client_org_id from public.orders where id = new.order_id;
  if new.client_org_id is null then raise exception 'order not found' using errcode = '23503'; end if;
  if tg_op = 'UPDATE' and new.order_id <> old.order_id then
    raise exception 'an item cannot move to another order' using errcode = '42501';
  end if;
  if new.product_id is not null and not exists (select 1 from public.products where id = new.product_id and client_org_id = new.client_org_id) then
    raise exception 'the product belongs to a different client' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_order_items before insert or update on public.order_items
  for each row execute function private.guard_order_items();

create function private.recalc_order_items() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_order uuid := coalesce(new.order_id, old.order_id);
begin
  perform set_config('app.order_internal', 'on', true);
  update public.orders set items_total = coalesce((select sum(line_total) from public.order_items where order_id = v_order), 0) where id = v_order;
  perform set_config('app.order_internal', 'off', true);
  return null;
end;
$$;
create trigger recalc_order_items after insert or update or delete on public.order_items
  for each row execute function private.recalc_order_items();

create function private.guard_refunds() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders where id = new.order_id for update;
  if not found then raise exception 'order not found' using errcode = '23503'; end if;
  new.client_org_id := v_order.client_org_id;
  if v_order.payment_status <> 'paid' then
    raise exception 'only paid orders can be refunded' using errcode = '23514';
  end if;
  if new.amount > v_order.total_amount - v_order.refunded_amount then
    raise exception 'the refund is more than the remaining order value' using errcode = '23514';
  end if;
  if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  return new;
end;
$$;
create trigger guard_refunds before insert on public.refunds
  for each row execute function private.guard_refunds();

create function private.recalc_refunds() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_order uuid := coalesce(new.order_id, old.order_id);
begin
  perform set_config('app.order_internal', 'on', true);
  update public.orders set refunded_amount = coalesce((select sum(amount) from public.refunds where order_id = v_order), 0) where id = v_order;
  perform set_config('app.order_internal', 'off', true);
  return null;
end;
$$;
create trigger recalc_refunds after insert or delete on public.refunds
  for each row execute function private.recalc_refunds();

create function private.guard_expenses() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_currency char(3);
begin
  if tg_op = 'INSERT' then
    select base_currency into v_currency from public.organizations where id = new.client_org_id and type = 'client';
    if v_currency is null then raise exception 'client organization not found' using errcode = '23503'; end if;
    new.currency := v_currency;
    if (select auth.uid()) is not null then new.created_by := (select auth.uid()); end if;
  else
    if new.client_org_id <> old.client_org_id then
      raise exception 'an expense cannot move to another client' using errcode = '42501';
    end if;
    new.currency := old.currency;
    new.created_by := old.created_by;
  end if;
  if new.order_id is not null and not exists (select 1 from public.orders where id = new.order_id and client_org_id = new.client_org_id) then
    raise exception 'the order belongs to a different client' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger guard_expenses before insert or update on public.expenses
  for each row execute function private.guard_expenses();

create trigger audit_products after insert or update or delete on public.products for each row execute function private.audit_row_change();
create trigger audit_orders after insert or update or delete on public.orders for each row execute function private.audit_row_change();
create trigger audit_refunds after insert or delete on public.refunds for each row execute function private.audit_row_change();
create trigger audit_expenses after insert or update or delete on public.expenses for each row execute function private.audit_row_change();

alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.refunds enable row level security;
alter table public.expenses enable row level security;

revoke all on public.products, public.orders, public.order_items, public.refunds, public.expenses from anon, authenticated;
grant select, insert, update, delete on public.products, public.orders, public.order_items, public.expenses to authenticated;
grant select, insert, delete on public.refunds to authenticated;

create policy orders_select on public.orders for select to authenticated using ((select private.can_access_module(client_org_id, 'sales')));
create policy orders_insert on public.orders for insert to authenticated with check ((select private.can_access_module(client_org_id, 'sales')));
create policy orders_update on public.orders for update to authenticated
  using ((select private.can_access_module(client_org_id, 'sales'))) with check ((select private.can_access_module(client_org_id, 'sales')));
create policy orders_delete on public.orders for delete to authenticated using ((select private.can_manage_client(client_org_id)));

create policy order_items_select on public.order_items for select to authenticated using ((select private.can_access_module(client_org_id, 'sales')));
create policy order_items_insert on public.order_items for insert to authenticated with check ((select private.can_access_module(client_org_id, 'sales')));
create policy order_items_update on public.order_items for update to authenticated
  using ((select private.can_access_module(client_org_id, 'sales'))) with check ((select private.can_access_module(client_org_id, 'sales')));
create policy order_items_delete on public.order_items for delete to authenticated using ((select private.can_access_module(client_org_id, 'sales')));

create policy refunds_select on public.refunds for select to authenticated using ((select private.can_access_module(client_org_id, 'sales')));
create policy refunds_insert on public.refunds for insert to authenticated with check ((select private.can_access_module(client_org_id, 'sales')));
create policy refunds_delete on public.refunds for delete to authenticated using ((select private.can_manage_client(client_org_id)));

create policy products_select on public.products for select to authenticated using ((select private.can_access_module(client_org_id, 'sales')));
create policy products_insert on public.products for insert to authenticated with check ((select private.can_write_module(client_org_id, 'sales')));
create policy products_update on public.products for update to authenticated
  using ((select private.can_write_module(client_org_id, 'sales'))) with check ((select private.can_write_module(client_org_id, 'sales')));
create policy products_delete on public.products for delete to authenticated using ((select private.can_manage_client(client_org_id)));

create policy expenses_select on public.expenses for select to authenticated using ((select private.can_access_module(client_org_id, 'sales')));
create policy expenses_insert on public.expenses for insert to authenticated with check ((select private.can_write_module(client_org_id, 'sales')));
create policy expenses_update on public.expenses for update to authenticated
  using ((select private.can_write_module(client_org_id, 'sales'))) with check ((select private.can_write_module(client_org_id, 'sales')));
create policy expenses_delete on public.expenses for delete to authenticated using ((select private.can_manage_client(client_org_id)));

create view public.order_overview with (security_invoker = true) as
select o.*,
       camp.name as campaign_name,
       case when o.refunded_amount = 0 then 'none' when o.refunded_amount >= o.total_amount then 'full' else 'partial' end as refund_status,
       case when o.campaign_id is not null then 'attributed' else 'unattributed' end as attribution_status,
       (o.payment_status = 'paid' and o.fulfilment_status <> 'cancelled') as counted,
       (select count(*) from public.order_items i where i.order_id = o.id)::integer as items_count
from public.orders o
left join public.campaigns camp on camp.id = o.campaign_id;
revoke all on public.order_overview from anon, authenticated;
grant select on public.order_overview to authenticated;

create function private.insert_order_items(p_order uuid, p_org uuid, p_items jsonb) returns void
language plpgsql set search_path = ''
as $$
declare
  v_item jsonb;
  v_product public.products%rowtype;
  v_name text;
  v_qty integer;
  v_price numeric;
  v_cost numeric;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'add at least one item';
  end if;
  if jsonb_array_length(p_items) > 100 then raise exception 'an order is limited to 100 items'; end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    v_product := null;
    if nullif(v_item ->> 'product_id', '') is not null then
      select * into v_product from public.products where id = (v_item ->> 'product_id')::uuid and client_org_id = p_org;
      if not found then raise exception 'a product was not found for this client'; end if;
    end if;
    v_name := coalesce(nullif(btrim(coalesce(v_item ->> 'name', '')), ''), v_product.name);
    if v_name is null then raise exception 'every item needs a name'; end if;
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty < 1 then raise exception 'quantity must be 1 or more'; end if;
    v_price := coalesce(nullif(v_item ->> 'unit_price', '')::numeric, v_product.selling_price);
    if v_price is null or v_price < 0 then raise exception 'unit price must be 0 or more'; end if;
    v_cost := coalesce(nullif(v_item ->> 'unit_cost', '')::numeric, v_product.cost_price, 0);
    if v_cost < 0 then raise exception 'unit cost must be 0 or more'; end if;
    insert into public.order_items (order_id, product_id, product_name, quantity, unit_price, unit_cost)
    values (p_order, v_product.id, left(v_name, 200), v_qty, round(v_price, 2), round(v_cost, 2));
  end loop;
end;
$$;
revoke all on function private.insert_order_items(uuid, uuid, jsonb) from public, anon;
grant execute on function private.insert_order_items(uuid, uuid, jsonb) to authenticated;

-- create_order and set_order_items are defined in 0015 (error handling refined after first deployment).
-- On a fresh database, run 0015 after this file.

create function public.commerce_summary(p_from date, p_to date, p_client uuid default null, p_currency char(3) default null)
returns table (
  currency char(3), orders_counted bigint, gross_revenue numeric, refunds numeric, net_revenue numeric,
  attributed_revenue numeric, unattributed_revenue numeric, product_costs numeric, fulfilment_expenses numeric,
  payment_fees numeric, ad_spend numeric, contribution numeric, clients bigint
)
language sql stable set search_path = ''
as $$
  with eligible as (
    select o.id from public.organizations o
    where o.type = 'client' and (p_client is null or o.id = p_client)
      and private.can_access_module(o.id, 'sales') and private.can_access_module(o.id, 'campaigns')
  ), ord as (
    select x.id, x.client_org_id, x.currency, x.total_amount, x.refunded_amount, x.campaign_id
    from public.orders x join eligible e on e.id = x.client_org_id
    where x.order_date between p_from and p_to and x.payment_status = 'paid' and x.fulfilment_status <> 'cancelled'
      and (p_currency is null or x.currency = p_currency)
  ), rev as (
    select currency, count(*) as n, sum(total_amount) as gross, sum(refunded_amount) as ref,
           sum(total_amount - refunded_amount) as net,
           sum(case when campaign_id is not null then total_amount - refunded_amount else 0 end) as attr,
           count(distinct client_org_id) as clients
    from ord group by currency
  ), cost as (
    select ord.currency, sum(i.quantity * i.unit_cost) as c from ord join public.order_items i on i.order_id = ord.id group by ord.currency
  ), exp as (
    select x.currency,
           sum(case when x.category <> 'payment_processing' then x.amount else 0 end) as f,
           sum(case when x.category = 'payment_processing' then x.amount else 0 end) as p
    from public.expenses x join eligible e on e.id = x.client_org_id
    where x.expense_date between p_from and p_to and (p_currency is null or x.currency = p_currency)
    group by x.currency
  ), spend as (
    select c.currency, sum(m.spend) as s
    from public.campaign_daily_metrics m join public.campaigns c on c.id = m.campaign_id join eligible e on e.id = c.client_org_id
    where m.metric_date between p_from and p_to and (p_currency is null or c.currency = p_currency)
    group by c.currency
  ), cur as (
    select currency from rev union select currency from exp union select currency from spend
  )
  select cur.currency,
         coalesce(rev.n, 0)::bigint, coalesce(rev.gross, 0)::numeric, coalesce(rev.ref, 0)::numeric, coalesce(rev.net, 0)::numeric,
         coalesce(rev.attr, 0)::numeric, (coalesce(rev.net, 0) - coalesce(rev.attr, 0))::numeric,
         coalesce(cost.c, 0)::numeric, coalesce(exp.f, 0)::numeric, coalesce(exp.p, 0)::numeric, coalesce(spend.s, 0)::numeric,
         (coalesce(rev.net, 0) - coalesce(cost.c, 0) - coalesce(exp.f, 0) - coalesce(exp.p, 0) - coalesce(spend.s, 0))::numeric,
         coalesce(rev.clients, 0)::bigint
  from cur
  left join rev on rev.currency = cur.currency
  left join cost on cost.currency = cur.currency
  left join exp on exp.currency = cur.currency
  left join spend on spend.currency = cur.currency
  order by 12 desc
$$;

create function public.commerce_series(p_from date, p_to date, p_client uuid default null, p_currency char(3) default null)
returns table (day date, spend numeric, net_revenue numeric, attributed_revenue numeric)
language sql stable set search_path = ''
as $$
  with eligible as (
    select o.id from public.organizations o
    where o.type = 'client' and (p_client is null or o.id = p_client)
      and private.can_access_module(o.id, 'sales') and private.can_access_module(o.id, 'campaigns')
  ), s as (
    select m.metric_date as d, sum(m.spend) as v
    from public.campaign_daily_metrics m join public.campaigns c on c.id = m.campaign_id join eligible e on e.id = c.client_org_id
    where m.metric_date between p_from and p_to and (p_currency is null or c.currency = p_currency)
    group by m.metric_date
  ), r as (
    select x.order_date as d, sum(x.total_amount - x.refunded_amount) as net,
           sum(case when x.campaign_id is not null then x.total_amount - x.refunded_amount else 0 end) as attr
    from public.orders x join eligible e on e.id = x.client_org_id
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

revoke all on function public.commerce_summary(date, date, uuid, char) from public, anon;
revoke all on function public.commerce_series(date, date, uuid, char) from public, anon;
grant execute on function public.commerce_summary(date, date, uuid, char) to authenticated;
grant execute on function public.commerce_series(date, date, uuid, char) to authenticated;
