-- ADEROVA PULSE 0015: create_order / set_order_items, translating ONLY the order-total constraint into a friendly message
-- (the first deployment used a broader handler that mislabelled other check violations; fixed here).
create function public.create_order(
  p_client uuid, p_customer_name text, p_items jsonb, p_order_number text default null, p_customer_id uuid default null,
  p_lead_id uuid default null, p_campaign_id uuid default null, p_order_date date default current_date,
  p_payment_status public.payment_status default 'pending', p_fulfilment_status public.fulfilment_status default 'pending',
  p_discount numeric default 0, p_shipping numeric default 0, p_notes text default null
) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order uuid := gen_random_uuid();
  v_constraint text;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not private.can_access_module(p_client, 'sales') then
    raise exception 'you are not allowed to add orders for this client' using errcode = '42501';
  end if;
  begin
    insert into public.orders (id, client_org_id, order_number, customer_id, lead_id, campaign_id, customer_name, order_date,
                               payment_status, fulfilment_status, discount_amount, shipping_amount, notes)
    values (v_order, p_client, coalesce(p_order_number, ''), p_customer_id, p_lead_id, p_campaign_id, btrim(coalesce(p_customer_name, '')),
            coalesce(p_order_date, current_date), p_payment_status, p_fulfilment_status, coalesce(p_discount, 0), coalesce(p_shipping, 0),
            nullif(btrim(coalesce(p_notes, '')), ''));
    perform private.insert_order_items(v_order, p_client, p_items);
  exception
    when unique_violation then
      raise exception 'that order number is already used for this client';
    when check_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'orders_total_covers_refunds_check' then
        raise exception 'the discount cannot be larger than the order value';
      end if;
      raise;
  end;
  return v_order;
end;
$$;

create function public.set_order_items(p_order uuid, p_items jsonb) returns void
language plpgsql set search_path = ''
as $$
declare
  v_org uuid;
  v_constraint text;
begin
  select client_org_id into v_org from public.orders where id = p_order;
  if v_org is null then raise exception 'order not found'; end if;
  if not private.can_access_module(v_org, 'sales') then
    raise exception 'you are not allowed to change this order' using errcode = '42501';
  end if;
  begin
    delete from public.order_items where order_id = p_order;
    perform private.insert_order_items(p_order, v_org, p_items);
  exception when check_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'orders_total_covers_refunds_check' then
      raise exception 'the order total cannot be lower than the amount already refunded or the discount';
    end if;
    raise;
  end;
end;
$$;

revoke all on function public.create_order(uuid, text, jsonb, text, uuid, uuid, uuid, date, public.payment_status, public.fulfilment_status, numeric, numeric, text) from public, anon;
revoke all on function public.set_order_items(uuid, jsonb) from public, anon;
grant execute on function public.create_order(uuid, text, jsonb, text, uuid, uuid, uuid, date, public.payment_status, public.fulfilment_status, numeric, numeric, text) to authenticated;
grant execute on function public.set_order_items(uuid, jsonb) to authenticated;
