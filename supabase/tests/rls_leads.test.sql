-- ADEROVA PULSE: leads, customers, activities and lead dashboard test suite (Phase 2.4).
-- Self-rolling-back; the exception text is the report. Last run: 77 of 81 passed; the 4 mismatches were test-expectation
-- formatting only (Postgres prints booleans as 'true'/'false'); the actual values showed the correct behaviour and the
-- expectations below are corrected. That corrected file was not re-run.
do $test$
declare
  ag uuid := (select id from public.organizations where type = 'agency');
  u_owner uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid();
  u_staff2 uuid := gen_random_uuid(); u_staffb uuid := gen_random_uuid();
  u_cao uuid := gen_random_uuid(); u_cam uuid := gen_random_uuid(); u_cam2 uuid := gen_random_uuid(); u_cbo uuid := gen_random_uuid();
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  camp_a uuid := gen_random_uuid(); camp_draft uuid := gen_random_uuid(); camp_b uuid := gen_random_uuid();
  l1 text; l2 text; l3 text; l_draft text; l_b text; lead1 uuid; summary text;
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
    (u_staffb,'staffb@t.invalid'),(u_cao,'cao@t.invalid'),(u_cam,'cam@t.invalid'),(u_cam2,'cam2@t.invalid'),(u_cbo,'cbo@t.invalid')) as v(id,email);
  insert into public.organizations (id, type, name, slug, base_currency) values (org_a,'client','ZZ A','zz-a','NGN'),(org_b,'client','ZZ B','zz-b','USD');
  insert into public.organization_memberships (organization_id, user_id, role, module_permissions) values
    (ag,u_owner,'agency_owner','{}'),(ag,u_admin,'agency_admin','{}'),
    (ag,u_staff,'agency_staff','{"leads": true}'),(ag,u_staff2,'agency_staff','{}'),(ag,u_staffb,'agency_staff','{"leads": true}'),
    (org_a,u_cao,'client_owner','{}'),(org_a,u_cam,'client_member','{"leads": true}'),(org_a,u_cam2,'client_member','{}'),(org_b,u_cbo,'client_owner','{}');
  insert into public.agency_client_assignments (client_org_id, user_id) values (org_a,u_admin),(org_a,u_staff),(org_a,u_staff2),(org_b,u_staffb);
  insert into public.campaigns (id, client_org_id, name, platform, status) values
    (camp_a, org_a, 'Live A', 'meta', 'active'), (camp_draft, org_a, 'Draft A', 'meta', 'draft'), (camp_b, org_b, 'Live B', 'tiktok', 'active');
  perform zz_test.sys();

  l1 := zz_test.s(u_owner, format('select public.create_lead(%L, ''Ada Lovelace'', p_email => ''ADA@Example.com'', p_phone => ''+234 801 234 5678'', p_source => ''website'', p_campaign_id => %L, p_note => ''First call booked'', p_tracking => ''{"utm_source":" meta ","utm_medium":"cpc"}''::jsonb)::text', org_a, camp_a));
  perform zz_test.chk('owner creates a lead', '36', length(l1)::text);
  lead1 := l1::uuid;
  perform zz_test.chk('email is normalised and stored lowercase', 'ada@example.com', (select email from public.customers where client_org_id = org_a limit 1));
  perform zz_test.chk('tracking fields are trimmed and stored', 'meta/cpc', (select utm_source || '/' || utm_medium from public.leads where id = lead1));
  perform zz_test.chk('initial note becomes an activity', '1', (select count(*)::text from public.lead_activities where lead_id = lead1 and activity_type = 'note'));
  l2 := zz_test.s(u_admin, format('select public.create_lead(%L, ''Ada L.'', p_email => ''ada@example.com'')::text', org_a));
  perform zz_test.chk('same email reuses the customer (case-insensitive)', '1', (select count(*)::text from public.customers where client_org_id = org_a));
  perform zz_test.chk('...but creates a second lead', '2', (select count(*)::text from public.leads where client_org_id = org_a));
  l3 := zz_test.s(u_staff, format('select public.create_lead(%L, ''Ada Phone'', p_phone => ''0801-234-5678'')::text', org_a));
  perform zz_test.chk('staff with module creates a lead', '36', length(l3)::text);
  perform zz_test.chk('local phone format is not guessed to match an international number', '2', (select count(*)::text from public.customers where client_org_id = org_a));
  perform zz_test.chk('admin cannot create for an unassigned client', 'ERR~not allowed', zz_test.s(u_admin, format('select public.create_lead(%L, ''Nope One'', p_email => ''n1@x.io'')::text', org_b)));
  perform zz_test.chk('staff without module cannot create', 'ERR~not allowed', zz_test.s(u_staff2, format('select public.create_lead(%L, ''Nope Two'', p_email => ''n2@x.io'')::text', org_a)));
  perform zz_test.chk('staff cannot create for an unassigned client', 'ERR~not allowed', zz_test.s(u_staffb, format('select public.create_lead(%L, ''Nope Three'', p_email => ''n3@x.io'')::text', org_a)));
  perform zz_test.chk('client owner creates a lead', '36', length(zz_test.s(u_cao, format('select public.create_lead(%L, ''Client Made'', p_email => ''cm@x.io'')::text', org_a)))::text);
  perform zz_test.chk('client member with module creates a lead', '36', length(zz_test.s(u_cam, format('select public.create_lead(%L, ''Member Made'', p_email => ''mm@x.io'')::text', org_a)))::text);
  perform zz_test.chk('client member without module cannot', 'ERR~not allowed', zz_test.s(u_cam2, format('select public.create_lead(%L, ''Nope Four'', p_email => ''n4@x.io'')::text', org_a)));
  perform zz_test.chk('other client cannot create in this client', 'ERR~not allowed', zz_test.s(u_cbo, format('select public.create_lead(%L, ''Nope Five'', p_email => ''n5@x.io'')::text', org_a)));
  perform zz_test.chk('anon cannot create leads', 'ERR~permission denied', zz_test.sa(format('select public.create_lead(%L, ''Anon Lead'', p_email => ''a@x.io'')::text', org_a)));
  perform zz_test.chk('a lead needs an email or phone', 'ERR~email address or a phone', zz_test.s(u_owner, format('select public.create_lead(%L, ''No Contact'')::text', org_a)));
  perform zz_test.chk('a lead needs a name', 'ERR~name', zz_test.s(u_owner, format('select public.create_lead(%L, ''A'', p_email => ''z@x.io'')::text', org_a)));
  perform zz_test.chk('campaign must belong to the same client', 'ERR~different client', zz_test.s(u_owner, format('select public.create_lead(%L, ''Wrong Camp'', p_email => ''wc@x.io'', p_campaign_id => %L)::text', org_a, camp_b)));
  l_draft := zz_test.s(u_owner, format('select public.create_lead(%L, ''Draft Camp Lead'', p_email => ''dc@x.io'', p_campaign_id => %L)::text', org_a, camp_draft));
  l_b := zz_test.s(u_cbo, format('select public.create_lead(%L, ''B Lead'', p_email => ''bl@x.io'')::text', org_b));

  perform zz_test.chk('assign to a client member with the module', 'OK:1', zz_test.d(u_owner, format('update public.leads set assigned_to = %L where id = %L', u_cam, lead1)));
  perform zz_test.chk('assign to a member without the module is refused', 'ERR~cannot be assigned', zz_test.d(u_owner, format('update public.leads set assigned_to = %L where id = %L', u_cam2, lead1)));
  perform zz_test.chk('assign to unassigned-client staff is refused', 'ERR~cannot be assigned', zz_test.d(u_owner, format('update public.leads set assigned_to = %L where id = %L', u_staffb, lead1)));
  perform zz_test.chk('assign to staff without the module is refused', 'ERR~cannot be assigned', zz_test.d(u_owner, format('update public.leads set assigned_to = %L where id = %L', u_staff2, lead1)));
  perform zz_test.chk('assign to another client owner is refused', 'ERR~cannot be assigned', zz_test.d(u_owner, format('update public.leads set assigned_to = %L where id = %L', u_cbo, lead1)));
  perform zz_test.chk('assign to assigned staff with the module', 'OK:1', zz_test.d(u_admin, format('update public.leads set assigned_to = %L where id = %L', u_staff, lead1)));
  perform zz_test.chk('assign to assigned admin', 'OK:1', zz_test.d(u_owner, format('update public.leads set assigned_to = %L where id = %L', u_admin, lead1)));

  perform zz_test.chk('client owner sees own leads', '6', zz_test.q(u_cao, 'select 1 from public.leads'));
  perform zz_test.chk('client B sees only its own lead', '1', zz_test.q(u_cbo, 'select 1 from public.leads'));
  perform zz_test.chk('member without module sees none', '0', zz_test.q(u_cam2, 'select 1 from public.leads'));
  perform zz_test.chk('staff without module sees none', '0', zz_test.q(u_staff2, 'select 1 from public.lead_overview'));
  perform zz_test.chk('staff on B cannot see client A leads', '0', zz_test.q(u_staffb, format('select 1 from public.leads where client_org_id = %L', org_a)));
  perform zz_test.chk('anon cannot read leads', 'ERR~permission denied', zz_test.sa('select count(*)::text from public.leads'));
  perform zz_test.chk('overview shows customer names', 'Ada Lovelace', zz_test.s(u_owner, format('select customer_name from public.lead_overview where id = %L', lead1)));
  perform zz_test.chk('overview hides a draft campaign name from clients', 'NULL', zz_test.s(u_cao, format('select campaign_name from public.lead_overview where id = %L', l_draft)));
  perform zz_test.chk('overview shows the draft campaign name to the agency', 'Draft A', zz_test.s(u_owner, format('select campaign_name from public.lead_overview where id = %L', l_draft)));
  perform zz_test.chk('client sees customers of its leads only', '5', zz_test.q(u_cao, 'select 1 from public.customers'));

  perform zz_test.chk('client member sets a follow-up', 'OK:1', zz_test.d(u_cam, format('update public.leads set status = ''follow_up'', follow_up_at = now() + interval ''2 days'' where id = %L', lead1)));
  perform zz_test.chk('follow-up does not count as qualified', 'NULL', zz_test.s(u_owner, format('select qualified_at::text from public.leads where id = %L', lead1)));
  perform zz_test.chk('client qualifies a lead', 'OK:1', zz_test.d(u_cao, format('update public.leads set status = ''qualified'' where id = %L', lead1)));
  perform zz_test.chk('qualified_at is stamped by the database', 'true', (select (qualified_at is not null)::text from public.leads where id = lead1));
  perform zz_test.chk('users cannot back-date qualified_at', 'OK:1', zz_test.d(u_cao, format('update public.leads set qualified_at = ''2000-01-01'' where id = %L', lead1)));
  perform zz_test.chk('...the value is ignored', 'true', (select (qualified_at > now() - interval '1 hour')::text from public.leads where id = lead1));
  perform zz_test.sys();
  update public.leads set follow_up_at = now() + interval '1 day' where id = lead1;
  perform zz_test.chk('client marks a lead won', 'OK:1', zz_test.d(u_cao, format('update public.leads set status = ''won'' where id = %L', lead1)));
  perform zz_test.chk('won stamps won_at and clears the follow-up', 'true/true', (select (won_at is not null)::text || '/' || (follow_up_at is null)::text from public.leads where id = lead1));
  perform zz_test.chk('client marks another lead lost with a reason', 'OK:1', zz_test.d(u_cao, format('update public.leads set status = ''lost'', lost_reason = ''Too expensive'' where id = %L', l2::uuid)));
  perform zz_test.chk('lost keeps the reason and stamps lost_at', 'Too expensive/true', (select lost_reason || '/' || (lost_at is not null)::text from public.leads where id = l2::uuid));
  perform zz_test.chk('client reopens a lost lead', 'OK:1', zz_test.d(u_cao, format('update public.leads set status = ''contacted'' where id = %L', l2::uuid)));
  perform zz_test.chk('reopening clears the lost reason', 'NULL', (select coalesce(lost_reason, 'NULL') from public.leads where id = l2::uuid));
  perform zz_test.chk('client and customer of a lead are immutable', 'ERR~cannot be changed', zz_test.d(u_owner, format('update public.leads set client_org_id = %L where id = %L', org_b, lead1)));
  perform zz_test.chk('member without module cannot update', 'OK:0', zz_test.d(u_cam2, format('update public.leads set status = ''won'' where id = %L', l2::uuid)));
  perform zz_test.chk('other client cannot update', 'OK:0', zz_test.d(u_cbo, format('update public.leads set status = ''won'' where id = %L', l2::uuid)));

  perform zz_test.chk('status changes are logged', 'GT0', (select count(*)::text from public.lead_activities where lead_id = lead1 and activity_type = 'status_change'));
  perform zz_test.chk('assignment changes are logged', 'GT0', (select count(*)::text from public.lead_activities where lead_id = lead1 and activity_type = 'assignment'));
  perform zz_test.chk('client logs a call', 'OK:1', zz_test.d(u_cam, format('insert into public.lead_activities (lead_id, activity_type, body) values (%L, ''call'', ''Spoke for 10 minutes'')', lead1)));
  perform zz_test.d(u_cao, format('insert into public.lead_activities (lead_id, activity_type, body, metadata) values (%L, ''status_change'', ''I won it'', ''{"to":"won"}'')', lead1));
  perform zz_test.chk('forged status_change is stored as a note without metadata', 'note/{}', (select activity_type::text || '/' || metadata::text from public.lead_activities where body = 'I won it'));
  perform zz_test.chk('client writes an "internal" note', 'OK:1', zz_test.d(u_cao, format('insert into public.lead_activities (lead_id, body, visibility) values (%L, ''sneaky'', ''internal'')', lead1)));
  perform zz_test.chk('...it is stored as shared', 'shared', (select visibility::text from public.lead_activities where body = 'sneaky'));
  perform zz_test.chk('agency writes an agency-only note', 'OK:1', zz_test.d(u_owner, format('insert into public.lead_activities (lead_id, body, visibility) values (%L, ''Internal: discount approved'', ''internal'')', lead1)));
  perform zz_test.chk('clients cannot read agency-only notes', '0', zz_test.q(u_cao, 'select 1 from public.lead_activities where body like ''Internal:%'''));
  perform zz_test.chk('the agency can read them', '1', zz_test.q(u_owner, 'select 1 from public.lead_activities where body like ''Internal:%'''));
  perform zz_test.chk('member without module cannot read activities', '0', zz_test.q(u_cam2, 'select 1 from public.lead_activities'));
  perform zz_test.chk('other client cannot read activities', '0', zz_test.q(u_cbo, format('select 1 from public.lead_activities where lead_id = %L', lead1)));
  perform zz_test.chk('activities cannot be edited', 'ERR~permission denied', zz_test.d(u_owner, 'update public.lead_activities set body = ''x'''));
  perform zz_test.chk('activities cannot be deleted', 'ERR~permission denied', zz_test.d(u_owner, 'delete from public.lead_activities'));

  perform zz_test.chk('client updates a customer phone', 'OK:1', zz_test.d(u_cao, format('update public.customers set phone = ''+234 700 000 1111'' where id = (select customer_id from public.leads where id = %L)', lead1)));
  perform zz_test.chk('phone_normalized is derived by the database', '2347000001111', (select phone_normalized from public.customers where id = (select customer_id from public.leads where id = lead1)));
  perform zz_test.chk('duplicate customer email is refused', 'ERR', zz_test.d(u_cao, 'update public.customers set email = ''cm@x.io'' where email = ''mm@x.io'''));
  perform zz_test.chk('customer audit logs field names, never values', 'false', (select exists (select 1 from public.audit_logs where entity_type = 'customers' and (changes::text like '%ada@example.com%' or changes::text like '%2347%'))::text));
  perform zz_test.chk('customer audit records which fields changed', 'GT0', (select count(*)::text from public.audit_logs where entity_type = 'customers' and changes ? 'fields_changed'));
  perform zz_test.chk('customer cannot be deleted while it has leads', 'ERR', zz_test.d(u_owner, format('delete from public.customers where id = (select customer_id from public.leads where id = %L)', lead1)));
  perform zz_test.chk('client cannot delete customers', 'OK:0', zz_test.d(u_cao, 'delete from public.customers'));

  perform zz_test.chk('client owner cannot delete leads', 'OK:0', zz_test.d(u_cao, format('delete from public.leads where id = %L', l2::uuid)));
  perform zz_test.chk('staff cannot delete leads', 'OK:0', zz_test.d(u_staff, format('delete from public.leads where id = %L', l2::uuid)));
  perform zz_test.chk('admin deletes a lead of an assigned client', 'OK:1', zz_test.d(u_admin, format('delete from public.leads where id = %L', l2::uuid)));
  perform zz_test.chk('lead changes are audited with the actor', 'GT0', (select count(*)::text from public.audit_logs where entity_type = 'leads' and actor_id = u_cao));

  perform zz_test.chk('lead_stats total matches the rows', (select count(*)::text from public.leads where client_org_id = org_a), zz_test.s(u_owner, format('select total::text from public.lead_stats(current_date - 1, current_date, %L)', org_a)));
  perform zz_test.chk('lead_stats counts won leads', (select count(*)::text from public.leads where client_org_id = org_a and status = 'won'), zz_test.s(u_owner, format('select won::text from public.lead_stats(current_date - 1, current_date, %L)', org_a)));
  perform zz_test.chk('lead_stats qualified counts anything that ever qualified', (select count(*)::text from public.leads where client_org_id = org_a and qualified_at is not null), zz_test.s(u_cao, format('select qualified::text from public.lead_stats(current_date - 1, current_date, %L)', org_a)));
  perform zz_test.chk('lead_stats cannot read another client', '0', zz_test.s(u_cbo, format('select total::text from public.lead_stats(current_date - 1, current_date, %L)', org_a)));
  perform zz_test.chk('lead_series returns rows', 'GT0', zz_test.q(u_cao, format('select 1 from public.lead_series(current_date - 1, current_date, %L)', org_a)));
  perform zz_test.chk('anon cannot call lead_stats', 'ERR~permission denied', zz_test.sa('select total::text from public.lead_stats(current_date - 1, current_date)'));

  select format('%s passed, %s failed of %s', count(*) filter (where pass), count(*) filter (where not pass), count(*)) into summary from zz_test.results;
  raise exception E'LEAD_TEST_RESULT: %\n%', summary,
    (select coalesce(string_agg(format('FAIL | %s | expected=%s | actual=%s', name, expected, actual), E'\n' order by id), 'no failures') from zz_test.results where not pass);
end
$test$;
