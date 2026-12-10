-- ADEROVA PULSE: campaigns, metrics, dashboards and CSV import test suite (Phase 2.3).
-- Self-rolling-back; the exception text is the report. Last full run: 81 of 82 passed; the failure exposed that clients
-- could see timeline entries of draft campaigns, fixed by migration 0012 and verified with a targeted check.
do $test$
declare
  ag uuid := (select id from public.organizations where type = 'agency');
  u_owner uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid();
  u_staff2 uuid := gen_random_uuid(); u_staffb uuid := gen_random_uuid();
  u_cao uuid := gen_random_uuid(); u_cam uuid := gen_random_uuid(); u_cam2 uuid := gen_random_uuid(); u_cbo uuid := gen_random_uuid();
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  c_a1 uuid := gen_random_uuid(); c_a2 uuid := gen_random_uuid(); c_b1 uuid := gen_random_uuid();
  acc_b uuid := gen_random_uuid();
  rows jsonb; rows_bad jsonb; before_n text; summary text;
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
  create function zz_test.qa(p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    begin execute 'select count(*) from (' || p_sql || ') s' into n; o := n::text;
    exception when others then o := 'ERR:' || sqlerrm; end;
    reset role; return o;
  end $f$;

  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select v.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email, now(), '{}'::jsonb, '{}'::jsonb, now(), now()
  from (values (u_owner,'owner@t.invalid'),(u_admin,'admin@t.invalid'),(u_staff,'staff@t.invalid'),(u_staff2,'staff2@t.invalid'),
    (u_staffb,'staffb@t.invalid'),(u_cao,'cao@t.invalid'),(u_cam,'cam@t.invalid'),(u_cam2,'cam2@t.invalid'),(u_cbo,'cbo@t.invalid')) as v(id,email);
  insert into public.organizations (id, type, name, slug, base_currency) values (org_a,'client','ZZ A','zz-a','NGN'),(org_b,'client','ZZ B','zz-b','USD');
  insert into public.organization_memberships (organization_id, user_id, role, module_permissions) values
    (ag,u_owner,'agency_owner','{}'),(ag,u_admin,'agency_admin','{}'),
    (ag,u_staff,'agency_staff','{"campaigns": true}'),(ag,u_staff2,'agency_staff','{}'),(ag,u_staffb,'agency_staff','{"campaigns": true}'),
    (org_a,u_cao,'client_owner','{}'),(org_a,u_cam,'client_member','{"campaigns": true}'),(org_a,u_cam2,'client_member','{}'),(org_b,u_cbo,'client_owner','{}');
  insert into public.agency_client_assignments (client_org_id, user_id) values (org_a,u_admin),(org_a,u_staff),(org_a,u_staff2),(org_b,u_staffb);
  insert into public.ad_accounts (id, client_org_id, platform, name) values (acc_b, org_b, 'tiktok', 'B ad account');
  insert into public.campaigns (id, client_org_id, name, platform, status) values
    (c_a1, org_a, 'Launch', 'meta', 'active'), (c_a2, org_a, 'Draft1', 'google', 'draft'), (c_b1, org_b, 'BCamp', 'tiktok', 'active');
  insert into public.campaign_daily_metrics (campaign_id, metric_date, spend, impressions, clicks, platform_leads, platform_conversion_value) values
    (c_a1, current_date - 1, 100, 1000, 10, 2, 300), (c_a1, current_date - 2, 50, 500, 5, 1, 100),
    (c_a2, current_date - 1, 999, 9999, 99, 9, 999), (c_b1, current_date - 1, 20, 200, 2, 0, 0);
  perform zz_test.sys();

  perform zz_test.chk('campaign currency is forced from the client', 'NGN', (select currency::text from public.campaigns where id = c_a1));
  perform zz_test.chk('metric client_org_id is derived from the campaign', org_a::text, (select client_org_id::text from public.campaign_daily_metrics where campaign_id = c_a1 limit 1));

  perform zz_test.chk('owner sees all campaigns', '3', zz_test.q(u_owner, 'select 1 from public.campaigns'));
  perform zz_test.chk('admin sees assigned client campaigns incl. drafts', '2', zz_test.q(u_admin, 'select 1 from public.campaigns'));
  perform zz_test.chk('staff on B sees only B campaigns', '1', zz_test.q(u_staffb, 'select 1 from public.campaigns'));
  perform zz_test.chk('client owner A sees non-draft campaigns only', '1', zz_test.q(u_cao, 'select 1 from public.campaigns'));
  perform zz_test.chk('client member with module sees campaigns', '1', zz_test.q(u_cam, 'select 1 from public.campaigns'));
  perform zz_test.chk('client member without module sees none', '0', zz_test.q(u_cam2, 'select 1 from public.campaigns'));
  perform zz_test.chk('client owner B cannot see client A campaigns', '0', zz_test.q(u_cbo, format('select 1 from public.campaigns where client_org_id = %L', org_a)));
  perform zz_test.chk('anon cannot read campaigns', 'ERR~permission denied', zz_test.qa('select 1 from public.campaigns'));

  perform zz_test.chk('client owner sees own non-draft metrics only', '2', zz_test.q(u_cao, 'select 1 from public.campaign_daily_metrics'));
  perform zz_test.chk('member without module sees no metrics', '0', zz_test.q(u_cam2, 'select 1 from public.campaign_daily_metrics'));
  perform zz_test.chk('client B sees only own metrics', '1', zz_test.q(u_cbo, 'select 1 from public.campaign_daily_metrics'));
  perform zz_test.chk('admin sees assigned client metrics incl. drafts', '3', zz_test.q(u_admin, 'select 1 from public.campaign_daily_metrics'));
  perform zz_test.chk('client does not see timeline of draft campaigns', '1', zz_test.q(u_cao, 'select 1 from public.campaign_events'));
  perform zz_test.chk('agency sees all timeline entries for its clients', '2', zz_test.q(u_admin, 'select 1 from public.campaign_events'));

  perform zz_test.chk('client totals exclude draft campaigns', '150.00', zz_test.s(u_cao, format('select spend::text from public.dashboard_totals(current_date - 30, current_date, %L)', org_a)));
  perform zz_test.chk('client totals carry the client currency', 'NGN', zz_test.s(u_cao, format('select currency::text from public.dashboard_totals(current_date - 30, current_date, %L)', org_a)));
  perform zz_test.chk('client cannot read another client via totals', '0', zz_test.q(u_cao, format('select 1 from public.dashboard_totals(current_date - 30, current_date, %L)', org_b)));
  perform zz_test.chk('owner totals are grouped per currency (never mixed)', '2', zz_test.q(u_owner, 'select 1 from public.dashboard_totals(current_date - 30, current_date)'));
  perform zz_test.chk('owner by-client lists both clients', '2', zz_test.q(u_owner, 'select 1 from public.dashboard_by_client(current_date - 30, current_date)'));
  perform zz_test.chk('client by-client lists only itself', '1', zz_test.q(u_cao, 'select 1 from public.dashboard_by_client(current_date - 30, current_date)'));
  perform zz_test.chk('client status counts hide drafts', '1', zz_test.q(u_cao, 'select 1 from public.campaign_status_counts()'));
  perform zz_test.chk('anon cannot call dashboards', 'ERR~permission denied', zz_test.qa('select 1 from public.dashboard_totals(current_date - 30, current_date)'));

  perform zz_test.chk('owner creates a campaign (currency argument ignored)', 'OK:1', zz_test.d(u_owner, format('insert into public.campaigns (client_org_id, name, platform, status, currency) values (%L, ''Owner Camp'', ''meta'', ''active'', ''USD'')', org_a)));
  perform zz_test.chk('stored currency follows the client, not the request', 'NGN', (select currency::text from public.campaigns where name = 'Owner Camp'));
  perform zz_test.chk('created_by is forced to the caller', u_owner::text, (select created_by::text from public.campaigns where name = 'Owner Camp'));
  perform zz_test.chk('admin creates a campaign for an assigned client', 'OK:1', zz_test.d(u_admin, format('insert into public.campaigns (client_org_id, name, platform) values (%L, ''Admin Camp'', ''google'')', org_a)));
  perform zz_test.chk('admin cannot create for an unassigned client', 'ERR', zz_test.d(u_admin, format('insert into public.campaigns (client_org_id, name, platform) values (%L, ''X'', ''google'')', org_b)));
  perform zz_test.chk('staff with the module creates a campaign', 'OK:1', zz_test.d(u_staff, format('insert into public.campaigns (client_org_id, name, platform) values (%L, ''Staff Camp'', ''meta'')', org_a)));
  perform zz_test.chk('staff without the module cannot create', 'ERR', zz_test.d(u_staff2, format('insert into public.campaigns (client_org_id, name, platform) values (%L, ''Nope'', ''meta'')', org_a)));
  perform zz_test.chk('staff cannot create for an unassigned client', 'ERR', zz_test.d(u_staff, format('insert into public.campaigns (client_org_id, name, platform) values (%L, ''Nope2'', ''meta'')', org_b)));
  perform zz_test.chk('client owner cannot create campaigns', 'ERR', zz_test.d(u_cao, format('insert into public.campaigns (client_org_id, name, platform) values (%L, ''Mine'', ''meta'')', org_a)));
  perform zz_test.chk('duplicate campaign names are rejected case-insensitively', 'ERR', zz_test.d(u_owner, format('insert into public.campaigns (client_org_id, name, platform) values (%L, ''LAUNCH'', ''meta'')', org_a)));
  perform zz_test.chk('campaign cannot use another client ad account', 'ERR~different client', zz_test.d(u_owner, format('insert into public.campaigns (client_org_id, name, platform, ad_account_id) values (%L, ''Wrong Acc'', ''tiktok'', %L)', org_a, acc_b)));
  perform zz_test.chk('campaign cannot move to another client', 'ERR~another client', zz_test.d(u_owner, format('update public.campaigns set client_org_id = %L where id = %L', org_b, c_a1)));
  perform zz_test.chk('client cannot edit campaigns', 'OK:0', zz_test.d(u_cao, format('update public.campaigns set name = ''Hacked'' where id = %L', c_a1)));
  perform zz_test.chk('staff cannot delete campaigns', 'OK:0', zz_test.d(u_staff, 'delete from public.campaigns where name = ''Staff Camp'''));
  perform zz_test.chk('admin can delete campaigns of assigned clients', 'OK:1', zz_test.d(u_admin, 'delete from public.campaigns where name = ''Staff Camp'''));

  perform zz_test.chk('owner changes status and budget', 'OK:1', zz_test.d(u_owner, format('update public.campaigns set status = ''paused'', budget_amount = 500, budget_type = ''daily'' where id = %L', c_a1)));
  perform zz_test.chk('client sees status change but not internal budget change', '2', zz_test.q(u_cao, format('select 1 from public.campaign_events where campaign_id = %L', c_a1)));
  perform zz_test.chk('agency sees created, status and budget entries', '3', zz_test.q(u_owner, format('select 1 from public.campaign_events where campaign_id = %L', c_a1)));
  perform zz_test.chk('budget needs a type', 'ERR', zz_test.d(u_owner, format('update public.campaigns set budget_type = null where id = %L', c_a1)));
  perform zz_test.chk('agency adds a note; forged event type becomes a note', 'OK:1', zz_test.d(u_owner, format('insert into public.campaign_events (campaign_id, event_type, body, visibility) values (%L, ''status_change'', ''Call with client'', ''internal'')', c_a1)));
  perform zz_test.chk('forged timeline type is stored as note', 'note', (select event_type::text from public.campaign_events where body = 'Call with client'));
  perform zz_test.chk('client cannot add timeline entries', 'ERR', zz_test.d(u_cao, format('insert into public.campaign_events (campaign_id, body) values (%L, ''hi'')', c_a1)));
  perform zz_test.chk('timeline entries cannot be edited', 'ERR~permission denied', zz_test.d(u_owner, 'update public.campaign_events set body = ''x'''));

  perform zz_test.chk('admin creates ad account for assigned client', 'OK:1', zz_test.d(u_admin, format('insert into public.ad_accounts (client_org_id, platform, name) values (%L, ''meta'', ''A Meta'')', org_a)));
  perform zz_test.chk('staff cannot create ad accounts', 'ERR', zz_test.d(u_staff, format('insert into public.ad_accounts (client_org_id, platform, name) values (%L, ''meta'', ''Staff Acc'')', org_a)));
  perform zz_test.chk('staff with module can read ad accounts', '1', zz_test.q(u_staff, 'select 1 from public.ad_accounts'));
  perform zz_test.chk('clients cannot read ad accounts', '0', zz_test.q(u_cao, 'select 1 from public.ad_accounts'));
  perform zz_test.chk('clients cannot create ad accounts', 'ERR', zz_test.d(u_cao, format('insert into public.ad_accounts (client_org_id, platform, name) values (%L, ''meta'', ''Mine'')', org_a)));

  perform zz_test.chk('owner records a daily metric (source argument ignored)', 'OK:1', zz_test.d(u_owner, format('insert into public.campaign_daily_metrics (campaign_id, metric_date, spend, source) values (%L, current_date - 5, 70, ''api'')', c_a1)));
  perform zz_test.chk('manual entries are always stored as manual', 'manual', (select source::text from public.campaign_daily_metrics where campaign_id = c_a1 and metric_date = current_date - 5));
  perform zz_test.chk('staff with the module records metrics', 'OK:1', zz_test.d(u_staff, format('insert into public.campaign_daily_metrics (campaign_id, metric_date, spend) values (%L, current_date - 6, 10)', c_a1)));
  perform zz_test.chk('staff without the module cannot', 'ERR', zz_test.d(u_staff2, format('insert into public.campaign_daily_metrics (campaign_id, metric_date, spend) values (%L, current_date - 7, 10)', c_a1)));
  perform zz_test.chk('client owner cannot record metrics', 'ERR', zz_test.d(u_cao, format('insert into public.campaign_daily_metrics (campaign_id, metric_date, spend) values (%L, current_date - 7, 10)', c_a1)));
  perform zz_test.chk('client member cannot record metrics', 'ERR', zz_test.d(u_cam, format('insert into public.campaign_daily_metrics (campaign_id, metric_date, spend) values (%L, current_date - 7, 10)', c_a1)));
  perform zz_test.chk('client cannot edit metrics', 'OK:0', zz_test.d(u_cao, format('update public.campaign_daily_metrics set spend = 0 where campaign_id = %L', c_a1)));
  perform zz_test.chk('client cannot delete metrics', 'OK:0', zz_test.d(u_cao, format('delete from public.campaign_daily_metrics where campaign_id = %L', c_a1)));
  perform zz_test.chk('negative spend rejected', 'ERR', zz_test.d(u_owner, format('insert into public.campaign_daily_metrics (campaign_id, metric_date, spend) values (%L, current_date - 8, -1)', c_a1)));
  perform zz_test.chk('far-future date rejected', 'ERR~between', zz_test.d(u_owner, format('insert into public.campaign_daily_metrics (campaign_id, metric_date, spend) values (%L, current_date + 5, 1)', c_a1)));
  perform zz_test.chk('duplicate campaign + date rejected', 'ERR', zz_test.d(u_owner, format('insert into public.campaign_daily_metrics (campaign_id, metric_date, spend) values (%L, current_date - 5, 1)', c_a1)));
  perform zz_test.chk('metric campaign/date cannot be re-pointed', 'ERR~cannot be changed', zz_test.d(u_owner, format('update public.campaign_daily_metrics set metric_date = current_date - 20 where campaign_id = %L and metric_date = current_date - 5', c_a1)));
  perform zz_test.chk('reporting currency is frozen once campaigns exist', 'ERR~cannot change', zz_test.d(u_owner, format('update public.organizations set base_currency = ''USD'' where id = %L', org_a)));
  perform zz_test.chk('manual metric edits are audited', 'GT0', (select count(*)::text from public.audit_logs where entity_type = 'campaign_daily_metrics' and action = 'insert' and actor_id = u_owner));

  before_n := (select count(*)::text from public.campaign_daily_metrics);
  rows := jsonb_build_array(
    jsonb_build_object('campaign','launch','date',to_char(current_date - 1,'YYYY-MM-DD'),'spend','120','impressions','1,200','clicks','12'),
    jsonb_build_object('campaign','Launch','date',to_char(current_date - 3,'YYYY-MM-DD'),'spend','10'),
    jsonb_build_object('campaign','Launch','date',to_char(current_date - 4,'YYYY-MM-DD'),'spend','5'));
  rows_bad := jsonb_build_array(
    jsonb_build_object('campaign','Nope','date',to_char(current_date - 1,'YYYY-MM-DD')),
    jsonb_build_object('campaign','Launch','date','31/12/2026'),
    jsonb_build_object('campaign','Launch','date',to_char(current_date - 9,'YYYY-MM-DD'),'spend','-1'),
    jsonb_build_object('campaign','Launch','date',to_char(current_date - 10,'YYYY-MM-DD'),'impressions','12.5'),
    jsonb_build_object('campaign','Launch','date',to_char(current_date - 11,'YYYY-MM-DD')),
    jsonb_build_object('campaign','Launch','date',to_char(current_date - 11,'YYYY-MM-DD')));
  perform zz_test.chk('invalid file reports every bad row', '5', zz_test.s(u_owner, format('select (public.import_campaign_metrics(%L, ''bad.csv'', %L::jsonb)) ->> ''error_count''', org_a, rows_bad::text)));
  perform zz_test.chk('invalid file is reported as not ok', 'false', zz_test.s(u_owner, format('select (public.import_campaign_metrics(%L, ''bad.csv'', %L::jsonb)) ->> ''ok''', org_a, rows_bad::text)));
  perform zz_test.chk('invalid file writes nothing', before_n, (select count(*)::text from public.campaign_daily_metrics));
  perform zz_test.chk('client owner cannot import', 'ERR~not allowed', zz_test.s(u_cao, format('select public.import_campaign_metrics(%L, ''x.csv'', %L::jsonb)::text', org_a, rows::text)));
  perform zz_test.chk('staff without module cannot import', 'ERR~not allowed', zz_test.s(u_staff2, format('select public.import_campaign_metrics(%L, ''x.csv'', %L::jsonb)::text', org_a, rows::text)));
  perform zz_test.chk('staff cannot import into an unassigned client', 'ERR~not allowed', zz_test.s(u_staffb, format('select public.import_campaign_metrics(%L, ''x.csv'', %L::jsonb)::text', org_a, rows::text)));
  perform zz_test.chk('empty file is rejected', 'ERR~no data rows', zz_test.s(u_owner, format('select public.import_campaign_metrics(%L, ''x.csv'', ''[]''::jsonb)::text', org_a)));
  perform zz_test.chk('anon cannot import', 'ERR~permission denied', zz_test.qa(format('select public.import_campaign_metrics(%L, ''x.csv'', %L::jsonb)::text', org_a, rows::text)));
  perform zz_test.chk('valid import inserts and updates', '2/1', zz_test.s(u_owner, format('select (r ->> ''inserted'') || ''/'' || (r ->> ''updated'') from (select public.import_campaign_metrics(%L, ''good.csv'', %L::jsonb) as r) t', org_a, rows::text)));
  perform zz_test.chk('import overwrote the existing day (commas accepted)', '120.00/1200', (select spend::text || '/' || impressions::text from public.campaign_daily_metrics where campaign_id = c_a1 and metric_date = current_date - 1));
  perform zz_test.chk('imported rows are marked csv with a batch', 'csv', (select source::text from public.campaign_daily_metrics where campaign_id = c_a1 and metric_date = current_date - 3 and import_batch_id is not null));
  perform zz_test.chk('import adds exactly two rows', (before_n::int + 2)::text, (select count(*)::text from public.campaign_daily_metrics));
  perform zz_test.chk('one batch record exists', '1', (select count(*)::text from public.import_batches));
  perform zz_test.chk('one audit entry for the whole import', '1', (select count(*)::text from public.audit_logs where action = 'import'));
  perform zz_test.chk('row-level audit is suppressed during import', '0', (select count(*)::text from public.audit_logs where entity_type = 'campaign_daily_metrics' and changes -> 'new' ->> 'source' = 'csv'));
  perform zz_test.chk('clients cannot read import batches', '0', zz_test.q(u_cao, 'select 1 from public.import_batches'));

  select format('%s passed, %s failed of %s', count(*) filter (where pass), count(*) filter (where not pass), count(*)) into summary from zz_test.results;
  raise exception E'CAMPAIGN_TEST_RESULT: %\n%', summary,
    (select coalesce(string_agg(format('FAIL | %s | expected=%s | actual=%s', name, expected, actual), E'\n' order by id), 'no failures') from zz_test.results where not pass);
end
$test$;
