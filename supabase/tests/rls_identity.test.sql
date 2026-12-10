-- ADEROVA PULSE: identity / RLS test suite (Phase 2.1)
-- Run in the Supabase SQL editor or via execute_sql. Everything runs inside one transaction that ends with
-- an intentional exception, so NOTHING is persisted. The exception text is the test report:
--   "RLS_TEST_RESULT: N passed, M failed of T"  followed by one FAIL line per failure.
-- Re-run after every migration that touches identity tables, policies or helper functions.
do $test$
declare
  ag uuid := (select id from public.organizations where type = 'agency');
  u_owner uuid := gen_random_uuid(); u_admin uuid := gen_random_uuid(); u_staff uuid := gen_random_uuid();
  u_staff2 uuid := gen_random_uuid(); u_cao uuid := gen_random_uuid(); u_cam uuid := gen_random_uuid();
  u_cbo uuid := gen_random_uuid(); u_x uuid := gen_random_uuid(); u_z uuid := gen_random_uuid(); u_w uuid := gen_random_uuid();
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  inv1 uuid := gen_random_uuid(); inv2 uuid := gen_random_uuid();
  summary text;
begin
  create schema zz_test;
  create table zz_test.results (id serial primary key, name text, expected text, actual text, pass boolean);

  create function zz_test.sys() returns void language plpgsql as $f$
  begin
    perform set_config('request.jwt.claims', '', true);
    perform set_config('request.jwt.claim.sub', '', true);
  end $f$;

  create function zz_test.chk(p_name text, p_exp text, p_act text) returns void language plpgsql as $f$
  declare ok boolean;
  begin
    ok := case
      when p_exp = p_act then true
      when p_exp = 'ERR' then p_act like 'ERR:%'
      when p_exp like 'ERR~%' then p_act like 'ERR:%' and position(lower(substr(p_exp, 5)) in lower(p_act)) > 0
      when p_exp = 'GT0' then p_act ~ '^[0-9]+$' and p_act::bigint > 0
      else false end;
    insert into zz_test.results (name, expected, actual, pass) values (p_name, p_exp, p_act, ok);
  end $f$;

  create function zz_test.q(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin
      execute 'select count(*) from (' || p_sql || ') s' into n; o := n::text;
    exception when others then o := 'ERR:' || sqlerrm; end;
    reset role;
    return o;
  end $f$;

  create function zz_test.s(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin
      execute p_sql into o;
    exception when others then o := 'ERR:' || sqlerrm; end;
    reset role;
    return o;
  end $f$;

  create function zz_test.d(p_uid uuid, p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    set local role authenticated;
    begin
      execute p_sql; get diagnostics n = row_count; o := 'OK:' || n;
    exception when others then o := 'ERR:' || sqlerrm; end;
    reset role;
    return o;
  end $f$;

  create function zz_test.qa(p_sql text) returns text language plpgsql as $f$
  declare n bigint; o text;
  begin
    perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
    perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    begin
      execute 'select count(*) from (' || p_sql || ') s' into n; o := n::text;
    exception when others then o := 'ERR:' || sqlerrm; end;
    reset role;
    return o;
  end $f$;

  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  select v.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v.email,
         case when v.confirmed then now() end, '{}'::jsonb, '{}'::jsonb, now(), now()
  from (values
    (u_owner, 'aderovapulse@gmail.com', false), (u_admin, 'admin@test.invalid', true), (u_staff, 'staff@test.invalid', true),
    (u_staff2, 'staff2@test.invalid', true), (u_cao, 'cao@test.invalid', true), (u_cam, 'cam@test.invalid', true),
    (u_cbo, 'cbo@test.invalid', true), (u_x, 'x@test.invalid', true), (u_z, 'z@test.invalid', true), (u_w, 'w@test.invalid', true)
  ) as v(id, email, confirmed);

  perform zz_test.chk('profile auto-created for every auth user', '10', (select count(*)::text from public.profiles where id in (u_owner,u_admin,u_staff,u_staff2,u_cao,u_cam,u_cbo,u_x,u_z,u_w)));

  insert into public.organizations (id, type, name, slug) values (org_a, 'client', 'ZZ Client A', 'zz-a'), (org_b, 'client', 'ZZ Client B', 'zz-b');

  perform zz_test.chk('bootstrap: unconfirmed email rejected', 'ERR~not confirmed', zz_test.s(u_owner, 'select public.bootstrap_agency_owner()'));
  perform zz_test.chk('bootstrap: other confirmed email rejected', 'ERR~not authorised', zz_test.s(u_x, 'select public.bootstrap_agency_owner()'));
  perform zz_test.sys();
  update auth.users set email_confirmed_at = now() where id = u_owner;
  perform zz_test.chk('bootstrap: confirmed owner email claims seat', 'claimed', zz_test.s(u_owner, 'select public.bootstrap_agency_owner()'));
  perform zz_test.chk('bootstrap: second call is idempotent', 'already_owner', zz_test.s(u_owner, 'select public.bootstrap_agency_owner()'));
  perform zz_test.chk('bootstrap: anon cannot call', 'ERR~permission denied', zz_test.qa('select public.bootstrap_agency_owner()'));

  perform zz_test.sys();
  insert into public.organization_memberships (organization_id, user_id, role, module_permissions) values
    (ag, u_admin, 'agency_admin', '{}'), (ag, u_staff, 'agency_staff', '{"leads": true}'), (ag, u_staff2, 'agency_staff', '{}'),
    (org_a, u_cao, 'client_owner', '{}'), (org_a, u_cam, 'client_member', '{"campaigns": true}'), (org_b, u_cbo, 'client_owner', '{}');
  insert into public.agency_client_assignments (client_org_id, user_id) values (org_a, u_admin), (org_b, u_staff), (org_a, u_staff2);

  perform zz_test.chk('client owner A sees agency + own org only', '2', zz_test.q(u_cao, 'select id from public.organizations'));
  perform zz_test.chk('client owner A cannot read org B by id', '0', zz_test.q(u_cao, format('select 1 from public.organizations where id = %L', org_b)));
  perform zz_test.chk('client owner A sees only org A memberships', '2', zz_test.q(u_cao, 'select 1 from public.organization_memberships'));
  perform zz_test.chk('client owner A cannot add member to org B', 'ERR', zz_test.d(u_cao, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''client_member'')', org_b, u_x)));
  perform zz_test.chk('client owner A cannot create a second client_owner', 'ERR', zz_test.d(u_cao, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''client_owner'')', org_a, u_z)));
  perform zz_test.chk('client owner A cannot create agency membership', 'ERR', zz_test.d(u_cao, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''agency_owner'')', ag, u_z)));
  perform zz_test.chk('client owner A can rename own org', 'OK:1', zz_test.d(u_cao, format('update public.organizations set name = ''Renamed A'' where id = %L', org_a)));
  perform zz_test.chk('client owner A cannot change org status', 'ERR~only agency', zz_test.d(u_cao, format('update public.organizations set status = ''suspended'' where id = %L', org_a)));
  perform zz_test.chk('client owner A cannot change org currency', 'ERR~only agency', zz_test.d(u_cao, format('update public.organizations set base_currency = ''NGN'' where id = %L', org_a)));
  perform zz_test.chk('client owner A cannot change org type', 'ERR', zz_test.d(u_cao, format('update public.organizations set type = ''agency'' where id = %L', org_a)));
  perform zz_test.chk('client owner A cannot touch org B', 'OK:0', zz_test.d(u_cao, format('update public.organizations set name = ''Hack'' where id = %L', org_b)));
  perform zz_test.chk('client owner cannot insert organizations', 'ERR', zz_test.d(u_cao, 'insert into public.organizations (type, name, slug) values (''client'', ''Rogue'', ''zz-rogue'')'));
  perform zz_test.chk('client member sees profiles: self, owner, assigned agency staff', '4', zz_test.q(u_cam, 'select 1 from public.profiles'));
  perform zz_test.chk('client member sees team assignments of own org', '2', zz_test.q(u_cam, 'select 1 from public.agency_client_assignments'));
  perform zz_test.chk('client member cannot read audit logs', '0', zz_test.q(u_cam, 'select 1 from public.audit_logs'));
  perform zz_test.chk('client owner cannot read audit logs', '0', zz_test.q(u_cao, 'select 1 from public.audit_logs'));
  perform zz_test.chk('client member cannot add members', 'ERR', zz_test.d(u_cam, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''client_member'')', org_a, u_z)));
  perform zz_test.chk('client owner can add a client_member to own org', 'OK:1', zz_test.d(u_cao, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''client_member'')', org_a, u_z)));
  perform zz_test.chk('client owner cannot promote member to owner', 'ERR', zz_test.d(u_cao, format('update public.organization_memberships set role = ''client_owner'' where organization_id = %L and user_id = %L', org_a, u_z)));
  perform zz_test.chk('client owner cannot create invitations directly', 'ERR~permission denied', zz_test.d(u_cao, format('insert into public.invitations (organization_id, email, role, token_hash) values (%L, ''n@x.io'', ''client_member'', ''h1'')', org_a)));

  perform zz_test.chk('user without membership sees no orgs', '0', zz_test.q(u_w, 'select 1 from public.organizations'));
  perform zz_test.chk('user without membership sees no memberships', '0', zz_test.q(u_w, 'select 1 from public.organization_memberships'));
  perform zz_test.chk('user without membership sees only self profile', '1', zz_test.q(u_w, 'select 1 from public.profiles'));
  perform zz_test.chk('anon cannot read organizations', 'ERR~permission denied', zz_test.qa('select 1 from public.organizations'));
  perform zz_test.chk('anon cannot read profiles', 'ERR~permission denied', zz_test.qa('select 1 from public.profiles'));
  perform zz_test.chk('anon cannot read audit logs', 'ERR~permission denied', zz_test.qa('select 1 from public.audit_logs'));
  perform zz_test.sys();
  update public.organizations set status = 'suspended' where id = org_a;
  perform zz_test.chk('suspended client org: member sees only agency org', '1', zz_test.q(u_cam, 'select 1 from public.organizations'));
  perform zz_test.sys();
  update public.organizations set status = 'active' where id = org_a;
  perform zz_test.chk('client owner B can read own org before deactivation', '2', zz_test.q(u_cbo, 'select 1 from public.organizations'));
  -- an admin is denied by RLS (0 rows updated), not by an error
  perform zz_test.chk('only agency owner may deactivate users (admin denied)', 'OK:0', zz_test.d(u_admin, format('update public.profiles set is_active = false where id = %L', u_cbo)));
  perform zz_test.chk('agency owner deactivates a user', 'OK:1', zz_test.d(u_owner, format('update public.profiles set is_active = false where id = %L', u_cbo)));
  perform zz_test.chk('deactivated user loses all access', '0', zz_test.q(u_cbo, 'select 1 from public.organizations'));
  perform zz_test.chk('owner cannot deactivate self', 'ERR~your own', zz_test.d(u_owner, format('update public.profiles set is_active = false where id = %L', u_owner)));

  perform zz_test.chk('user cannot change own email', 'ERR~cannot be changed', zz_test.d(u_cao, format('update public.profiles set email = ''a@b.co'' where id = %L', u_cao)));
  perform zz_test.chk('user cannot deactivate self', 'ERR~only the agency owner', zz_test.d(u_cao, format('update public.profiles set is_active = false where id = %L', u_cao)));
  perform zz_test.chk('user can edit own name', 'OK:1', zz_test.d(u_cao, format('update public.profiles set full_name = ''Test'' where id = %L', u_cao)));
  perform zz_test.chk('user cannot edit someone else profile', 'OK:0', zz_test.d(u_cao, format('update public.profiles set full_name = ''Hack'' where id = %L', u_cam)));

  perform zz_test.chk('owner sees agency + all clients', '3', zz_test.q(u_owner, 'select 1 from public.organizations'));
  perform zz_test.chk('admin (assigned A) sees agency + A', '2', zz_test.q(u_admin, 'select 1 from public.organizations'));
  perform zz_test.chk('admin cannot read unassigned org B', '0', zz_test.q(u_admin, format('select 1 from public.organizations where id = %L', org_b)));
  perform zz_test.chk('staff (assigned B) sees agency + B', '2', zz_test.q(u_staff, 'select 1 from public.organizations'));
  perform zz_test.chk('staff cannot read unassigned org A', '0', zz_test.q(u_staff, format('select 1 from public.organizations where id = %L', org_a)));
  perform zz_test.chk('admin can update assigned client', 'OK:1', zz_test.d(u_admin, format('update public.organizations set industry = ''Retail'' where id = %L', org_a)));
  perform zz_test.chk('admin cannot update unassigned client', 'OK:0', zz_test.d(u_admin, format('update public.organizations set industry = ''Retail'' where id = %L', org_b)));
  perform zz_test.chk('staff cannot update any client', 'OK:0', zz_test.d(u_staff, format('update public.organizations set industry = ''Retail'' where id = %L', org_b)));
  perform zz_test.chk('admin cannot create client orgs', 'ERR', zz_test.d(u_admin, 'insert into public.organizations (type, name, slug) values (''client'', ''Nope'', ''zz-nope'')'));
  perform zz_test.chk('owner creates client org', 'OK:1', zz_test.d(u_owner, 'insert into public.organizations (type, name, slug, base_currency) values (''client'', ''ZZ New'', ''zz-new'', ''NGN'')'));
  perform zz_test.chk('created_by is forced to the caller', u_owner::text, zz_test.s(u_owner, 'select created_by::text from public.organizations where slug = ''zz-new'''));
  perform zz_test.chk('cannot create a second agency org', 'ERR', zz_test.d(u_owner, 'insert into public.organizations (type, name, slug) values (''agency'', ''Second Agency'', ''zz-agency2'')'));
  perform zz_test.chk('admin cannot create agency team memberships', 'ERR', zz_test.d(u_admin, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''agency_staff'')', ag, u_w)));
  perform zz_test.chk('staff cannot create memberships', 'ERR', zz_test.d(u_staff, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''client_member'')', org_b, u_w)));
  perform zz_test.chk('admin can add client member on assigned client', 'OK:1', zz_test.d(u_admin, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''client_member'')', org_a, u_w)));
  perform zz_test.chk('admin cannot add member on unassigned client', 'ERR', zz_test.d(u_admin, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''client_member'')', org_b, u_x)));
  perform zz_test.chk('role must match org type (client role in agency)', 'ERR~not valid for the agency', zz_test.d(u_owner, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''client_owner'')', ag, u_x)));
  perform zz_test.chk('role must match org type (agency role in client)', 'ERR~not valid for a client', zz_test.d(u_owner, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''agency_staff'')', org_b, u_x)));
  perform zz_test.chk('client user cannot also join agency team', 'ERR~already belongs to a client', zz_test.d(u_owner, format('insert into public.organization_memberships (organization_id, user_id, role) values (%L, %L, ''agency_staff'')', ag, u_cao)));
  perform zz_test.chk('last owner cannot be deleted', 'ERR~at least one active owner', zz_test.d(u_owner, 'delete from public.organization_memberships where role = ''agency_owner'''));
  perform zz_test.chk('last owner cannot be demoted', 'ERR~at least one active owner', zz_test.d(u_owner, format('update public.organization_memberships set role = ''agency_admin'' where user_id = %L', u_owner)));

  perform zz_test.chk('cannot assign a client user to a client', 'ERR~only active agency', zz_test.d(u_owner, format('insert into public.agency_client_assignments (client_org_id, user_id) values (%L, %L)', org_b, u_cao)));
  perform zz_test.chk('staff cannot assign people', 'ERR', zz_test.d(u_staff, format('insert into public.agency_client_assignments (client_org_id, user_id) values (%L, %L)', org_b, u_staff2)));
  perform zz_test.chk('owner assigns staff2 to B', 'OK:1', zz_test.d(u_owner, format('insert into public.agency_client_assignments (client_org_id, user_id, assigned_by) values (%L, %L, %L)', org_b, u_staff2, u_cao)));
  perform zz_test.chk('assigned_by is forced to the caller', u_owner::text, zz_test.s(u_owner, format('select assigned_by::text from public.agency_client_assignments where client_org_id = %L and user_id = %L', org_b, u_staff2)));
  perform zz_test.chk('admin cannot assign to unassigned client', 'ERR', zz_test.d(u_admin, format('insert into public.agency_client_assignments (client_org_id, user_id) values (%L, %L)', org_b, u_admin)));

  perform zz_test.chk('module: client member granted campaigns', 'true', zz_test.s(u_cam, format('select private.can_access_module(%L, ''campaigns'')::text', org_a)));
  perform zz_test.chk('module: client member denied leads', 'false', zz_test.s(u_cam, format('select private.can_access_module(%L, ''leads'')::text', org_a)));
  perform zz_test.chk('module: client member denied other org', 'false', zz_test.s(u_cam, format('select private.can_access_module(%L, ''campaigns'')::text', org_b)));
  perform zz_test.chk('module: client owner has all modules on own org', 'true', zz_test.s(u_cao, format('select private.can_access_module(%L, ''leads'')::text', org_a)));
  perform zz_test.chk('module: client owner denied on other org', 'false', zz_test.s(u_cao, format('select private.can_access_module(%L, ''leads'')::text', org_b)));
  perform zz_test.chk('module: staff with leads permission on assigned client', 'true', zz_test.s(u_staff, format('select private.can_access_module(%L, ''leads'')::text', org_b)));
  perform zz_test.chk('module: staff without campaigns permission', 'false', zz_test.s(u_staff, format('select private.can_access_module(%L, ''campaigns'')::text', org_b)));
  perform zz_test.chk('module: staff on unassigned client', 'false', zz_test.s(u_staff, format('select private.can_access_module(%L, ''leads'')::text', org_a)));
  perform zz_test.chk('module: staff with no permissions', 'false', zz_test.s(u_staff2, format('select private.can_access_module(%L, ''leads'')::text', org_a)));
  perform zz_test.chk('module: admin on assigned client', 'true', zz_test.s(u_admin, format('select private.can_access_module(%L, ''leads'')::text', org_a)));
  perform zz_test.chk('module: admin on unassigned client', 'false', zz_test.s(u_admin, format('select private.can_access_module(%L, ''leads'')::text', org_b)));
  perform zz_test.chk('module: owner everywhere', 'true', zz_test.s(u_owner, format('select private.can_access_module(%L, ''reports'')::text', org_b)));
  perform zz_test.chk('module: outsider denied', 'false', zz_test.s(u_x, format('select private.can_access_module(%L, ''reports'')::text', org_b)));

  perform zz_test.sys();
  insert into public.invitations (id, organization_id, email, role, token_hash) values
    (inv1, org_a, 'inv1@test.invalid', 'client_member', 'zz-hash-1'), (inv2, org_a, 'inv2@test.invalid', 'client_member', 'zz-hash-2');
  perform zz_test.chk('client member cannot see invitations', '0', zz_test.q(u_cam, 'select 1 from public.invitations'));
  perform zz_test.chk('client owner sees own org invitations', '2', zz_test.q(u_cao, 'select 1 from public.invitations'));
  perform zz_test.chk('other client cannot see invitations', '0', zz_test.q(u_cbo, 'select 1 from public.invitations'));
  perform zz_test.chk('token_hash is unreadable by authenticated users', 'ERR~permission denied', zz_test.q(u_owner, 'select token_hash from public.invitations'));
  perform zz_test.chk('client member cannot revoke', 'OK:0', zz_test.d(u_cam, format('update public.invitations set status = ''revoked'' where id = %L', inv1)));
  perform zz_test.chk('client owner can revoke', 'OK:1', zz_test.d(u_cao, format('update public.invitations set status = ''revoked'' where id = %L', inv1)));
  perform zz_test.chk('client owner cannot self-accept an invitation', 'ERR~can only be revoked', zz_test.d(u_cao, format('update public.invitations set status = ''accepted'' where id = %L', inv2)));
  perform zz_test.chk('client owner cannot edit invitation email', 'ERR~permission denied', zz_test.d(u_cao, format('update public.invitations set email = ''evil@x.io'' where id = %L', inv2)));

  perform zz_test.chk('owner reads audit logs', 'GT0', zz_test.q(u_owner, 'select 1 from public.audit_logs'));
  perform zz_test.chk('admin reads audit logs for assigned client', 'GT0', zz_test.q(u_admin, format('select 1 from public.audit_logs where organization_id = %L', org_a)));
  perform zz_test.chk('admin cannot read audit logs of unassigned client', '0', zz_test.q(u_admin, format('select 1 from public.audit_logs where organization_id = %L', org_b)));
  perform zz_test.chk('staff cannot read audit logs', '0', zz_test.q(u_staff, 'select 1 from public.audit_logs'));
  perform zz_test.chk('audit logs are not updatable', 'ERR~permission denied', zz_test.d(u_owner, 'update public.audit_logs set action = ''x'''));
  perform zz_test.chk('audit logs are not deletable', 'ERR~permission denied', zz_test.d(u_owner, 'delete from public.audit_logs'));
  perform zz_test.chk('audit logs are not insertable by users', 'ERR~permission denied', zz_test.d(u_owner, 'insert into public.audit_logs (action, entity_type) values (''x'', ''y'')'));
  perform zz_test.chk('audit captured membership insert with actor', 'GT0', (select count(*)::text from public.audit_logs where entity_type = 'organization_memberships' and action = 'insert' and actor_id = u_admin));
  perform zz_test.chk('audit never stores invitation token hashes', '0', (select count(*)::text from public.audit_logs where changes::text like '%token_hash%'));
  perform zz_test.chk('audit captured invitation revoke', 'GT0', (select count(*)::text from public.audit_logs where entity_type = 'invitations' and action = 'update' and actor_id = u_cao));

  select format('%s passed, %s failed of %s', count(*) filter (where pass), count(*) filter (where not pass), count(*)) into summary from zz_test.results;
  raise exception E'RLS_TEST_RESULT: %\n%', summary,
    (select coalesce(string_agg(format('FAIL | %s | expected=%s | actual=%s', name, expected, actual), E'\n' order by id), 'no failures') from zz_test.results where not pass);
end
$test$;
