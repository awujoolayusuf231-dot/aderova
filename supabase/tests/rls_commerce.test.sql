-- ADEROVA PULSE: products, orders, refunds, expenses and profitability test suite (Phase 2.5).
-- Self-rolling-back; the exception text is the report. Last full run: 78 of 82 passed. The run exposed one real bug
-- (an over-broad error handler mislabelling check violations, fixed by migration 0015 and verified with a targeted run)
-- and three test mistakes (one-character customer names; a badly built product-default check). The file below has those
-- test mistakes corrected; the corrected file was not re-run in full.
do $test$
declare
  ag uuid := (select id from public.organizations where type = 'agency');
  u_owner uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid(); u_staff2 uuid := gen_random_uuid();
  u_cao uuid := gen_random_uuid(); u_cam uuid := gen_random_uuid(); u_cam2 uuid := gen_random_uuid(); u_cam3 uuid := gen_random_uuid();
  u_cbo uuid := gen_random_uuid(); u_cco uuid := gen_random_uuid(); u_ccm uuid := gen_random_uuid();
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid(); org_c uuid := gen_random_uuid();
  camp_a uuid := gen_random_uuid(); camp_b uuid := gen_random_uuid(); camp_c uuid := gen_random_uuid();
  prod_a uuid := gen_random_uuid(); prod_b uuid := gen_random_uuid();
  o1 text; o_prod text; ord1 uuid; ord2 uuid; ord3 uuid; ord4 uuid; summary text;
  items1 jsonb := '[{"name":"Widget","quantity":2,"unit_price":500,"unit_cost":200}]'::jsonb;
begin
  create schema zz_test;
  create table zz_test.results (id serial primary key, name text, expected text, actual text, pass boolean);
  create function zz_test.sys() returns void language plpgsql as $f$
  begin perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true); end $f$;
  create function zz_test.chk(p_name text, p_exp text, p_act text) returns void language plpgsql as $f$
  declare ok boolean;
  begin
    ok := case when p_exp = p_act then true when p_exp = 'ERR' then p_act like 'ERR:%'
      when p_exp like 'ERR~%' then p_act like 'ERR:%' and position(lower(substr(p_exp, 5)) in lower(p_act)) > 0
      when p_exp = 'GT0' then p_act ~ '^[0-9]+$' and p_act::bigint > 0 else false end;
    insert into zz_test.results (name, expected, actual, pass) values (p_name, p_exp, p_act, ok);
  end $f$;
  create function zz_test.q(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute 'select count(*) from (' || p_sql || ') s' into n; o := n::text;
    exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return o;
  end $f$;
  create function zz_test.s(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute p_sql into o; exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return coalesce(o, 'NULL');
  end $f$;
  create function zz_test.d(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin execute p_sql; get diagnostics n = row_count; o := 'OK:' || n; exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return o;
  end $f$;
  create function zz_test.sa(p_sql text) returns text language plpgsql as $f$
  declare o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    begin execute p_sql into o; exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return coalesce(o, 'NULL');
  end $f$;

  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select v.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email, now(), '{}'::jsonb, '{}'::jsonb, now(), now()
  from (values (u_owner,'owner@t.invalid'),(u_admin,'admin@t.invalid'),(u_staff,'staff@t.invalid'),(u_staff2,'staff2@t.invalid'),
    (u_cao,'cao@t.invalid'),(u_cam,'cam@t.invalid'),(u_cam2,'cam2@t.invalid'),(u_cam3,'cam3@t.invalid'),(u_cbo,'cbo@t.invalid'),
    (u_cco,'cco@t.invalid'),(u_ccm,'ccm@t.invalid')) as v(id,email);
  insert into public.organizations (id, type, name, slug, base_currency) values
    (org_a,'client','ZZ A','zz-a','NGN'),(org_b,'client','ZZ B','zz-b','USD'),(org_c,'client','ZZ C','zz-c','NGN');
  insert into public.organization_memberships (organization_id, user_id, role, module_permissions) values
    (ag,u_owner,'agency_owner','{}'),(ag,u_admin,'agency_admin','{}'),(ag,u_staff,'agency_staff','{"sales": true}'),(ag,u_staff2,'agency_staff','{}'),
    (org_a,u_cao,'client_owner','{}'),(org_a,u_cam,'client_member','{"sales": true, "campaigns": true}'),
    (org_a,u_cam2,'client_member','{"sales": true}'),(org_a,u_cam3,'client_member','{}'),(org_b,u_cbo,'client_owner','{}'),
    (org_c,u_cco,'client_owner','{}'),(org_c,u_ccm,'client_member','{"sales": true}');
  insert into public.agency_client_assignments (client_org_id, user_id) values (org_a,u_admin),(org_a,u_staff),(org_a,u_staff2);
  insert into public.campaigns (id, client_org_id, name, platform, status) values
    (camp_a, org_a, 'Live A', 'meta', 'active'), (camp_b, org_b, 'Live B', 'tiktok', 'active'), (camp_c, org_c, 'Live C', 'meta', 'active');
  insert into public.products (id, client_org_id, name, sku, selling_price, cost_price) values (prod_a, org_a, 'Prod A', 'SKU-1', 500, 200), (prod_b, org_b, 'Prod B', 'SKU-B', 10, 5);
  perform zz_test.sys();

  o1 := zz_test.s(u_owner, format('select public.create_order(%L, ''Ada Lovelace'', %L::jsonb, p_order_number => ''A-1'', p_campaign_id => %L, p_payment_status => ''paid'')::text', org_a, items1::text, camp_a));
  perform zz_test.chk('owner creates an order', '36', length(o1)::text);
  ord1 := o1::uuid;
  perform zz_test.chk('items_total is maintained by the database', '1000.00', (select items_total::text from public.orders where id = ord1));
  perform zz_test.chk('total_amount is generated (items - discount + shipping)', '1000.00', (select total_amount::text from public.orders where id = ord1));
  perform zz_test.chk('order currency is forced from the client', 'NGN', (select currency::text from public.orders where id = ord1));
  perform zz_test.chk('created_by is the caller', u_owner::text, (select created_by::text from public.orders where id = ord1));
  perform zz_test.chk('admin creates an order for an assigned client', '36', length(zz_test.s(u_admin, format('select public.create_order(%L, ''Grace Hopper'', %L::jsonb)::text', org_a, items1::text)))::text);
  perform zz_test.chk('blank order number is generated', 'ORD-', (select substr(order_number, 1, 4) from public.orders where customer_name = 'Grace Hopper'));
  perform zz_test.chk('staff with the Sales module creates an order', '36', length(zz_test.s(u_staff, format('select public.create_order(%L, ''S Order'', %L::jsonb)::text', org_a, items1::text)))::text);
  perform zz_test.chk('staff without the module cannot', 'ERR~not allowed', zz_test.s(u_staff2, format('select public.create_order(%L, ''No One'', %L::jsonb)::text', org_a, items1::text)));
  perform zz_test.chk('client owner creates an order', '36', length(zz_test.s(u_cao, format('select public.create_order(%L, ''C Order'', %L::jsonb)::text', org_a, items1::text)))::text);
  perform zz_test.chk('client member with Sales creates an order', '36', length(zz_test.s(u_cam, format('select public.create_order(%L, ''M Order'', %L::jsonb)::text', org_a, items1::text)))::text);
  perform zz_test.chk('client member without Sales cannot', 'ERR~not allowed', zz_test.s(u_cam3, format('select public.create_order(%L, ''No One'', %L::jsonb)::text', org_a, items1::text)));
  perform zz_test.chk('other client cannot create here', 'ERR~not allowed', zz_test.s(u_cbo, format('select public.create_order(%L, ''No One'', %L::jsonb)::text', org_a, items1::text)));
  perform zz_test.chk('anon cannot create orders', 'ERR~permission denied', zz_test.sa(format('select public.create_order(%L, ''No One'', %L::jsonb)::text', org_a, items1::text)));
  perform zz_test.chk('duplicate order number is refused', 'ERR~already used', zz_test.s(u_owner, format('select public.create_order(%L, ''Dup Order'', %L::jsonb, p_order_number => ''a-1'')::text', org_a, items1::text)));
  perform zz_test.chk('an order needs items', 'ERR~at least one item', zz_test.s(u_owner, format('select public.create_order(%L, ''Empty Order'', ''[]''::jsonb)::text', org_a)));
  perform zz_test.chk('quantity must be positive', 'ERR~quantity', zz_test.s(u_owner, format('select public.create_order(%L, ''Qq'', ''[{"name":"x","quantity":0,"unit_price":1}]''::jsonb)::text', org_a)));
  perform zz_test.chk('a product from another client is refused', 'ERR~not found', zz_test.s(u_owner, format('select public.create_order(%L, ''Pp'', %L::jsonb)::text', org_a, jsonb_build_array(jsonb_build_object('product_id', prod_b, 'quantity', 1))::text)));
  o_prod := zz_test.s(u_owner, format('select public.create_order(%L, ''Prod Order'', %L::jsonb)::text', org_a, jsonb_build_array(jsonb_build_object('product_id', prod_a, 'quantity', 1))::text));
  perform zz_test.chk('a product fills in price and cost', '500.00/200.00', (select unit_price::text || '/' || unit_cost::text from public.order_items where order_id = o_prod::uuid));
  perform zz_test.chk('a discount larger than the order is refused', 'ERR~discount', zz_test.s(u_owner, format('select public.create_order(%L, ''Disc Order'', %L::jsonb, p_discount => 99999)::text', org_a, items1::text)));
  perform zz_test.chk('a campaign of another client is refused', 'ERR~different client', zz_test.s(u_owner, format('select public.create_order(%L, ''Xc'', %L::jsonb, p_campaign_id => %L)::text', org_a, items1::text, camp_b)));
  perform zz_test.chk('users cannot write items_total directly', 'OK:1', zz_test.d(u_cao, format('update public.orders set items_total = 1, refunded_amount = 0, notes = ''x'' where id = %L', ord1)));
  perform zz_test.chk('...the value is ignored', '1000.00', (select items_total::text from public.orders where id = ord1));
  perform zz_test.chk('client member updates fulfilment status', 'OK:1', zz_test.d(u_cam, format('update public.orders set fulfilment_status = ''shipped'' where id = %L', ord1)));
  perform zz_test.chk('member without Sales cannot update', 'OK:0', zz_test.d(u_cam3, format('update public.orders set notes = ''x'' where id = %L', ord1)));

  perform zz_test.chk('client owner sees only its own orders', (select count(*)::text from public.orders where client_org_id = org_a), zz_test.q(u_cao, 'select 1 from public.orders'));
  perform zz_test.chk('other client sees none of them', '0', zz_test.q(u_cbo, 'select 1 from public.orders'));
  perform zz_test.chk('member without Sales sees no orders', '0', zz_test.q(u_cam3, 'select 1 from public.order_overview'));
  perform zz_test.chk('staff without module sees no orders', '0', zz_test.q(u_staff2, 'select 1 from public.orders'));
  perform zz_test.chk('anon cannot read orders', 'ERR~permission denied', zz_test.sa('select count(*)::text from public.orders'));
  perform zz_test.chk('overview marks a paid campaign order as counted and attributed', 'true/attributed', zz_test.s(u_cao, format('select counted::text || ''/'' || attribution_status from public.order_overview where id = %L', ord1)));
  perform zz_test.chk('overview marks a pending order as not counted', 'false', (select counted::text from public.order_overview where customer_name = 'Grace Hopper'));

  perform zz_test.chk('pending orders cannot be refunded', 'ERR~only paid', zz_test.d(u_owner, 'insert into public.refunds (order_id, amount) values ((select id from public.orders where customer_name = ''Grace Hopper''), 10)'));
  perform zz_test.chk('client records a partial refund on a paid order', 'OK:1', zz_test.d(u_cao, format('insert into public.refunds (order_id, amount, reason) values (%L, 100, ''Damaged'')', ord1)));
  perform zz_test.chk('refunded_amount is maintained', '100.00', (select refunded_amount::text from public.orders where id = ord1));
  perform zz_test.chk('overview shows a partial refund', 'partial', (select refund_status from public.order_overview where id = ord1));
  perform zz_test.chk('refund larger than the remaining value is refused', 'ERR~remaining', zz_test.d(u_owner, format('insert into public.refunds (order_id, amount) values (%L, 901)', ord1)));
  perform zz_test.chk('the exact remaining value can be refunded', 'OK:1', zz_test.d(u_owner, format('insert into public.refunds (order_id, amount) values (%L, 900)', ord1)));
  perform zz_test.chk('overview shows a full refund', 'full', (select refund_status from public.order_overview where id = ord1));
  perform zz_test.chk('client cannot delete refunds', 'OK:0', zz_test.d(u_cao, format('delete from public.refunds where order_id = %L', ord1)));
  perform zz_test.chk('admin deletes the refunds', 'OK:2', zz_test.d(u_admin, format('delete from public.refunds where order_id = %L', ord1)));
  perform zz_test.chk('refunded_amount returns to zero', '0.00', (select refunded_amount::text from public.orders where id = ord1));
  perform zz_test.chk('refund rows cannot be edited', 'ERR~permission denied', zz_test.d(u_owner, 'update public.refunds set amount = 1'));
  perform zz_test.d(u_owner, format('insert into public.refunds (order_id, amount) values (%L, 600)', ord1));
  perform zz_test.chk('order total cannot drop below refunds', 'ERR~lower than the amount already refunded', zz_test.s(u_owner, format('select public.set_order_items(%L, ''[{"name":"Cheap","quantity":1,"unit_price":100}]''::jsonb)::text', ord1)));
  perform zz_test.chk('the failed change left the items untouched', '1000.00', (select items_total::text from public.orders where id = ord1));
  perform zz_test.d(u_admin, format('delete from public.refunds where order_id = %L', ord1));
  perform zz_test.s(u_owner, format('select public.set_order_items(%L, ''[{"name":"New","quantity":3,"unit_price":100}]''::jsonb)::text', ord1));
  perform zz_test.chk('set_order_items replaces items and updates totals', '300.00', (select items_total::text from public.orders where id = ord1));

  perform zz_test.chk('agency creates a product', 'OK:1', zz_test.d(u_owner, format('insert into public.products (client_org_id, name, sku, selling_price, cost_price) values (%L, ''New Prod'', ''sku-2'', 10, 4)', org_a)));
  perform zz_test.chk('SKU is unique per client (case-insensitive)', 'ERR', zz_test.d(u_owner, format('insert into public.products (client_org_id, name, sku) values (%L, ''Dup SKU'', ''SKU-2'')', org_a)));
  perform zz_test.chk('staff without module cannot create products', 'ERR', zz_test.d(u_staff2, format('insert into public.products (client_org_id, name) values (%L, ''Nope Prod'')', org_a)));
  perform zz_test.chk('clients cannot create products', 'ERR', zz_test.d(u_cao, format('insert into public.products (client_org_id, name) values (%L, ''Nope Prod'')', org_a)));
  perform zz_test.chk('clients can read their products', 'GT0', zz_test.q(u_cao, 'select 1 from public.products'));
  perform zz_test.chk('other clients cannot read them', '0', zz_test.q(u_cbo, format('select 1 from public.products where client_org_id = %L', org_a)));
  perform zz_test.chk('agency records an expense (currency forced)', 'OK:1', zz_test.d(u_admin, format('insert into public.expenses (client_org_id, category, amount, currency) values (%L, ''delivery'', 40, ''USD'')', org_a)));
  perform zz_test.chk('expense currency follows the client', 'NGN', (select currency::text from public.expenses where client_org_id = org_a limit 1));
  perform zz_test.chk('clients cannot record expenses', 'ERR', zz_test.d(u_cao, format('insert into public.expenses (client_org_id, category, amount) values (%L, ''other'', 5)', org_a)));
  perform zz_test.chk('clients can read expenses', 'GT0', zz_test.q(u_cao, 'select 1 from public.expenses'));
  perform zz_test.chk('expense amounts must be positive', 'ERR', zz_test.d(u_owner, format('insert into public.expenses (client_org_id, category, amount) values (%L, ''other'', 0)', org_a)));
  perform zz_test.chk('reporting currency is frozen once money is recorded', 'ERR~cannot change', zz_test.d(u_owner, format('update public.organizations set base_currency = ''USD'' where id = %L', org_a)));
  perform zz_test.chk('client cannot delete orders', 'OK:0', zz_test.d(u_cao, format('delete from public.orders where id = %L', ord1)));
  perform zz_test.chk('admin deletes an order with its items', 'OK:1', zz_test.d(u_admin, format('delete from public.orders where id = %L', ord1)));
  perform zz_test.chk('order items are removed with the order', '0', (select count(*)::text from public.order_items where order_id = ord1));
  perform zz_test.chk('orders are audited with the actor', 'GT0', (select count(*)::text from public.audit_logs where entity_type = 'orders' and actor_id = u_admin));

  perform zz_test.sys();
  insert into public.campaign_daily_metrics (campaign_id, metric_date, spend) values (camp_c, current_date - 1, 100);
  ord1 := gen_random_uuid(); ord2 := gen_random_uuid(); ord3 := gen_random_uuid(); ord4 := gen_random_uuid();
  insert into public.orders (id, client_org_id, order_number, customer_name, order_date, payment_status, fulfilment_status, campaign_id) values
    (ord1, org_c, 'C-1', 'Paid attributed', current_date - 1, 'paid', 'delivered', camp_c),
    (ord2, org_c, 'C-2', 'Paid unattributed', current_date - 1, 'paid', 'delivered', null),
    (ord3, org_c, 'C-3', 'Pending', current_date - 1, 'pending', 'pending', camp_c),
    (ord4, org_c, 'C-4', 'Paid cancelled', current_date - 1, 'paid', 'cancelled', camp_c);
  insert into public.order_items (order_id, product_name, quantity, unit_price, unit_cost) values
    (ord1, 'W', 2, 500, 200), (ord2, 'W', 1, 300, 100), (ord3, 'W', 1, 999, 0), (ord4, 'W', 1, 500, 50);
  insert into public.refunds (order_id, amount) values (ord1, 100);
  insert into public.expenses (client_org_id, category, amount, expense_date) values
    (org_c, 'delivery', 50, current_date - 1), (org_c, 'packaging', 20, current_date - 1), (org_c, 'payment_processing', 30, current_date - 1);
  perform zz_test.sys();

  perform zz_test.chk('summary: counted orders', '2', zz_test.s(u_owner, format('select orders_counted::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: gross revenue (pending and cancelled excluded)', '1300.00', zz_test.s(u_owner, format('select gross_revenue::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: refunds', '100.00', zz_test.s(u_owner, format('select refunds::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: net revenue', '1200.00', zz_test.s(u_owner, format('select net_revenue::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: attributed revenue (net of refunds)', '900.00', zz_test.s(u_owner, format('select attributed_revenue::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: unattributed revenue', '300.00', zz_test.s(u_owner, format('select unattributed_revenue::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: product costs', '500.00', zz_test.s(u_owner, format('select product_costs::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: fulfilment expenses', '70.00', zz_test.s(u_owner, format('select fulfilment_expenses::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: payment fees', '30.00', zz_test.s(u_owner, format('select payment_fees::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: ad spend', '100.00', zz_test.s(u_owner, format('select ad_spend::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('summary: contribution after advertising', '500.00', zz_test.s(u_owner, format('select contribution::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('client owner sees the same contribution', '500.00', zz_test.s(u_cco, format('select contribution::text from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('member without the Campaigns module gets no (partial) figures', '0', zz_test.q(u_ccm, format('select 1 from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('another client cannot read this summary', '0', zz_test.q(u_cbo, format('select 1 from public.commerce_summary(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('a different currency filter returns nothing', '0', zz_test.q(u_owner, format('select 1 from public.commerce_summary(current_date - 5, current_date, %L, ''USD'')', org_c)));
  perform zz_test.chk('a date range without data returns nothing', '0', zz_test.q(u_owner, format('select 1 from public.commerce_summary(current_date - 60, current_date - 30, %L)', org_c)));
  perform zz_test.chk('series: net revenue sums to the summary', '1200.00', zz_test.s(u_owner, format('select sum(net_revenue)::text from public.commerce_series(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('series: attributed revenue', '900.00', zz_test.s(u_owner, format('select sum(attributed_revenue)::text from public.commerce_series(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('series: one row per day', '6', zz_test.q(u_owner, format('select 1 from public.commerce_series(current_date - 5, current_date, %L)', org_c)));
  perform zz_test.chk('anon cannot call commerce_summary', 'ERR~permission denied', zz_test.sa('select 1::text from public.commerce_summary(current_date - 5, current_date)'));

  select format('%s passed, %s failed of %s', count(*) filter (where pass), count(*) filter (where not pass), count(*)) into summary from zz_test.results;
  raise exception E'COMMERCE_TEST_RESULT: %\n%', summary,
    (select coalesce(string_agg(format('FAIL | %s | expected=%s | actual=%s', name, expected, actual), E'\n' order by id), 'no failures') from zz_test.results where not pass);
end
$test$;
